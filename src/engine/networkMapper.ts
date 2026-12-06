import type {
  BillingCalculationInput,
  BillingNodeInput,
  UnitNodeInput,
  UtilityType,
  ZoneNodeInput,
} from '../engine/types.ts';
import type {
  BillingCycleDraft,
  BuildingWorkspace,
  MeterDraftEntry,
  SavedBillingCycleRecord,
  UnitUtilityConfigRecord,
  UtilityZoneRecord,
} from '../types/app.ts';

export function parseOptionalNumber(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/,/g, '').trim();
  if (cleaned === '') return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function createDraftFromWorkspace(
  workspace: BuildingWorkspace,
  utilityType: 'electric' | 'water',
  billingMonth: string
): BillingCycleDraft {
  const settings = workspace.settings[utilityType];
  const zones = workspace.zones[utilityType];
  const configs = workspace.unitConfigs[utilityType];

  const zoneDrafts: Record<string, MeterDraftEntry> = {};
  for (const zone of zones) {
    zoneDrafts[zone.id] = {
      previousReading: zone.lastReading !== null ? String(zone.lastReading) : '',
      currentReading: '',
      fixedAmount: '',
      photoUri: null,
    };
  }

  const unitDrafts: Record<string, MeterDraftEntry> = {};
  for (const unit of workspace.units) {
    const cfg = configs[unit.id];
    unitDrafts[unit.id] = {
      previousReading: cfg && cfg.lastReading !== null ? String(cfg.lastReading) : '',
      currentReading: '',
      fixedAmount: cfg && cfg.fixedAmount > 0 ? String(cfg.fixedAmount) : '',
      photoUri: null,
    };
  }

  return {
    buildingId: workspace.building.id,
    utilityType,
    billingMonth,
    mainBillAmount: '',
    mainTotalUsage: '',
    landlordDeductionAmount:
      settings.defaultLandlordDeduction > 0 ? String(settings.defaultLandlordDeduction) : '0',
    waterMinimumCharge:
      settings.defaultWaterMinimum > 0 ? String(settings.defaultWaterMinimum) : '0',
    rateMode: settings.rateMode,
    manualRate: '',
    ratePrecision: settings.ratePrecision,
    rootRemainderRule: settings.rootRemainderRule,
    zoneDrafts,
    unitDrafts,
    excludedUnitIds: [],
  };
}

