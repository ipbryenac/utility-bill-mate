import type {
  BillingCalculationInput,
  BillingCalculationResult,
  BillingNodeInput,
  RatePrecision,
  RemainderSplitRule,
  UnitBillLine,
  UnitNodeInput,
  ZoneNodeInput,
  ZoneSummary,
} from './types.ts';

interface ResolvedUsageContext {
  unitLines: Map<string, Omit<UnitBillLine, 'effectiveRate' | 'amountExact' | 'amountRounded'>>;
  zoneSummaries: ZoneSummary[];
  warnings: string[];
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function truncateTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.floor(value * factor + 1e-9) / factor;
}

export function applyRatePrecision(rate: number, precision: RatePrecision = 'exact'): number {
  if (!Number.isFinite(rate) || rate <= 0) {
    return 0;
  }
  switch (precision) {
    case 'round_2':
      return roundTo(rate, 2);
    case 'round_4':
      return roundTo(rate, 4);
    case 'truncate_4':
      return truncateTo(rate, 4);
    case 'exact':
    default:
      return rate;
  }
}

function readSubmeterUsage(
  label: string,
  previousReading: number | null | undefined,
  currentReading: number | null | undefined,
  warnings: string[]
): { usage: number; prev: number | null; curr: number | null } {
  const prev = previousReading ?? null;
  const curr = currentReading ?? null;
  if (prev === null || curr === null || !Number.isFinite(prev) || !Number.isFinite(curr)) {
    warnings.push(`${label}: missing previous or current reading; treated as 0.`);
    return { usage: 0, prev, curr };
  }
  if (curr < prev) {
    warnings.push(`${label}: current reading (${curr}) is less than previous (${prev}); clamped to 0.`);
    return { usage: 0, prev, curr };
  }
  return { usage: roundTo(curr - prev, 4), prev, curr };
}

