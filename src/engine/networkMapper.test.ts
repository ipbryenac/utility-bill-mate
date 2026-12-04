import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBillingCycle } from './billingEngine.ts';
import { buildCalculationInput, createDraftFromWorkspace } from './networkMapper.ts';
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

  it('computes Main Residence Water with Landlady minimum deduction and Sir Dan submetered', () => {
    const ws = workspaceFromSeed('bldg-main-residence');
    ws.units[1] = { ...ws.units[1], occupancyStatus: 'occupied', tenantName: 'Marco' };

    const draft = createDraftFromWorkspace(ws, 'water', '2026-12');
    draft.mainBillAmount = '680';
    draft.mainTotalUsage = '25';
    draft.landlordDeductionAmount = '180';
    draft.unitDrafts['unit-main-sirdan'] = {
      previousReading: '120',
      currentReading: '127',
      fixedAmount: '',
      photoUri: null,
    };

    const calc = calculateBillingCycle(buildCalculationInput(ws, draft));
    assert.equal(calc.effectiveRate, 20);
    assert.equal(calc.unitBills.find((b) => b.unitId === 'unit-main-sirdan')!.amountRounded, 140);
    assert.equal(calc.unitBills.find((b) => b.unitId === 'unit-main-prince')!.amountRounded, 180);
    assert.equal(calc.unitBills.find((b) => b.unitId === 'unit-main-neighbor')!.amountRounded, 180);
  });
});
