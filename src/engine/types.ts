export type UtilityType = 'electric' | 'water';

export type RateMode =
  | 'derived_from_gross_bill'
  | 'derived_from_net_bill'
  | 'derived_from_billed_usage'
  | 'manual_rate';

export type RatePrecision = 'exact' | 'round_4' | 'truncate_4' | 'round_2';

export type RemainderSplitRule =
  | 'split_equal'
  | 'split_proportional'
  | 'landlord_absorbs';

export type OccupancyStatus = 'occupied' | 'vacant';

export type UnitMeterMode =
  | 'submetered'
  | 'absorber'
  | 'fixed_amount'
  | 'none';

export type ZoneMeterMode = 'submetered' | 'absorber';

export interface MeterReadingInput {
  previousReading?: number | null;
  currentReading?: number | null;
  fixedAmount?: number | null;
  photoUri?: string | null;
}

export interface UnitNodeInput extends MeterReadingInput {
  kind: 'unit';
  id: string;
  name: string;
  tenantName?: string | null;
  occupancyStatus: OccupancyStatus;
  meterMode: UnitMeterMode;
  sharesRemainder: boolean;
  /** When true, the unit is occupied but left out of this specific month's bill. */
  excludeFromBill?: boolean;
}

export interface ZoneNodeInput extends MeterReadingInput {
  kind: 'zone';
  id: string;
  name: string;
  meterMode: ZoneMeterMode;
  remainderRule: RemainderSplitRule;
  children: BillingNodeInput[];
}

export type BillingNodeInput = UnitNodeInput | ZoneNodeInput;

export interface BillingCalculationInput {
  utilityType: UtilityType;
  billingMonth: string; // YYYY-MM
  mainBillAmount: number;
  mainTotalUsage: number;
  landlordDeductionAmount?: number;
  waterMinimumCharge?: number;
  rateMode: RateMode;
  manualRate?: number | null;
  ratePrecision?: RatePrecision;
  rootRemainderRule: RemainderSplitRule;
  nodes: BillingNodeInput[];
}

export interface UnitBillLine {
  unitId: string;
  unitName: string;
  tenantName: string | null;
  zoneId: string | null;
  zoneName: string | null;
  occupancyStatus: OccupancyStatus;
  meterMode: UnitMeterMode;
  previousReading: number | null;
  currentReading: number | null;
  baseUsage: number;
  remainderUsage: number;
  totalUsage: number;
  effectiveRate: number;
  minimumCreditAmount?: number;
  minimumShareAmount?: number;
  amountExact: number;
  amountRounded: number;
  isBillableToTenant: boolean;
  /** True when the unit was intentionally left out of this month's bill. */
  excludedFromBill?: boolean;
  photoUri: string | null;
  notes: string[];
}

export interface ZoneSummary {
  zoneId: string;
  zoneName: string;
  meterMode: ZoneMeterMode;
  previousReading: number | null;
  currentReading: number | null;
  zoneTotalUsage: number;
  explicitChildUsage: number;
  remainderUsage: number;
  remainderRule: RemainderSplitRule;
  photoUri: string | null;
}

export interface BillingCalculationResult {
  utilityType: UtilityType;
  billingMonth: string;
  unitLabel: 'kWh' | 'm³';
  mainBillAmount: number;
  landlordDeductionAmount: number;
  waterMinimumCharge?: number;
  fixedUnitTotalAmount: number;
  netVariableBillAmount: number;
  mainTotalUsage: number;
  effectiveRate: number;
  unitBills: UnitBillLine[];
  zoneSummaries: ZoneSummary[];
  totalTenantBillAmount: number;
  totalTenantUsage: number;
  vacantOrLandlordUsage: number;
  vacantOrLandlordAmount: number;
  reconciliationVariance: number;
  warnings: string[];
}