function resolveScope(
  scopeName: string,
  scopeTotalUsage: number,
  remainderRule: RemainderSplitRule,
  nodes: BillingNodeInput[],
  parentZone: { id: string; name: string } | null,
  ctx: ResolvedUsageContext
): { explicitUsage: number; remainderUsage: number } {
  const explicitUsages = new Map<string, number>();
  const absorberNodes: BillingNodeInput[] = [];
  let explicitSum = 0;

  // Pass 1: compute all directly metered (submetered) nodes in this scope.
  for (const node of nodes) {
    if (node.kind === 'unit') {
      if (node.meterMode === 'submetered') {
        if (node.excludeFromBill) {
          // Not yet moved in for this cycle: keep the starting reading, but no usage.
          ctx.unitLines.set(node.id, {
            unitId: node.id,
            unitName: node.name,
            tenantName: node.tenantName ?? null,
            zoneId: parentZone?.id ?? null,
            zoneName: parentZone?.name ?? null,
            occupancyStatus: node.occupancyStatus,
            meterMode: node.meterMode,
            previousReading: node.previousReading ?? null,
            currentReading: null,
            baseUsage: 0,
            remainderUsage: 0,
            totalUsage: 0,
            isBillableToTenant: false,
            excludedFromBill: true,
            photoUri: node.photoUri ?? null,
            notes: ['Not billed this month (not yet moved in).'],
          });
        } else {
          const { usage, prev, curr } = readSubmeterUsage(
            node.name,
            node.previousReading,
            node.currentReading,
            ctx.warnings
          );
          explicitUsages.set(node.id, usage);
          explicitSum += usage;
          ctx.unitLines.set(node.id, {
            unitId: node.id,
            unitName: node.name,
            tenantName: node.tenantName ?? null,
            zoneId: parentZone?.id ?? null,
            zoneName: parentZone?.name ?? null,
            occupancyStatus: node.occupancyStatus,
            meterMode: node.meterMode,
            previousReading: prev,
            currentReading: curr,
            baseUsage: usage,
            remainderUsage: 0,
            totalUsage: usage,
            isBillableToTenant: node.occupancyStatus === 'occupied',
            photoUri: node.photoUri ?? null,
            notes:
              node.occupancyStatus === 'vacant' && usage > 0
                ? ['Vacant unit registered meter usage (assigned to landlord).']
                : [],
          });
        }
      } else if (node.meterMode === 'absorber') {
        absorberNodes.push(node);
      } else {
        // fixed_amount or none
        explicitUsages.set(node.id, 0);
        ctx.unitLines.set(node.id, {
          unitId: node.id,
          unitName: node.name,
          tenantName: node.tenantName ?? null,
          zoneId: parentZone?.id ?? null,
          zoneName: parentZone?.name ?? null,
          occupancyStatus: node.occupancyStatus,
          meterMode: node.meterMode,
          previousReading: null,
          currentReading: null,
          baseUsage: 0,
          remainderUsage: 0,
          totalUsage: 0,
          isBillableToTenant:
            node.occupancyStatus === 'occupied' &&
            node.meterMode === 'fixed_amount' &&
            !node.excludeFromBill,
          excludedFromBill: node.excludeFromBill || undefined,
          photoUri: node.photoUri ?? null,
          notes: node.excludeFromBill ? ['Not billed this month (not yet moved in).'] : [],
        });
      }
    } else if (node.kind === 'zone') {
      if (node.meterMode === 'submetered') {
        const { usage, prev, curr } = readSubmeterUsage(
          node.name,
          node.previousReading,
          node.currentReading,
          ctx.warnings
        );
        explicitUsages.set(node.id, usage);
        explicitSum += usage;

        const childResult = resolveScope(
          node.name,
          usage,
          node.remainderRule,
          node.children,
          { id: node.id, name: node.name },
          ctx
        );
        ctx.zoneSummaries.push({
          zoneId: node.id,
          zoneName: node.name,
          meterMode: node.meterMode,
          previousReading: prev,
          currentReading: curr,
          zoneTotalUsage: usage,
          explicitChildUsage: roundTo(childResult.explicitUsage, 4),
          remainderUsage: roundTo(childResult.remainderUsage, 4),
          remainderRule: node.remainderRule,
          photoUri: node.photoUri ?? null,
        });
      } else {
        absorberNodes.push(node);
      }
    }
  }

  let rawRemainder = scopeTotalUsage - explicitSum;
  if (rawRemainder < -1e-6) {
    ctx.warnings.push(
      `${scopeName}: sub-meter total (${roundTo(explicitSum, 2)}) exceeds parent meter (${roundTo(scopeTotalUsage, 2)}). Remainder clamped to 0.`
    );
    rawRemainder = 0;
  } else {
    rawRemainder = Math.max(0, rawRemainder);
  }

  // Pass 2: if absorber nodes exist at this scope, allocate the unallocated scope balance to them.
  if (absorberNodes.length > 0) {
    const activeAbsorbers = absorberNodes.filter((node) => {
      if (node.kind === 'unit') {
        return node.occupancyStatus === 'occupied' && !node.excludeFromBill;
      }
      return hasOccupiedUnit(node);
    });

    const targetAbsorbers = activeAbsorbers.length > 0 ? activeAbsorbers : absorberNodes;
    const perAbsorberUsage = rawRemainder / targetAbsorbers.length;

    for (const node of absorberNodes) {
      const assigned = targetAbsorbers.includes(node) ? perAbsorberUsage : 0;
      if (node.kind === 'unit') {
        ctx.unitLines.set(node.id, {
          unitId: node.id,
          unitName: node.name,
          tenantName: node.tenantName ?? null,
          zoneId: parentZone?.id ?? null,
          zoneName: parentZone?.name ?? null,
          occupancyStatus: node.occupancyStatus,
          meterMode: node.meterMode,
          previousReading: null,
          currentReading: null,
          baseUsage: roundTo(assigned, 4),
          remainderUsage: 0,
          totalUsage: roundTo(assigned, 4),
          isBillableToTenant: node.occupancyStatus === 'occupied' && !node.excludeFromBill,
          excludedFromBill: node.excludeFromBill || undefined,
          photoUri: node.photoUri ?? null,
          notes: node.excludeFromBill
            ? ['Not billed this month (not yet moved in).']
            : node.occupancyStatus === 'vacant' && assigned > 0
              ? ['Vacant absorber unit usage attributed to landlord.']
              : [],
        });
      } else {
        const childResult = resolveScope(
          node.name,
          assigned,
          node.remainderRule,
          node.children,
          { id: node.id, name: node.name },
          ctx
        );
        ctx.zoneSummaries.push({
          zoneId: node.id,
          zoneName: node.name,
          meterMode: node.meterMode,
          previousReading: null,
          currentReading: null,
          zoneTotalUsage: roundTo(assigned, 4),
          explicitChildUsage: roundTo(childResult.explicitUsage, 4),
          remainderUsage: roundTo(childResult.remainderUsage, 4),
          remainderRule: node.remainderRule,
          photoUri: node.photoUri ?? null,
        });
      }
    }

    return { explicitUsage: explicitSum, remainderUsage: rawRemainder };
  }

  // Pass 3: no absorber nodes; distribute remaining usage (e.g. hallway lights) if configured.
  if (rawRemainder > 0 && remainderRule !== 'landlord_absorbs') {
    const participatingUnits = nodes.filter(
      (node): node is UnitNodeInput =>
        node.kind === 'unit' &&
        node.occupancyStatus === 'occupied' &&
        node.sharesRemainder &&
        node.meterMode !== 'none'
    );

    if (participatingUnits.length === 0) {
      ctx.warnings.push(
        `${scopeName}: ${roundTo(rawRemainder, 2)} unallocated remainder has no participating occupied units (attributed to landlord).`
      );
      return { explicitUsage: explicitSum, remainderUsage: rawRemainder };
    }

    if (remainderRule === 'split_equal') {
      const share = rawRemainder / participatingUnits.length;
      for (const unit of participatingUnits) {
        const line = ctx.unitLines.get(unit.id);
        if (line) {
          line.remainderUsage = roundTo(line.remainderUsage + share, 4);
          line.totalUsage = roundTo(line.baseUsage + line.remainderUsage, 4);
        }
      }
      return { explicitUsage: explicitSum, remainderUsage: rawRemainder };
    }

    if (remainderRule === 'split_proportional') {
      const totalParticipantBase = participatingUnits.reduce((acc, unit) => {
        return acc + (ctx.unitLines.get(unit.id)?.baseUsage ?? 0);
      }, 0);

      for (const unit of participatingUnits) {
        const line = ctx.unitLines.get(unit.id);
        if (!line) continue;
        const share =
          totalParticipantBase > 0
            ? rawRemainder * (line.baseUsage / totalParticipantBase)
            : rawRemainder / participatingUnits.length;
        line.remainderUsage = roundTo(line.remainderUsage + share, 4);
        line.totalUsage = roundTo(line.baseUsage + line.remainderUsage, 4);
      }
      return { explicitUsage: explicitSum, remainderUsage: rawRemainder };
    }
  }

  return { explicitUsage: explicitSum, remainderUsage: rawRemainder };
}