export function shiftMonth(yyyyMm: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yyyyMm.trim());
  if (!match) return yyyyMm;
  const date = new Date(Number(match[1]), Number(match[2]) - 1 + delta, 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function findSavedCycle(
  savedCycles: SavedBillingCycleRecord[],
  buildingId: string,
  utilityType: UtilityType,
  billingMonth: string
): SavedBillingCycleRecord | undefined {
  return savedCycles.find(
    (c) =>
      c.buildingId === buildingId &&
      c.utilityType === utilityType &&
      c.billingMonth === billingMonth
  );
}

/** Returns the earliest month >= startMonth that does not yet have a saved cycle. */
export function findNextUnsavedMonth(
  savedCycles: SavedBillingCycleRecord[],
  buildingId: string,
  utilityType: UtilityType,
  startMonth: string,
  maxLookaheadMonths = 24
): string {
  let candidate = startMonth;
  for (let i = 0; i < maxLookaheadMonths; i += 1) {
    if (!findSavedCycle(savedCycles, buildingId, utilityType, candidate)) {
      return candidate;
    }
    candidate = shiftMonth(candidate, 1);
  }
  return candidate;
}

export function findPreviousSavedCycle(
  savedCycles: SavedBillingCycleRecord[],
  buildingId: string,
  utilityType: 'electric' | 'water',
  billingMonth: string
): SavedBillingCycleRecord | undefined {
  return savedCycles
    .filter(
      (c) =>
        c.buildingId === buildingId &&
        c.utilityType === utilityType &&
        c.billingMonth < billingMonth
    )
    .sort((a, b) => b.billingMonth.localeCompare(a.billingMonth))[0];
}

export function createDraftForMonth(
  workspace: BuildingWorkspace,
  utilityType: 'electric' | 'water',
  billingMonth: string,
  savedCycles: SavedBillingCycleRecord[]
): BillingCycleDraft {
  const base = createDraftFromWorkspace(workspace, utilityType, billingMonth);
  const saved = findSavedCycle(
    savedCycles,
    workspace.building.id,
    utilityType,
    billingMonth
  );
  if (!saved) {
    const previous = findPreviousSavedCycle(
      savedCycles,
      workspace.building.id,
      utilityType,
      billingMonth
    );
    if (!previous) {
      return base;
    }

    const zoneDrafts: Record<string, MeterDraftEntry> = { ...base.zoneDrafts };
    for (const zs of previous.result.zoneSummaries) {
      if (!zoneDrafts[zs.zoneId] || zs.currentReading === null) continue;
      zoneDrafts[zs.zoneId] = {
        ...zoneDrafts[zs.zoneId],
        previousReading: String(zs.currentReading),
      };
    }

    const unitDrafts: Record<string, MeterDraftEntry> = { ...base.unitDrafts };
    for (const line of previous.result.unitBills) {
      if (!unitDrafts[line.unitId] || line.currentReading === null) continue;
      unitDrafts[line.unitId] = {
        ...unitDrafts[line.unitId],
        previousReading: String(line.currentReading),
      };
    }

    return {
      ...base,
      zoneDrafts,
      unitDrafts,
    };
  }

  const zoneDrafts: Record<string, MeterDraftEntry> = { ...base.zoneDrafts };
  for (const zs of saved.result.zoneSummaries) {
    if (!zoneDrafts[zs.zoneId]) continue;
    zoneDrafts[zs.zoneId] = {
      ...zoneDrafts[zs.zoneId],
      previousReading: zs.previousReading !== null ? String(zs.previousReading) : '',
      currentReading: zs.currentReading !== null ? String(zs.currentReading) : '',
      photoUri: zs.photoUri ?? zoneDrafts[zs.zoneId].photoUri,
    };
  }

  const unitDrafts: Record<string, MeterDraftEntry> = { ...base.unitDrafts };
  for (const line of saved.result.unitBills) {
    if (!unitDrafts[line.unitId]) continue;
    unitDrafts[line.unitId] = {
      ...unitDrafts[line.unitId],
      previousReading: line.previousReading !== null ? String(line.previousReading) : '',
      currentReading: line.currentReading !== null ? String(line.currentReading) : '',
      fixedAmount:
        line.meterMode === 'fixed_amount'
          ? String(line.amountRounded)
          : unitDrafts[line.unitId].fixedAmount,
      photoUri: line.photoUri ?? unitDrafts[line.unitId].photoUri,
    };
  }

  return {
    ...base,
    mainBillAmount: String(saved.mainBillAmount),
    mainTotalUsage: String(saved.mainTotalUsage),
    landlordDeductionAmount: String(saved.landlordDeductionAmount),
    waterMinimumCharge: String(saved.waterMinimumCharge ?? 0),
    rateMode: saved.rateMode,
    manualRate: saved.manualRate !== null ? String(saved.manualRate) : '',
    ratePrecision: saved.ratePrecision,
    rootRemainderRule: saved.rootRemainderRule,
    zoneDrafts,
    unitDrafts,
    excludedUnitIds: saved.result.unitBills
      .filter((line) => line.excludedFromBill)
      .map((line) => line.unitId),
  };
}

function buildUnitNode(
  unit: BuildingWorkspace['units'][number],
  cfg: UnitUtilityConfigRecord | undefined,
  draft: MeterDraftEntry | undefined,
  excludedUnitIds: ReadonlySet<string>
): UnitNodeInput {
  const meterMode = cfg?.meterMode ?? 'submetered';
  return {
    kind: 'unit',
    id: unit.id,
    name: unit.name,
    tenantName: unit.tenantName,
    occupancyStatus: unit.occupancyStatus,
    meterMode,
    sharesRemainder: cfg?.sharesRemainder ?? true,
    excludeFromBill: excludedUnitIds.has(unit.id) || undefined,
    previousReading: parseOptionalNumber(draft?.previousReading),
    currentReading: parseOptionalNumber(draft?.currentReading),
    fixedAmount: parseOptionalNumber(draft?.fixedAmount) ?? cfg?.fixedAmount ?? 0,
    photoUri: draft?.photoUri ?? null,
  };
}

export function buildCalculationInput(
  workspace: BuildingWorkspace,
  draft: BillingCycleDraft
): BillingCalculationInput {
  const zones = workspace.zones[draft.utilityType];
  const configs = workspace.unitConfigs[draft.utilityType];
  const zonesById = new Map<string, UtilityZoneRecord>(zones.map((z) => [z.id, z]));
  const zoneChildren = new Map<string, UnitNodeInput[]>();

  for (const zone of zones) {
    zoneChildren.set(zone.id, []);
  }

  const rootUnits: UnitNodeInput[] = [];
  const excludedUnitIds = new Set(draft.excludedUnitIds ?? []);
  for (const unit of workspace.units) {
    const cfg = configs[unit.id];
    const unitNode = buildUnitNode(unit, cfg, draft.unitDrafts[unit.id], excludedUnitIds);
    if (cfg?.zoneId && zonesById.has(cfg.zoneId)) {
      zoneChildren.get(cfg.zoneId)!.push(unitNode);
    } else {
      rootUnits.push(unitNode);
    }
  }

  const zoneNodes: ZoneNodeInput[] = zones.map((zone) => {
    const zDraft = draft.zoneDrafts[zone.id];
    return {
      kind: 'zone',
      id: zone.id,
      name: zone.name,
      meterMode: zone.meterMode,
      remainderRule: zone.remainderRule,
      previousReading: parseOptionalNumber(zDraft?.previousReading),
      currentReading: parseOptionalNumber(zDraft?.currentReading),
      photoUri: zDraft?.photoUri ?? null,
      children: zoneChildren.get(zone.id) ?? [],
    };
  });

  const nodes: BillingNodeInput[] = [...zoneNodes, ...rootUnits];

  return {
    utilityType: draft.utilityType,
    billingMonth: draft.billingMonth,
    mainBillAmount: parseOptionalNumber(draft.mainBillAmount) ?? 0,
    mainTotalUsage: parseOptionalNumber(draft.mainTotalUsage) ?? 0,
    landlordDeductionAmount: parseOptionalNumber(draft.landlordDeductionAmount) ?? 0,
    waterMinimumCharge: parseOptionalNumber(draft.waterMinimumCharge) ?? 0,
    rateMode: draft.rateMode,
    manualRate: parseOptionalNumber(draft.manualRate),
    ratePrecision: draft.ratePrecision,
    rootRemainderRule: draft.rootRemainderRule,
    nodes,
  };
}
