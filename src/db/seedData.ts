import { calculateBillingCycle } from '../engine/billingEngine.ts';
import type {
  BuildingRecord,
  BuildingUtilitySettingsRecord,
  SavedBillingCycleRecord,
  UnitBillSnapshotRecord,
  UnitRecord,
  UnitUtilityConfigRecord,
  UtilityZoneRecord,
} from '../types/app.ts';

export interface SeedPayload {
  buildings: BuildingRecord[];
  units: UnitRecord[];
  zones: UtilityZoneRecord[];
  unitConfigs: UnitUtilityConfigRecord[];
  settings: BuildingUtilitySettingsRecord[];
  savedCycles: SavedBillingCycleRecord[];
  snapshots: UnitBillSnapshotRecord[];
}

export function buildDefaultSeedPayload(nowIso = new Date().toISOString()): SeedPayload {
  const b1Id = 'bldg-main-residence';
  const b2Id = 'bldg-other-units';

  const buildings: BuildingRecord[] = [
    {
      id: b1Id,
      name: 'Main Residence (2-Floor)',
      address: 'Upper Floor Meter + Bottom Floor',
      sortOrder: 0,
      createdAt: nowIso,
    },
    {
      id: b2Id,
      name: 'Other Building (2 Units)',
      address: '1 Sub-meter + 1 Absorber',
      sortOrder: 1,
      createdAt: nowIso,
    },
  ];

  const units: UnitRecord[] = [
    {
      id: 'unit-main-prince',
      buildingId: b1Id,
      name: 'Upper Unit A',
      tenantName: 'Prince',
      occupancyStatus: 'occupied',
      monthlyRent: 0,
      sortOrder: 0,
    },
    {
      id: 'unit-main-neighbor',
      buildingId: b1Id,
      name: 'Upper Unit B',
      tenantName: 'Future Neighbor',
      occupancyStatus: 'vacant',
      monthlyRent: 0,
      sortOrder: 1,
    },
    {
      id: 'unit-main-sirdan',
      buildingId: b1Id,
      name: 'Bottom Floor',
      tenantName: 'Sir Dan',
      occupancyStatus: 'occupied',
      monthlyRent: 0,
      sortOrder: 2,
    },
    {
      id: 'unit-other-1',
      buildingId: b2Id,
      name: 'Unit 1',
      tenantName: 'Tenant 1',
      occupancyStatus: 'occupied',
      monthlyRent: 0,
      sortOrder: 0,
    },
    {
      id: 'unit-other-2',
      buildingId: b2Id,
      name: 'Unit 2',
      tenantName: 'Tenant 2',
      occupancyStatus: 'occupied',
      monthlyRent: 0,
      sortOrder: 1,
    },
  ];

  const zones: UtilityZoneRecord[] = [
    {
      id: 'zone-main-elec-upper',
      buildingId: b1Id,
      utilityType: 'electric',
      name: 'Upper Floor Meter',
      meterMode: 'submetered',
      remainderRule: 'split_equal',
      lastReading: null,
      lastPhotoUri: null,
      sortOrder: 0,
    },
    {
      id: 'zone-main-water-upper',
      buildingId: b1Id,
      utilityType: 'water',
      name: 'Upper Floor (Absorber)',
      meterMode: 'absorber',
      remainderRule: 'split_equal',
      lastReading: null,
      lastPhotoUri: null,
      sortOrder: 0,
    },
  ];

  const unitConfigs: UnitUtilityConfigRecord[] = [
    // Building 1 - Electric
    {
      unitId: 'unit-main-prince',
      utilityType: 'electric',
      zoneId: 'zone-main-elec-upper',
      meterMode: 'submetered',
      sharesRemainder: true,
      fixedAmount: 0,
      lastReading: 1699,
      lastPhotoUri: null,
    },
    {
      unitId: 'unit-main-neighbor',
      utilityType: 'electric',
      zoneId: 'zone-main-elec-upper',
      meterMode: 'submetered',
      sharesRemainder: true,
      fixedAmount: 0,
      lastReading: null,
      lastPhotoUri: null,
    },
    {
      unitId: 'unit-main-sirdan',
      utilityType: 'electric',
      zoneId: null,
      meterMode: 'absorber',
      sharesRemainder: false,
      fixedAmount: 0,
      lastReading: null,
      lastPhotoUri: null,
    },

    // Building 1 - Water (Sir Dan submetered, Upper Floor is absorber, Landlady pays minimum)
    {
      unitId: 'unit-main-prince',
      utilityType: 'water',
      zoneId: 'zone-main-water-upper',
      meterMode: 'absorber',
      sharesRemainder: true,
      fixedAmount: 0,
      lastReading: null,
      lastPhotoUri: null,
    },
    {
      unitId: 'unit-main-neighbor',
      utilityType: 'water',
      zoneId: 'zone-main-water-upper',
      meterMode: 'absorber',
      sharesRemainder: true,
      fixedAmount: 0,
      lastReading: null,
      lastPhotoUri: null,
    },
    {
      unitId: 'unit-main-sirdan',
      utilityType: 'water',
      zoneId: null,
      meterMode: 'submetered',
      sharesRemainder: false,
      fixedAmount: 0,
      lastReading: null,
      lastPhotoUri: null,
    },

    // Building 2 - Electric
    {
      unitId: 'unit-other-1',
      utilityType: 'electric',
      zoneId: null,
      meterMode: 'submetered',
      sharesRemainder: false,
      fixedAmount: 0,
      lastReading: null,
      lastPhotoUri: null,
    },
    {
      unitId: 'unit-other-2',
      utilityType: 'electric',
      zoneId: null,
      meterMode: 'absorber',
      sharesRemainder: false,
      fixedAmount: 0,
      lastReading: null,
      lastPhotoUri: null,
    },

    // Building 2 - Water
    {
      unitId: 'unit-other-1',
      utilityType: 'water',
      zoneId: null,
      meterMode: 'submetered',
      sharesRemainder: false,
      fixedAmount: 0,
      lastReading: null,
      lastPhotoUri: null,
    },
    {
      unitId: 'unit-other-2',
      utilityType: 'water',
      zoneId: null,
      meterMode: 'absorber',
      sharesRemainder: false,
      fixedAmount: 0,
      lastReading: null,
      lastPhotoUri: null,
    },
  ];

  const settings: BuildingUtilitySettingsRecord[] = [
    {
      buildingId: b1Id,
      utilityType: 'electric',
      rateMode: 'derived_from_net_bill',
      ratePrecision: 'truncate_4',
      defaultLandlordDeduction: 0,
      rootRemainderRule: 'landlord_absorbs',
    },
    {
      buildingId: b1Id,
      utilityType: 'water',
      rateMode: 'derived_from_net_bill',
      ratePrecision: 'exact',
      defaultLandlordDeduction: 180,
      rootRemainderRule: 'landlord_absorbs',
    },
    {
      buildingId: b2Id,
      utilityType: 'electric',
      rateMode: 'derived_from_net_bill',
      ratePrecision: 'truncate_4',
      defaultLandlordDeduction: 0,
      rootRemainderRule: 'landlord_absorbs',
    },
    {
      buildingId: b2Id,
      utilityType: 'water',
      rateMode: 'derived_from_net_bill',
      ratePrecision: 'exact',
      defaultLandlordDeduction: 0,
      rootRemainderRule: 'landlord_absorbs',
    },
  ];

  // Historical Nov 2024 Electric sheet (exact match to handwritten reference)
  const nov2024Result = calculateBillingCycle({
    utilityType: 'electric',
    billingMonth: '2024-11',
    mainBillAmount: 3291.77,
    mainTotalUsage: 222,
    landlordDeductionAmount: 0,
    rateMode: 'derived_from_net_bill',
    ratePrecision: 'truncate_4',
    rootRemainderRule: 'landlord_absorbs',
    nodes: [
      {
        kind: 'unit',
        id: 'unit-main-prince',
        name: 'Upper Unit A',
        tenantName: 'Prince',
        occupancyStatus: 'occupied',
        meterMode: 'submetered',
        previousReading: 1665,
        currentReading: 1699,
        sharesRemainder: false,
      },
      {
        kind: 'unit',
        id: 'unit-main-sirdan',
        name: 'Bottom Floor',
        tenantName: 'Sir Dan',
        occupancyStatus: 'occupied',
        meterMode: 'absorber',
        sharesRemainder: false,
      },
    ],
  });

  const novCycleId = 'cycle-demo-2024-11-electric';
  const savedCycles: SavedBillingCycleRecord[] = [
    {
      id: novCycleId,
      buildingId: b1Id,
      buildingName: 'Main Residence (2-Floor)',
      utilityType: 'electric',
      billingMonth: '2024-11',
      mainBillAmount: nov2024Result.mainBillAmount,
      mainTotalUsage: nov2024Result.mainTotalUsage,
      landlordDeductionAmount: nov2024Result.landlordDeductionAmount,
      rateMode: 'derived_from_net_bill',
      manualRate: null,
      ratePrecision: 'truncate_4',
      effectiveRate: nov2024Result.effectiveRate,
      rootRemainderRule: 'landlord_absorbs',
      reconciliationVariance: nov2024Result.reconciliationVariance,
      result: nov2024Result,
      savedAt: '2024-11-30T10:00:00.000Z',
    },
  ];

  const snapshots: UnitBillSnapshotRecord[] = nov2024Result.unitBills.map((line) => ({
    id: `snap-${novCycleId}-${line.unitId}`,
    cycleId: novCycleId,
    buildingId: b1Id,
    utilityType: 'electric',
    billingMonth: '2024-11',
    unitId: line.unitId,
    unitName: line.unitName,
    tenantName: line.tenantName,
    zoneName: line.zoneName,
    occupancyStatus: line.occupancyStatus,
    meterMode: line.meterMode,
    previousReading: line.previousReading,
    currentReading: line.currentReading,
    baseUsage: line.baseUsage,
    remainderUsage: line.remainderUsage,
    totalUsage: line.totalUsage,
    effectiveRate: line.effectiveRate,
    amountDue: line.amountRounded,
    isBillable: line.isBillableToTenant,
    photoUri: line.photoUri,
    paymentStatus: 'paid',
    paidAt: '2024-12-01T09:00:00.000Z',
  }));

  return {
    buildings,
    units,
    zones,
    unitConfigs,
    settings,
    savedCycles,
    snapshots,
  };
}