function hasOccupiedUnit(zone: ZoneNodeInput): boolean {
  return zone.children.some((child) =>
    child.kind === 'unit' ? child.occupancyStatus === 'occupied' : hasOccupiedUnit(child)
  );
}

function collectOrderedUnits(nodes: BillingNodeInput[]): UnitNodeInput[] {
  const ordered: UnitNodeInput[] = [];
  for (const node of nodes) {
    if (node.kind === 'unit') {
      ordered.push(node);
    } else {
      ordered.push(...collectOrderedUnits(node.children));
    }
  }
  return ordered;
}

export function calculateBillingCycle(input: BillingCalculationInput): BillingCalculationResult {
  const warnings: string[] = [];
  const mainBillAmount = Math.max(0, Number.isFinite(input.mainBillAmount) ? input.mainBillAmount : 0);
  const landlordDeductionAmount = Math.max(
    0,
    Number.isFinite(input.landlordDeductionAmount ?? 0) ? (input.landlordDeductionAmount ?? 0) : 0
  );
  const waterMinimumCharge = Math.max(
    0,
    Number.isFinite(input.waterMinimumCharge ?? 0) ? (input.waterMinimumCharge ?? 0) : 0
  );
  const mainTotalUsage = Math.max(0, Number.isFinite(input.mainTotalUsage) ? input.mainTotalUsage : 0);

  if (landlordDeductionAmount > mainBillAmount) {
    warnings.push('Landlord deduction exceeds main bill amount; net billable clamped to ₱0.');
  }

  const orderedUnits = collectOrderedUnits(input.nodes);
  const fixedUnitTotalAmount = orderedUnits.reduce((sum, unit) => {
    if (
      unit.occupancyStatus === 'occupied' &&
      unit.meterMode === 'fixed_amount' &&
      !unit.excludeFromBill
    ) {
      return sum + Math.max(0, unit.fixedAmount ?? 0);
    }
    return sum;
  }, 0);

  const netBillAfterLandlord = Math.max(0, mainBillAmount - landlordDeductionAmount);
  const netVariableBillAmount = Math.max(0, netBillAfterLandlord - fixedUnitTotalAmount);

  const ctx: ResolvedUsageContext = {
    unitLines: new Map(),
    zoneSummaries: [],
    warnings,
  };

  resolveScope('Building Main', mainTotalUsage, input.rootRemainderRule, input.nodes, null, ctx);

  const allLines = orderedUnits
    .map((unit) => ctx.unitLines.get(unit.id))
    .filter((line): line is NonNullable<typeof line> => Boolean(line));

  const billedVariableUsage = allLines.reduce((sum, line) => {
    if (line.isBillableToTenant && line.meterMode !== 'fixed_amount') {
      return sum + line.totalUsage;
    }
    return sum;
  }, 0);

  let rawRate = 0;
  if (input.rateMode === 'manual_rate') {
    rawRate = Math.max(0, input.manualRate ?? 0);
  } else if (input.rateMode === 'derived_from_gross_bill') {
    const grossVariableBill = Math.max(0, mainBillAmount - fixedUnitTotalAmount);
    if (mainTotalUsage <= 0) {
      if (grossVariableBill > 0) {
        warnings.push('Main total usage is 0; rate cannot be derived.');
      }
      rawRate = 0;
    } else {
      rawRate = grossVariableBill / mainTotalUsage;
    }
  } else if (input.rateMode === 'derived_from_billed_usage') {
    if (billedVariableUsage <= 0) {
      if (netVariableBillAmount > 0) {
        warnings.push('Total billable usage is 0; rate cannot be derived.');
      }
      rawRate = 0;
    } else {
      rawRate = netVariableBillAmount / billedVariableUsage;
    }
  } else {
    // derived_from_net_bill
    if (mainTotalUsage <= 0) {
      if (netVariableBillAmount > 0) {
        warnings.push('Main total usage is 0; rate cannot be derived.');
      }
      rawRate = 0;
    } else {
      rawRate = netVariableBillAmount / mainTotalUsage;
    }
  }

  const effectiveRate = applyRatePrecision(rawRate, input.ratePrecision ?? 'exact');

  const billableVariableLines = allLines.filter(
    (line) => line.isBillableToTenant && line.meterMode !== 'fixed_amount'
  );
  const occupiedAbsorberLines = billableVariableLines.filter(
    (line) => line.meterMode === 'absorber'
  );
  const grossAbsorberTotal = occupiedAbsorberLines.reduce(
    (sum, line) => sum + line.totalUsage * effectiveRate,
    0
  );

  let deductibleMinimum = 0;
  let perTenantMinimumShare = 0;
  if (waterMinimumCharge > 0) {
    if (occupiedAbsorberLines.length === 0) {
      warnings.push(
        'Water Minimum Charge requires at least one occupied absorber unit; minimum split skipped.'
      );
    } else {
      deductibleMinimum = waterMinimumCharge;
      if (grossAbsorberTotal < waterMinimumCharge) {
        deductibleMinimum = grossAbsorberTotal;
        warnings.push(
          `Absorber usage pool (₱${roundTo(grossAbsorberTotal, 2)}) is less than Water Minimum Charge (₱${roundTo(waterMinimumCharge, 2)}); absorber charge clamped to ₱0.`
        );
      }
      if (landlordDeductionAmount > deductibleMinimum) {
        warnings.push(
          'Landlady share exceeds deductible Water Minimum; remaining tenant minimum share set to ₱0.'
        );
      }
      const tenantMinimumPool = Math.max(0, deductibleMinimum - landlordDeductionAmount);
      perTenantMinimumShare =
        billableVariableLines.length > 0 ? tenantMinimumPool / billableVariableLines.length : 0;
    }
  }

  const unitBills: UnitBillLine[] = allLines.map((line) => {
    if (line.meterMode === 'fixed_amount' && line.isBillableToTenant) {
      const unitInput = orderedUnits.find((u) => u.id === line.unitId);
      const fixedAmt = Math.max(0, unitInput?.fixedAmount ?? 0);
      return {
        ...line,
        effectiveRate: 0,
        amountExact: fixedAmt,
        amountRounded: roundTo(fixedAmt, 2),
      };
    }

    const baseExact = line.totalUsage * effectiveRate;
    if (!line.isBillableToTenant || deductibleMinimum <= 0) {
      return {
        ...line,
        effectiveRate,
        amountExact: baseExact,
        amountRounded: roundTo(baseExact, 2),
      };
    }

    const credit =
      line.meterMode === 'absorber' && grossAbsorberTotal > 0
        ? deductibleMinimum * (baseExact / grossAbsorberTotal)
        : 0;
    const exact = Math.max(0, baseExact - credit) + perTenantMinimumShare;
    return {
      ...line,
      effectiveRate,
      minimumCreditAmount: roundTo(credit, 4),
      minimumShareAmount: roundTo(perTenantMinimumShare, 4),
      amountExact: exact,
      amountRounded: roundTo(exact, 2),
    };
  });

  const totalTenantBillAmount = roundTo(
    unitBills.reduce((sum, line) => (line.isBillableToTenant ? sum + line.amountRounded : sum), 0),
    2
  );
  const totalTenantUsage = roundTo(
    unitBills.reduce((sum, line) => (line.isBillableToTenant ? sum + line.totalUsage : sum), 0),
    4
  );

  const vacantOrLandlordUsage = roundTo(Math.max(0, mainTotalUsage - totalTenantUsage), 4);
  const vacantOrLandlordAmount = roundTo(vacantOrLandlordUsage * effectiveRate, 2);
  const reconciliationVariance = roundTo(netBillAfterLandlord - totalTenantBillAmount, 2);

  return {
    utilityType: input.utilityType,
    billingMonth: input.billingMonth,
    unitLabel: input.utilityType === 'electric' ? 'kWh' : 'm³',
    mainBillAmount: roundTo(mainBillAmount, 2),
    landlordDeductionAmount: roundTo(landlordDeductionAmount, 2),
    waterMinimumCharge: roundTo(waterMinimumCharge, 2),
    fixedUnitTotalAmount: roundTo(fixedUnitTotalAmount, 2),
    netVariableBillAmount: roundTo(netVariableBillAmount, 2),
    mainTotalUsage: roundTo(mainTotalUsage, 4),
    effectiveRate,
    unitBills,
    zoneSummaries: ctx.zoneSummaries,
    totalTenantBillAmount,
    totalTenantUsage,
    vacantOrLandlordUsage,
    vacantOrLandlordAmount,
    reconciliationVariance,
    warnings,
  };
}
