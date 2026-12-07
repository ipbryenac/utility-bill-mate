/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBillingCycle } from './billingEngine.ts';
import {
  buildCalculationInput,
  createDraftForMonth,
  createDraftFromWorkspace,
  findNextUnsavedMonth,
  findPreviousSavedCycle,
  shiftMonth,
} from './networkMapper.ts';
import { buildDefaultSeedPayload } from '../db/seedData.ts';
import type { BuildingWorkspace } from '../types/app.ts';

function workspaceFromSeed(buildingId: string): BuildingWorkspace {
  const seed = buildDefaultSeedPayload('2026-12-01T00:00:00.000Z');
  const building = seed.buildings.find((b) => b.id === buildingId)!;
  const units = seed.units.filter((u) => u.buildingId === buildingId);
  const electricZones = seed.zones.filter(
    (z) => z.buildingId === buildingId && z.utilityType === 'electric'
  );
  const waterZones = seed.zones.filter(
    (z) => z.buildingId === buildingId && z.utilityType === 'water'
  );

  const unitIds = new Set(units.map((u) => u.id));
  const elecCfg: BuildingWorkspace['unitConfigs']['electric'] = {};
  const waterCfg: BuildingWorkspace['unitConfigs']['water'] = {};
  for (const cfg of seed.unitConfigs) {
    if (!unitIds.has(cfg.unitId)) continue;
    if (cfg.utilityType === 'electric') elecCfg[cfg.unitId] = cfg;
    else waterCfg[cfg.unitId] = cfg;
  }

  return {
    building,
    units,
    zones: { electric: electricZones, water: waterZones },
    unitConfigs: { electric: elecCfg, water: waterCfg },
    settings: {
      electric: seed.settings.find(
        (s) => s.buildingId === buildingId && s.utilityType === 'electric'
      )!,
      water: seed.settings.find(
        (s) => s.buildingId === buildingId && s.utilityType === 'water'
      )!,
    },
  };
}

