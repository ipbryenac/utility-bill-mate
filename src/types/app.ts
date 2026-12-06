import type {
  BillingCalculationResult,
  OccupancyStatus,
  RateMode,
  RatePrecision,
  RemainderSplitRule,
  UnitMeterMode,
  UtilityType,
  ZoneMeterMode,
} from '../engine/types.ts';

export type PaymentStatus = 'unpaid' | 'paid';

export interface BuildingRecord {
  id: string;
  name: string;
  address: string;
  sortOrder: number;
  createdAt: string;
}

export interface UnitRecord {
  id: string;
  buildingId: string;
  name: string;
  tenantName: string | null;
  occupancyStatus: OccupancyStatus;
  monthlyRent: number;
  sortOrder: number;
}

export interface UtilityZoneRecord {
  id: string;
  buildingId: string;
  utilityType: UtilityType;
  name: string;
  meterMode: ZoneMeterMode;
  remainderRule: RemainderSplitRule;
  lastReading: number | null;
  lastPhotoUri: string | null;
  sortOrder: number;
}

export interface UnitUtilityConfigRecord {
  unitId: string;
  utilityType: UtilityType;
  zoneId: string | null;
  meterMode: UnitMeterMode;
  sharesRemainder: boolean;
  fixedAmount: number;
  lastReading: number | null;
  lastPhotoUri: string | null;
}

export interface BuildingUtilitySettingsRecord {
  buildingId: string;
  utilityType: UtilityType;
  rateMode: RateMode;
  ratePrecision: RatePrecision;
  defaultLandlordDeduction: number;
  defaultWaterMinimum: number;
  rootRemainderRule: RemainderSplitRule;
}

export interface BuildingWorkspace {
  building: BuildingRecord;
  units: UnitRecord[];
  zones: Record<UtilityType, UtilityZoneRecord[]>;
  unitConfigs: Record<UtilityType, Record<string, UnitUtilityConfigRecord>>;
  settings: Record<UtilityType, BuildingUtilitySettingsRecord>;
}

export interface MeterDraftEntry {
  previousReading: string;
  currentReading: string;
  fixedAmount: string;
  photoUri: string | null;
}

export interface BillingCycleDraft {
  buildingId: string;
  utilityType: UtilityType;
  billingMonth: string;
  mainBillAmount: string;
  mainTotalUsage: string;
  landlordDeductionAmount: string;
  waterMinimumCharge: string;
  rateMode: RateMode;
  manualRate: string;
  ratePrecision: RatePrecision;
  rootRemainderRule: RemainderSplitRule;
  zoneDrafts: Record<string, MeterDraftEntry>;
  unitDrafts: Record<string, MeterDraftEntry>;
  /** Units that are occupied in Buildings but left out of this specific month's bill. */
  excludedUnitIds: string[];
}

export interface SavedBillingCycleRecord {
  id: string;
  buildingId: string;
  buildingName: string;
  utilityType: UtilityType;
  billingMonth: string;
  mainBillAmount: number;
  mainTotalUsage: number;
  landlordDeductionAmount: number;
  waterMinimumCharge: number;
  rateMode: RateMode;
  manualRate: number | null;
  ratePrecision: RatePrecision;
  effectiveRate: number;
  rootRemainderRule: RemainderSplitRule;
  reconciliationVariance: number;
  result: BillingCalculationResult;
  savedAt: string;
}

export interface UnitBillSnapshotRecord {
  id: string;
  cycleId: string;
  buildingId: string;
  utilityType: UtilityType;
  billingMonth: string;
  unitId: string;
  unitName: string;
  tenantName: string | null;
  zoneName: string | null;
  occupancyStatus: OccupancyStatus;
  meterMode: UnitMeterMode;
  previousReading: number | null;
  currentReading: number | null;
  baseUsage: number;
  remainderUsage: number;
  totalUsage: number;
  effectiveRate: number;
  amountDue: number;
  isBillable: boolean;
  photoUri: string | null;
  paymentStatus: PaymentStatus;
  paidAt: string | null;
}
