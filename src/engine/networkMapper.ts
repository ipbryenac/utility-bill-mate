import type {
  BillingCalculationInput,
  BillingNodeInput,
  UnitNodeInput,
  ZoneNodeInput,
} from '../engine/types.ts';
import type {
  BillingCycleDraft,
  BuildingWorkspace,
  MeterDraftEntry,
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
    rateMode: settings.rateMode,
    manualRate: '',
    ratePrecision: settings.ratePrecision,
    rootRemainderRule: settings.rootRemainderRule,
    zoneDrafts,
    unitDrafts,
  };
}

function buildUnitNode(
  unit: BuildingWorkspace['units'][number],
  cfg: UnitUtilityConfigRecord | undefined,
  draft: MeterDraftEntry | undefined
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
  for (const unit of workspace.units) {
    const cfg = configs[unit.id];
    const unitNode = buildUnitNode(unit, cfg, draft.unitDrafts[unit.id]);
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
    rateMode: draft.rateMode,
    manualRate: parseOptionalNumber(draft.manualRate),
    ratePrecision: draft.ratePrecision,
    rootRemainderRule: draft.rootRemainderRule,
    nodes,
  };
}
