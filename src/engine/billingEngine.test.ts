/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBillingCycle } from './billingEngine.ts';

describe('calculateBillingCycle', () => {
  it('matches Nov 2026 handwritten electric bill for Sir Dan & Prince', () => {
    const result = calculateBillingCycle({
      utilityType: 'electric',
      billingMonth: '2026-11',
      mainBillAmount: 3291.77,
      mainTotalUsage: 222,
      landlordDeductionAmount: 0,
      rateMode: 'derived_from_net_bill',
      ratePrecision: 'truncate_4',
      rootRemainderRule: 'landlord_absorbs',
      nodes: [
        {
          kind: 'unit',
          id: 'prince',
          name: 'Upper Unit (Prince)',
          tenantName: 'Prince',
          occupancyStatus: 'occupied',
          meterMode: 'submetered',
          previousReading: 1665,
          currentReading: 1699,
          sharesRemainder: false,
        },
        {
          kind: 'unit',
          id: 'sir-dan',
          name: 'Bottom Floor (Sir Dan)',
          tenantName: 'Sir Dan',
          occupancyStatus: 'occupied',
          meterMode: 'absorber',
          sharesRemainder: false,
        },
      ],
    });

    assert.equal(result.effectiveRate, 14.8277);
    const prince = result.unitBills.find((b) => b.unitId === 'prince');
    const sirDan = result.unitBills.find((b) => b.unitId === 'sir-dan');
    if (!prince || !sirDan) {
      assert.fail('Expected prince and sir-dan unit bills');
    }
    assert.equal(prince.totalUsage, 34);
    assert.equal(Number(prince.amountExact.toFixed(4)), 504.1418);
    assert.equal(prince.amountRounded, 504.14);

    assert.equal(sirDan.totalUsage, 188);
    assert.equal(Number(sirDan.amountExact.toFixed(4)), 2787.6076);
    assert.equal(sirDan.amountRounded, 2787.61);
    assert.equal(result.totalTenantBillAmount, 3291.75);
    assert.equal(result.reconciliationVariance, 0.02);
  });

  it('isolates Upper Floor hallway remainder from Sir Dan on bottom floor', () => {
    const result = calculateBillingCycle({
      utilityType: 'electric',
      billingMonth: '2026-12',
      mainBillAmount: 4500,
      mainTotalUsage: 300,
      landlordDeductionAmount: 0,
      rateMode: 'derived_from_net_bill',
      ratePrecision: 'exact',
      rootRemainderRule: 'landlord_absorbs',
      nodes: [
        {
          kind: 'zone',
          id: 'upper-floor',
          name: 'Upper Floor Meter',
          meterMode: 'submetered',
          previousReading: 1000,
          currentReading: 1120,
          remainderRule: 'split_equal',
          children: [
            {
              kind: 'unit',
              id: 'prince',
              name: 'Unit A',
              tenantName: 'Prince',
              occupancyStatus: 'occupied',
              meterMode: 'submetered',
              previousReading: 1700,
              currentReading: 1740,
              sharesRemainder: true,
            },
            {
              kind: 'unit',
              id: 'neighbor',
              name: 'Unit B',
              tenantName: 'New Neighbor',
              occupancyStatus: 'occupied',
              meterMode: 'submetered',
              previousReading: 200,
              currentReading: 265,
              sharesRemainder: true,
            },
          ],
        },
        {
          kind: 'unit',
          id: 'sir-dan',
          name: 'Bottom Floor',
          tenantName: 'Sir Dan',
          occupancyStatus: 'occupied',
          meterMode: 'absorber',
          sharesRemainder: false,
        },
      ],
    });

    assert.equal(result.effectiveRate, 15);
    const prince = result.unitBills.find((b) => b.unitId === 'prince')!;
    const neighbor = result.unitBills.find((b) => b.unitId === 'neighbor')!;
    const sirDan = result.unitBills.find((b) => b.unitId === 'sir-dan')!;

    assert.equal(prince.baseUsage, 40);
    assert.equal(prince.remainderUsage, 7.5);
    assert.equal(prince.amountRounded, 712.5);

    assert.equal(neighbor.baseUsage, 65);
    assert.equal(neighbor.remainderUsage, 7.5);
    assert.equal(neighbor.amountRounded, 1087.5);

    assert.equal(sirDan.totalUsage, 180);
    assert.equal(sirDan.amountRounded, 2700);
    assert.equal(result.zoneSummaries[0].explicitChildUsage, 105);
    assert.equal(result.zoneSummaries[0].remainderUsage, 15);
    assert.equal(result.totalTenantBillAmount, 4500);
    assert.equal(result.reconciliationVariance, 0);
  });

  it('handles water billing: landlady minimum deduction, Sir Dan submetered, Upper Floor absorber split', () => {
    const baseInput = {
      utilityType: 'water' as const,
      billingMonth: '2026-12',
      mainBillAmount: 680,
      mainTotalUsage: 25,
      landlordDeductionAmount: 180,
      rateMode: 'derived_from_net_bill' as const,
      ratePrecision: 'exact' as const,
      rootRemainderRule: 'landlord_absorbs' as const,
    };

    // Scenario A: Future neighbor still vacant -> Prince absorbs entire Upper Floor water
    const soloResult = calculateBillingCycle({
      ...baseInput,
      nodes: [
        {
          kind: 'unit',
          id: 'sir-dan',
          name: 'Bottom Floor',
          tenantName: 'Sir Dan',
          occupancyStatus: 'occupied',
          meterMode: 'submetered',
          previousReading: 120,
          currentReading: 127,
          sharesRemainder: false,
        },
        {
          kind: 'zone',
          id: 'upper-floor-water',
          name: 'Upper Floor (Absorber)',
          meterMode: 'absorber',
          remainderRule: 'split_equal',
          children: [
            {
              kind: 'unit',
              id: 'prince',
              name: 'Unit A',
              tenantName: 'Prince',
              occupancyStatus: 'occupied',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
            {
              kind: 'unit',
              id: 'neighbor',
              name: 'Unit B',
              tenantName: null,
              occupancyStatus: 'vacant',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
          ],
        },
      ],
    });

    assert.equal(soloResult.effectiveRate, 20); // (680 - 180) / 25
    assert.equal(soloResult.unitBills.find((b) => b.unitId === 'sir-dan')!.amountRounded, 140);
    assert.equal(soloResult.unitBills.find((b) => b.unitId === 'prince')!.amountRounded, 360);
    assert.equal(soloResult.unitBills.find((b) => b.unitId === 'neighbor')!.isBillableToTenant, false);
    assert.equal(soloResult.totalTenantBillAmount, 500);

    // Scenario B: Future neighbor moves in -> Upper Floor absorbed water splits 50/50
    const sharedResult = calculateBillingCycle({
      ...baseInput,
      nodes: [
        {
          kind: 'unit',
          id: 'sir-dan',
          name: 'Bottom Floor',
          tenantName: 'Sir Dan',
          occupancyStatus: 'occupied',
          meterMode: 'submetered',
          previousReading: 120,
          currentReading: 127,
          sharesRemainder: false,
        },
        {
          kind: 'zone',
          id: 'upper-floor-water',
          name: 'Upper Floor (Absorber)',
          meterMode: 'absorber',
          remainderRule: 'split_equal',
          children: [
            {
              kind: 'unit',
              id: 'prince',
              name: 'Unit A',
              tenantName: 'Prince',
              occupancyStatus: 'occupied',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
            {
              kind: 'unit',
              id: 'neighbor',
              name: 'Unit B',
              tenantName: 'New Neighbor',
              occupancyStatus: 'occupied',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
          ],
        },
      ],
    });

    assert.equal(sharedResult.unitBills.find((b) => b.unitId === 'prince')!.totalUsage, 9);
    assert.equal(sharedResult.unitBills.find((b) => b.unitId === 'prince')!.amountRounded, 180);
    assert.equal(sharedResult.unitBills.find((b) => b.unitId === 'neighbor')!.totalUsage, 9);
    assert.equal(sharedResult.unitBills.find((b) => b.unitId === 'neighbor')!.amountRounded, 180);
    assert.equal(sharedResult.totalTenantBillAmount, 500);
  });

  it('handles other building where all rooms are submetered and common-area remainder splits equally', () => {
    const result = calculateBillingCycle({
      utilityType: 'electric',
      billingMonth: '2026-12',
      mainBillAmount: 2200,
      mainTotalUsage: 110,
      landlordDeductionAmount: 0,
      rateMode: 'derived_from_net_bill',
      ratePrecision: 'exact',
      rootRemainderRule: 'split_equal',
      nodes: [
        {
          kind: 'unit',
          id: 'r1',
          name: 'Room 1',
          tenantName: 'Ana',
          occupancyStatus: 'occupied',
          meterMode: 'submetered',
          previousReading: 500,
          currentReading: 550,
          sharesRemainder: true,
        },
        {
          kind: 'unit',
          id: 'r2',
          name: 'Room 2',
          tenantName: 'Ben',
          occupancyStatus: 'occupied',
          meterMode: 'submetered',
          previousReading: 300,
          currentReading: 350,
          sharesRemainder: true,
        },
        {
          kind: 'unit',
          id: 'r3',
          name: 'Room 3',
          tenantName: null,
          occupancyStatus: 'vacant',
          meterMode: 'submetered',
          previousReading: 100,
          currentReading: 102,
          sharesRemainder: true,
        },
      ],
    });

    // Main = 110, R1 = 50, R2 = 50, R3 (vacant) = 2 -> Remainder = 8 split equally between R1 & R2 (+4 each)
    assert.equal(result.effectiveRate, 20);
    assert.equal(result.unitBills.find((b) => b.unitId === 'r1')!.totalUsage, 54);
    assert.equal(result.unitBills.find((b) => b.unitId === 'r1')!.amountRounded, 1080);
    assert.equal(result.unitBills.find((b) => b.unitId === 'r2')!.totalUsage, 54);
    assert.equal(result.unitBills.find((b) => b.unitId === 'r2')!.amountRounded, 1080);
    assert.equal(result.vacantOrLandlordUsage, 2);
    assert.equal(result.vacantOrLandlordAmount, 40);
  });

  it('matches Nov 2026 handwritten water bill (gross rate 490/24, minimum 175, share 100) and scales when Unit B occupies', () => {
    const baseInput = {
      utilityType: 'water' as const,
      billingMonth: '2026-11',
      mainBillAmount: 490,
      mainTotalUsage: 24,
      landlordDeductionAmount: 100,
      waterMinimumCharge: 175,
      rateMode: 'derived_from_gross_bill' as const,
      ratePrecision: 'truncate_4' as const,
      rootRemainderRule: 'landlord_absorbs' as const,
    };

    const sirDanNode = {
      kind: 'unit' as const,
      id: 'sir-dan',
      name: 'Bottom Floor',
      tenantName: 'Sir Dan',
      occupancyStatus: 'occupied' as const,
      meterMode: 'submetered' as const,
      previousReading: 137,
      currentReading: 149,
      sharesRemainder: false,
    };

    // Scenario A: Nov 2026 sheet (Sir Dan & Prince only)
    const novResult = calculateBillingCycle({
      ...baseInput,
      nodes: [
        sirDanNode,
        {
          kind: 'zone',
          id: 'upper-floor-water',
          name: 'Upper Floor (Absorber)',
          meterMode: 'absorber',
          remainderRule: 'split_equal',
          children: [
            {
              kind: 'unit',
              id: 'prince',
              name: 'Upper Unit A',
              tenantName: 'Prince',
              occupancyStatus: 'occupied',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
            {
              kind: 'unit',
              id: 'neighbor',
              name: 'Upper Unit B',
              tenantName: 'Future Neighbor',
              occupancyStatus: 'vacant',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
          ],
        },
      ],
    });

    assert.equal(novResult.effectiveRate, 20.4166);
    const sirDanNov = novResult.unitBills.find((b) => b.unitId === 'sir-dan')!;
    const princeNov = novResult.unitBills.find((b) => b.unitId === 'prince')!;
    assert.equal(sirDanNov.totalUsage, 12);
    assert.equal(sirDanNov.minimumShareAmount, 37.5);
    assert.equal(Number(sirDanNov.amountExact.toFixed(4)), 282.4992);
    assert.equal(sirDanNov.amountRounded, 282.5);

    assert.equal(princeNov.totalUsage, 12);
    assert.equal(princeNov.minimumCreditAmount, 175);
    assert.equal(princeNov.minimumShareAmount, 37.5);
    assert.equal(Number(princeNov.amountExact.toFixed(4)), 107.4992);
    assert.equal(princeNov.amountRounded, 107.5);
    assert.equal(novResult.totalTenantBillAmount, 390);
    assert.equal(novResult.reconciliationVariance, 0);

    // Scenario B: Unit B moves in -> remaining ₱75 minimum splits 3 ways (₱25 each), absorber ₱69.9992 splits 2 ways
    const sharedResult = calculateBillingCycle({
      ...baseInput,
      billingMonth: '2026-12',
      nodes: [
        sirDanNode,
        {
          kind: 'zone',
          id: 'upper-floor-water',
          name: 'Upper Floor (Absorber)',
          meterMode: 'absorber',
          remainderRule: 'split_equal',
          children: [
            {
              kind: 'unit',
              id: 'prince',
              name: 'Upper Unit A',
              tenantName: 'Prince',
              occupancyStatus: 'occupied',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
            {
              kind: 'unit',
              id: 'neighbor',
              name: 'Upper Unit B',
              tenantName: 'Future Neighbor',
              occupancyStatus: 'occupied',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
          ],
        },
      ],
    });

    const sirDanShared = sharedResult.unitBills.find((b) => b.unitId === 'sir-dan')!;
    const princeShared = sharedResult.unitBills.find((b) => b.unitId === 'prince')!;
    const neighborShared = sharedResult.unitBills.find((b) => b.unitId === 'neighbor')!;
    assert.equal(sirDanShared.minimumShareAmount, 25);
    assert.equal(sirDanShared.amountRounded, 270);
    assert.equal(princeShared.minimumShareAmount, 25);
    assert.equal(princeShared.amountRounded, 60);
    assert.equal(neighborShared.amountRounded, 60);
    assert.equal(sharedResult.totalTenantBillAmount, 390);
    assert.equal(sharedResult.reconciliationVariance, 0);
  });

  it('excludes a submetered unit from this month bill: usage 0, not billable, previous reading preserved', () => {
    const result = calculateBillingCycle({
      utilityType: 'electric',
      billingMonth: '2026-12',
      mainBillAmount: 4500,
      mainTotalUsage: 300,
      landlordDeductionAmount: 0,
      rateMode: 'derived_from_net_bill',
      ratePrecision: 'truncate_4',
      rootRemainderRule: 'landlord_absorbs',
      nodes: [
        {
          kind: 'unit',
          id: 'prince',
          name: 'Prince',
          tenantName: 'Prince',
          occupancyStatus: 'occupied',
          meterMode: 'submetered',
          previousReading: 1699,
          currentReading: 1739,
          sharesRemainder: false,
        },
        {
          kind: 'unit',
          id: 'unit-b',
          name: 'Unit B',
          tenantName: 'Future Neighbor',
          occupancyStatus: 'occupied',
          meterMode: 'submetered',
          previousReading: 488,
          currentReading: null,
          sharesRemainder: false,
          excludeFromBill: true,
        },
        {
          kind: 'unit',
          id: 'sir-dan',
          name: 'Sir Dan',
          tenantName: 'Sir Dan',
          occupancyStatus: 'occupied',
          meterMode: 'absorber',
          sharesRemainder: false,
        },
      ],
    });

    const unitB = result.unitBills.find((b) => b.unitId === 'unit-b');
    assert.ok(unitB, 'Unit B should still produce a bill line');
    assert.equal(unitB!.excludedFromBill, true);
    assert.equal(unitB!.isBillableToTenant, false);
    assert.equal(unitB!.totalUsage, 0);
    assert.equal(unitB!.amountRounded, 0);
    assert.equal(unitB!.previousReading, 488);
    assert.equal(unitB!.currentReading, null);
    assert.ok(
      unitB!.notes?.some((n) => n.includes('Not billed this month')),
      'excluded unit should carry a not-billed note'
    );

    const prince = result.unitBills.find((b) => b.unitId === 'prince')!;
    assert.equal(prince.isBillableToTenant, true);
    assert.equal(prince.excludedFromBill, undefined);
    assert.equal(prince.totalUsage, 40);
    assert.equal(prince.amountRounded, 600);

    const sirDan = result.unitBills.find((b) => b.unitId === 'sir-dan')!;
    assert.equal(sirDan.isBillableToTenant, true);
    assert.equal(sirDan.excludedFromBill, undefined);

    // Excluded unit contributes nothing to the tenant total.
    assert.equal(
      result.unitBills.filter((b) => b.isBillableToTenant).length,
      2
    );
    assert.equal(
      result.unitBills.filter((b) => b.excludedFromBill).length,
      1
    );
  });

  it('excludes an absorber unit so the minimum share concentrates on the remaining absorber', () => {
    const baseInput = {
      utilityType: 'water' as const,
      billingMonth: '2026-12',
      mainBillAmount: 490,
      mainTotalUsage: 24,
      landlordDeductionAmount: 100,
      waterMinimumCharge: 175,
      rateMode: 'derived_from_gross_bill' as const,
      ratePrecision: 'truncate_4' as const,
      rootRemainderRule: 'landlord_absorbs' as const,
    };

    const sirDanNode = {
      kind: 'unit' as const,
      id: 'sir-dan',
      name: 'Bottom Floor',
      tenantName: 'Sir Dan',
      occupancyStatus: 'occupied' as const,
      meterMode: 'submetered' as const,
      previousReading: 149,
      currentReading: 161,
      sharesRemainder: false,
    };

    // All three included -> baseline (₱25 minimum share each).
    const allIncluded = calculateBillingCycle({
      ...baseInput,
      nodes: [
        sirDanNode,
        {
          kind: 'zone',
          id: 'upper-floor-water',
          name: 'Upper Floor (Absorber)',
          meterMode: 'absorber',
          remainderRule: 'split_equal',
          children: [
            {
              kind: 'unit',
              id: 'prince',
              name: 'Upper Unit A',
              tenantName: 'Prince',
              occupancyStatus: 'occupied',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
            {
              kind: 'unit',
              id: 'neighbor',
              name: 'Upper Unit B',
              tenantName: 'Future Neighbor',
              occupancyStatus: 'occupied',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
          ],
        },
      ],
    });

    assert.equal(allIncluded.totalTenantBillAmount, 390);
    const princeAll = allIncluded.unitBills.find((b) => b.unitId === 'prince')!;
    const neighborAll = allIncluded.unitBills.find((b) => b.unitId === 'neighbor')!;
    assert.equal(princeAll.minimumShareAmount, 25);
    assert.equal(neighborAll.minimumShareAmount, 25);

    // Unit B excluded -> ₱75 minimum now splits 2 ways (₱37.50 each),
    // Unit B is not billable with usage 0.
    const unitBExcluded = calculateBillingCycle({
      ...baseInput,
      nodes: [
        sirDanNode,
        {
          kind: 'zone',
          id: 'upper-floor-water',
          name: 'Upper Floor (Absorber)',
          meterMode: 'absorber',
          remainderRule: 'split_equal',
          children: [
            {
              kind: 'unit',
              id: 'prince',
              name: 'Upper Unit A',
              tenantName: 'Prince',
              occupancyStatus: 'occupied',
              meterMode: 'absorber',
              sharesRemainder: true,
            },
            {
              kind: 'unit',
              id: 'neighbor',
              name: 'Upper Unit B',
              tenantName: 'Future Neighbor',
              occupancyStatus: 'occupied',
              meterMode: 'absorber',
              sharesRemainder: true,
              excludeFromBill: true,
            },
          ],
        },
      ],
    });

    const neighborEx = unitBExcluded.unitBills.find((b) => b.unitId === 'neighbor')!;
    assert.equal(neighborEx.excludedFromBill, true);
    assert.equal(neighborEx.isBillableToTenant, false);
    assert.equal(neighborEx.totalUsage, 0);
    assert.equal(neighborEx.amountRounded, 0);
    assert.ok(
      neighborEx.notes?.some((n) => n.includes('Not billed this month'))
    );

    const princeEx = unitBExcluded.unitBills.find((b) => b.unitId === 'prince')!;
    // ₱75 minimum split across Sir Dan + Prince only.
    assert.equal(princeEx.minimumShareAmount, 37.5);

    assert.equal(unitBExcluded.unitBills.filter((b) => b.excludedFromBill).length, 1);
    assert.equal(unitBExcluded.unitBills.filter((b) => b.isBillableToTenant).length, 2);
  });
});