describe('networkMapper + seed presets', () => {
  it('computes Main Residence Electric when Future Neighbor becomes occupied', () => {
    const ws = workspaceFromSeed('bldg-main-residence');
    // Future neighbor moves in
    ws.units[1] = { ...ws.units[1], occupancyStatus: 'occupied', tenantName: 'Marco' };

    const draft = createDraftFromWorkspace(ws, 'electric', '2026-12');
    draft.mainBillAmount = '4500';
    draft.mainTotalUsage = '300';
    draft.zoneDrafts['zone-main-elec-upper'] = {
      previousReading: '1000',
      currentReading: '1120',
      fixedAmount: '',
      photoUri: null,
    };
    draft.unitDrafts['unit-main-prince'] = {
      previousReading: '1699',
      currentReading: '1739',
      fixedAmount: '',
      photoUri: null,
    };
    draft.unitDrafts['unit-main-neighbor'] = {
      previousReading: '200',
      currentReading: '265',
      fixedAmount: '',
      photoUri: null,
    };

    const calc = calculateBillingCycle(buildCalculationInput(ws, draft));
    assert.equal(calc.effectiveRate, 15);
    assert.equal(calc.unitBills.find((b) => b.unitId === 'unit-main-prince')!.amountRounded, 712.5);
    assert.equal(
      calc.unitBills.find((b) => b.unitId === 'unit-main-neighbor')!.amountRounded,
      1087.5
    );
    assert.equal(calc.unitBills.find((b) => b.unitId === 'unit-main-sirdan')!.amountRounded, 2700);
  });

  it('computes Main Residence Water with gross rate, Water Minimum 175, Landlady Share 100, and Sir Dan submetered', () => {
    const ws = workspaceFromSeed('bldg-main-residence');

    const draft = createDraftFromWorkspace(ws, 'water', '2026-12');
    assert.equal(draft.landlordDeductionAmount, '100');
    assert.equal(draft.waterMinimumCharge, '175');
    assert.equal(draft.rateMode, 'derived_from_gross_bill');
    assert.equal(draft.unitDrafts['unit-main-sirdan'].previousReading, '149');

    draft.mainBillAmount = '490';
    draft.mainTotalUsage = '24';
    draft.unitDrafts['unit-main-sirdan'] = {
      previousReading: '137',
      currentReading: '149',
      fixedAmount: '',
      photoUri: null,
    };

    const calc = calculateBillingCycle(buildCalculationInput(ws, draft));
    assert.equal(calc.effectiveRate, 20.4166);
    assert.equal(calc.unitBills.find((b) => b.unitId === 'unit-main-sirdan')!.amountRounded, 282.5);
    assert.equal(calc.unitBills.find((b) => b.unitId === 'unit-main-prince')!.amountRounded, 107.5);
    assert.equal(calc.unitBills.find((b) => b.unitId === 'unit-main-neighbor')!.isBillableToTenant, false);
  });

  it('reconstructs saved month draft without resetting totals to zero, and pre-fills next month', () => {
    const seed = buildDefaultSeedPayload('2026-12-01T00:00:00.000Z');
    const ws = workspaceFromSeed('bldg-main-residence');

    const savedNov = createDraftForMonth(ws, 'electric', '2026-11', seed.savedCycles);
    assert.equal(savedNov.mainBillAmount, '3291.77');
    assert.equal(savedNov.mainTotalUsage, '222');
    assert.equal(savedNov.zoneDrafts['zone-main-elec-upper'].previousReading, '1665');
    assert.equal(savedNov.zoneDrafts['zone-main-elec-upper'].currentReading, '1699');
    assert.equal(savedNov.unitDrafts['unit-main-prince'].previousReading, '328');
    assert.equal(savedNov.unitDrafts['unit-main-prince'].currentReading, '355');
    assert.equal(savedNov.zoneDrafts['zone-main-elec-upper'].photoUri, 'asset:upper-floor-nov-2026');
    assert.equal(savedNov.unitDrafts['unit-main-prince'].photoUri, 'asset:unit-a-nov-2026');

    const nextDec = createDraftForMonth(ws, 'electric', '2026-12', seed.savedCycles);
    assert.equal(nextDec.mainBillAmount, '');
    assert.equal(nextDec.zoneDrafts['zone-main-elec-upper'].previousReading, '1699');
    assert.equal(nextDec.unitDrafts['unit-main-prince'].previousReading, '355');
    assert.equal(nextDec.unitDrafts['unit-main-prince'].currentReading, '');
    assert.equal(nextDec.unitDrafts['unit-main-neighbor'].previousReading, '488');
  });

  it('finds the most recent previous bill for reference values and rolls over readings chronologically', () => {
    const seed = buildDefaultSeedPayload('2026-12-01T00:00:00.000Z');
    const ws = workspaceFromSeed('bldg-main-residence');
    ws.units[1] = { ...ws.units[1], occupancyStatus: 'occupied', tenantName: 'Future Neighbor' };

    const decDraft = createDraftFromWorkspace(ws, 'electric', '2026-12');
    decDraft.mainBillAmount = '4500';
    decDraft.mainTotalUsage = '300';
    decDraft.zoneDrafts['zone-main-elec-upper'].previousReading = '1000';
    decDraft.zoneDrafts['zone-main-elec-upper'].currentReading = '1120';
    decDraft.unitDrafts['unit-main-prince'].previousReading = '1700';
    decDraft.unitDrafts['unit-main-prince'].currentReading = '1739';
    decDraft.unitDrafts['unit-main-neighbor'].previousReading = '448';
    decDraft.unitDrafts['unit-main-neighbor'].currentReading = '454';
    const decResult = calculateBillingCycle(buildCalculationInput(ws, decDraft));

    const decCycle = {
      id: 'cycle-2026-12',
      buildingId: ws.building.id,
      buildingName: ws.building.name,
      utilityType: 'electric' as const,
      billingMonth: '2026-12',
      mainBillAmount: decResult.mainBillAmount,
      mainTotalUsage: decResult.mainTotalUsage,
      landlordDeductionAmount: decResult.landlordDeductionAmount,
      waterMinimumCharge: 0,
      rateMode: 'derived_from_net_bill' as const,
      manualRate: null,
      ratePrecision: 'truncate_4' as const,
      effectiveRate: decResult.effectiveRate,
      rootRemainderRule: 'landlord_absorbs' as const,
      reconciliationVariance: decResult.reconciliationVariance,
      result: decResult,
      savedAt: '2026-12-31T00:00:00.000Z',
    };

    const allCycles = [...seed.savedCycles, decCycle];

    // On Jan 2027, the previous bill reference is Dec 2026 (4500 / 300), not Nov 2026
    const prevForJan = findPreviousSavedCycle(allCycles, ws.building.id, 'electric', '2027-01');
    assert.equal(prevForJan?.billingMonth, '2026-12');
    assert.equal(prevForJan?.mainBillAmount, 4500);
    assert.equal(prevForJan?.mainTotalUsage, 300);

    // Water has Nov 2026 seeded (490 / 24); Other Building has no saved bills yet -> undefined
    const prevForWater = findPreviousSavedCycle(allCycles, ws.building.id, 'water', '2027-01');
    assert.equal(prevForWater?.billingMonth, '2026-11');
    assert.equal(prevForWater?.mainBillAmount, 490);
    assert.equal(
      findPreviousSavedCycle(allCycles, 'bldg-other-units', 'electric', '2027-01'),
      undefined
    );

    // On Jan 2027, previous readings come chronologically from Dec 2026
    const janDraft = createDraftForMonth(ws, 'electric', '2027-01', allCycles);
    assert.equal(janDraft.unitDrafts['unit-main-prince'].previousReading, '1739');
    assert.equal(janDraft.unitDrafts['unit-main-neighbor'].previousReading, '454');
    assert.equal(janDraft.zoneDrafts['zone-main-elec-upper'].previousReading, '1120');
  });

  it('lands on the earliest unsaved month >= current month per building & utility', () => {
    assert.equal(shiftMonth('2026-12', 1), '2027-01');
    assert.equal(shiftMonth('2027-01', -1), '2026-12');

    const seed = buildDefaultSeedPayload('2026-12-01T00:00:00.000Z');
    const decElec = {
      ...seed.savedCycles[0],
      id: 'cycle-dec-elec',
      billingMonth: '2026-12',
    };
    const janElec = {
      ...seed.savedCycles[0],
      id: 'cycle-jan-elec',
      billingMonth: '2027-01',
    };
    const cycles = [...seed.savedCycles, decElec, janElec];

    // Electric has Dec 2026 and Jan 2027 saved -> lands on Feb 2027
    assert.equal(
      findNextUnsavedMonth(cycles, 'bldg-main-residence', 'electric', '2026-12'),
      '2027-02'
    );
    // Water only has Nov 2026 saved -> lands on Dec 2026 (current month)
    assert.equal(
      findNextUnsavedMonth(cycles, 'bldg-main-residence', 'water', '2026-12'),
      '2026-12'
    );
    // Empty building lands directly on current month
    assert.equal(
      findNextUnsavedMonth(cycles, 'bldg-other-units', 'electric', '2026-12'),
      '2026-12'
    );
  });
});
