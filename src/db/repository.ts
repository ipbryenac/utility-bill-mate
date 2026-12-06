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
import type {
  BillingCycleDraft,
  BuildingRecord,
  BuildingUtilitySettingsRecord,
  BuildingWorkspace,
  PaymentStatus,
  SavedBillingCycleRecord,
  UnitBillSnapshotRecord,
  UnitRecord,
  UnitUtilityConfigRecord,
  UtilityZoneRecord,
} from '../types/app.ts';
import { parseOptionalNumber } from '../engine/networkMapper.ts';
import { parseAndValidateBackup, serializeBackup, type UtilityBillMateBackup } from './backupFormat.ts';
import { insertSavedCycleAndSnapshotsInTx, runMigrations, type DatabaseAdapter } from './schema.ts';
import { buildDefaultSeedPayload, type SeedPayload } from './seedData.ts';

interface BuildingRow {
  id: string;
  name: string;
  address: string;
  sort_order: number;
  created_at: string;
}

interface UnitRow {
  id: string;
  building_id: string;
  name: string;
  tenant_name: string | null;
  occupancy_status: OccupancyStatus;
  monthly_rent: number;
  sort_order: number;
}

interface ZoneRow {
  id: string;
  building_id: string;
  utility_type: UtilityType;
  name: string;
  meter_mode: ZoneMeterMode;
  remainder_rule: RemainderSplitRule;
  last_reading: number | null;
  last_photo_uri: string | null;
  sort_order: number;
}

interface UnitConfigRow {
  unit_id: string;
  utility_type: UtilityType;
  zone_id: string | null;
  meter_mode: UnitMeterMode;
  shares_remainder: number;
  fixed_amount: number;
  last_reading: number | null;
  last_photo_uri: string | null;
}

interface SettingsRow {
  building_id: string;
  utility_type: UtilityType;
  rate_mode: RateMode;
  rate_precision: RatePrecision;
  default_landlord_deduction: number;
  default_water_minimum: number | null;
  root_remainder_rule: RemainderSplitRule;
}

interface CycleRow {
  id: string;
  building_id: string;
  building_name: string;
  utility_type: UtilityType;
  billing_month: string;
  main_bill_amount: number;
  main_total_usage: number;
  landlord_deduction_amount: number;
  water_minimum_charge: number | null;
  rate_mode: RateMode;
  manual_rate: number | null;
  rate_precision: RatePrecision;
  effective_rate: number;
  root_remainder_rule: RemainderSplitRule;
  reconciliation_variance: number;
  computed_json: string;
  saved_at: string;
}

interface SnapshotRow {
  id: string;
  cycle_id: string;
  building_id: string;
  utility_type: UtilityType;
  billing_month: string;
  unit_id: string;
  unit_name: string;
  tenant_name: string | null;
  zone_name: string | null;
  occupancy_status: OccupancyStatus;
  meter_mode: UnitMeterMode;
  previous_reading: number | null;
  current_reading: number | null;
  base_usage: number;
  remainder_usage: number;
  total_usage: number;
  effective_rate: number;
  amount_due: number;
  is_billable: number;
  photo_uri: string | null;
  payment_status: PaymentStatus;
  paid_at: string | null;
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function mapBuilding(row: BuildingRow): BuildingRecord {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
  };
}

function mapUnit(row: UnitRow): UnitRecord {
  return {
    id: row.id,
    buildingId: row.building_id,
    name: row.name,
    tenantName: row.tenant_name,
    occupancyStatus: row.occupancy_status,
    monthlyRent: row.monthly_rent,
    sortOrder: row.sort_order,
  };
}

function mapZone(row: ZoneRow): UtilityZoneRecord {
  return {
    id: row.id,
    buildingId: row.building_id,
    utilityType: row.utility_type,
    name: row.name,
    meterMode: row.meter_mode,
    remainderRule: row.remainder_rule,
    lastReading: row.last_reading,
    lastPhotoUri: row.last_photo_uri,
    sortOrder: row.sort_order,
  };
}

function mapUnitConfig(row: UnitConfigRow): UnitUtilityConfigRecord {
  return {
    unitId: row.unit_id,
    utilityType: row.utility_type,
    zoneId: row.zone_id,
    meterMode: row.meter_mode,
    sharesRemainder: row.shares_remainder === 1,
    fixedAmount: row.fixed_amount,
    lastReading: row.last_reading,
    lastPhotoUri: row.last_photo_uri,
  };
}

function mapSettings(row: SettingsRow): BuildingUtilitySettingsRecord {
  return {
    buildingId: row.building_id,
    utilityType: row.utility_type,
    rateMode: row.rate_mode,
    ratePrecision: row.rate_precision,
    defaultLandlordDeduction: row.default_landlord_deduction,
    defaultWaterMinimum: row.default_water_minimum ?? 0,
    rootRemainderRule: row.root_remainder_rule,
  };
}

function mapCycle(row: CycleRow): SavedBillingCycleRecord {
  return {
    id: row.id,
    buildingId: row.building_id,
    buildingName: row.building_name,
    utilityType: row.utility_type,
    billingMonth: row.billing_month,
    mainBillAmount: row.main_bill_amount,
    mainTotalUsage: row.main_total_usage,
    landlordDeductionAmount: row.landlord_deduction_amount,
    waterMinimumCharge: row.water_minimum_charge ?? 0,
    rateMode: row.rate_mode,
    manualRate: row.manual_rate,
    ratePrecision: row.rate_precision,
    effectiveRate: row.effective_rate,
    rootRemainderRule: row.root_remainder_rule,
    reconciliationVariance: row.reconciliation_variance,
    result: JSON.parse(row.computed_json) as BillingCalculationResult,
    savedAt: row.saved_at,
  };
}

function mapSnapshot(row: SnapshotRow): UnitBillSnapshotRecord {
  return {
    id: row.id,
    cycleId: row.cycle_id,
    buildingId: row.building_id,
    utilityType: row.utility_type,
    billingMonth: row.billing_month,
    unitId: row.unit_id,
    unitName: row.unit_name,
    tenantName: row.tenant_name,
    zoneName: row.zone_name,
    occupancyStatus: row.occupancy_status,
    meterMode: row.meter_mode,
    previousReading: row.previous_reading,
    currentReading: row.current_reading,
    baseUsage: row.base_usage,
    remainderUsage: row.remainder_usage,
    totalUsage: row.total_usage,
    effectiveRate: row.effective_rate,
    amountDue: row.amount_due,
    isBillable: row.is_billable === 1,
    photoUri: row.photo_uri,
    paymentStatus: row.payment_status,
    paidAt: row.paid_at,
  };
}

async function insertSeedDataInTx(db: DatabaseAdapter, payload: SeedPayload): Promise<void> {
  for (const b of payload.buildings) {
    await db.run(
      'INSERT INTO buildings (id, name, address, sort_order, created_at) VALUES (?, ?, ?, ?, ?)',
      [b.id, b.name, b.address, b.sortOrder, b.createdAt]
    );
  }
  for (const u of payload.units) {
    await db.run(
      'INSERT INTO units (id, building_id, name, tenant_name, occupancy_status, monthly_rent, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [u.id, u.buildingId, u.name, u.tenantName, u.occupancyStatus, u.monthlyRent, u.sortOrder]
    );
  }
  for (const z of payload.zones) {
    await db.run(
      'INSERT INTO utility_zones (id, building_id, utility_type, name, meter_mode, remainder_rule, last_reading, last_photo_uri, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        z.id,
        z.buildingId,
        z.utilityType,
        z.name,
        z.meterMode,
        z.remainderRule,
        z.lastReading,
        z.lastPhotoUri,
        z.sortOrder,
      ]
    );
  }
  for (const cfg of payload.unitConfigs) {
    await db.run(
      'INSERT INTO unit_utility_configs (unit_id, utility_type, zone_id, meter_mode, shares_remainder, fixed_amount, last_reading, last_photo_uri) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        cfg.unitId,
        cfg.utilityType,
        cfg.zoneId,
        cfg.meterMode,
        cfg.sharesRemainder ? 1 : 0,
        cfg.fixedAmount,
        cfg.lastReading,
        cfg.lastPhotoUri,
      ]
    );
  }
  for (const s of payload.settings) {
    await db.run(
      'INSERT INTO building_utility_settings (building_id, utility_type, rate_mode, rate_precision, default_landlord_deduction, default_water_minimum, root_remainder_rule) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        s.buildingId,
        s.utilityType,
        s.rateMode,
        s.ratePrecision,
        s.defaultLandlordDeduction,
        s.defaultWaterMinimum ?? 0,
        s.rootRemainderRule,
      ]
    );
  }
  const snapshotsByCycle = new Map<string, UnitBillSnapshotRecord[]>();
  for (const snap of payload.snapshots) {
    const list = snapshotsByCycle.get(snap.cycleId) ?? [];
    list.push(snap);
    snapshotsByCycle.set(snap.cycleId, list);
  }
  for (const c of payload.savedCycles) {
    await insertSavedCycleAndSnapshotsInTx(db, c, snapshotsByCycle.get(c.id) ?? []);
  }
}

async function deleteCycleAndSnapshotsInTx(db: DatabaseAdapter, cycleId: string): Promise<void> {
  await db.run('DELETE FROM unit_bill_snapshots WHERE cycle_id = ?', [cycleId]);
  await db.run('DELETE FROM billing_cycles WHERE id = ?', [cycleId]);
}

export class BillingRepository {
  private readonly db: DatabaseAdapter;

  constructor(db: DatabaseAdapter) {
    this.db = db;
  }

  async init(seedIfEmpty = true): Promise<void> {
    await runMigrations(this.db);
    if (!seedIfEmpty) return;

    const countRow = await this.db.getFirst<{ count: number }>(
      'SELECT COUNT(*) AS count FROM buildings'
    );
    if ((countRow?.count ?? 0) === 0) {
      const seed = buildDefaultSeedPayload();
      await this.db.withTransaction(async () => {
        await insertSeedDataInTx(this.db, seed);
      });
    }
  }

  async resetDemoData(): Promise<void> {
    const seed = buildDefaultSeedPayload();
    await this.db.withTransaction(async () => {
      await this.clearAllTables();
      await insertSeedDataInTx(this.db, seed);
    });
  }

  private async clearAllTables(): Promise<void> {
    await this.db.run('DELETE FROM unit_bill_snapshots');
    await this.db.run('DELETE FROM billing_cycles');
    await this.db.run('DELETE FROM building_utility_settings');
    await this.db.run('DELETE FROM unit_utility_configs');
    await this.db.run('DELETE FROM utility_zones');
    await this.db.run('DELETE FROM units');
    await this.db.run('DELETE FROM buildings');
  }

  async listWorkspaces(): Promise<BuildingWorkspace[]> {
    const buildings = (
      await this.db.getAll<BuildingRow>('SELECT * FROM buildings ORDER BY sort_order ASC, created_at ASC')
    ).map(mapBuilding);

    const units = (
      await this.db.getAll<UnitRow>('SELECT * FROM units ORDER BY sort_order ASC, name ASC')
    ).map(mapUnit);

    const zones = (
      await this.db.getAll<ZoneRow>('SELECT * FROM utility_zones ORDER BY sort_order ASC, name ASC')
    ).map(mapZone);

    const configs = (
      await this.db.getAll<UnitConfigRow>('SELECT * FROM unit_utility_configs')
    ).map(mapUnitConfig);

    const settings = (
      await this.db.getAll<SettingsRow>('SELECT * FROM building_utility_settings')
    ).map(mapSettings);

    return buildings.map((building) => {
      const bUnits = units.filter((u) => u.buildingId === building.id);
      const bUnitIds = new Set(bUnits.map((u) => u.id));
      const bZones = zones.filter((z) => z.buildingId === building.id);
      const bSettings = settings.filter((s) => s.buildingId === building.id);

      const elecConfigMap: Record<string, UnitUtilityConfigRecord> = {};
      const waterConfigMap: Record<string, UnitUtilityConfigRecord> = {};
      for (const cfg of configs) {
        if (!bUnitIds.has(cfg.unitId)) continue;
        if (cfg.utilityType === 'electric') elecConfigMap[cfg.unitId] = cfg;
        else waterConfigMap[cfg.unitId] = cfg;
      }

      const defaultSettings = (utilityType: UtilityType): BuildingUtilitySettingsRecord =>
        bSettings.find((s) => s.utilityType === utilityType) ?? {
          buildingId: building.id,
          utilityType,
          rateMode: 'derived_from_net_bill',
          ratePrecision: utilityType === 'electric' ? 'truncate_4' : 'exact',
          defaultLandlordDeduction: 0,
          defaultWaterMinimum: 0,
          rootRemainderRule: 'landlord_absorbs',
        };

      return {
        building,
        units: bUnits,
        zones: {
          electric: bZones.filter((z) => z.utilityType === 'electric'),
          water: bZones.filter((z) => z.utilityType === 'water'),
        },
        unitConfigs: {
          electric: elecConfigMap,
          water: waterConfigMap,
        },
        settings: {
          electric: defaultSettings('electric'),
          water: defaultSettings('water'),
        },
      };
    });
  }

  async createBuilding(name: string, address = ''): Promise<string> {
    const id = makeId('bldg');
    const now = new Date().toISOString();
    const row = await this.db.getFirst<{ max_sort: number | null }>(
      'SELECT MAX(sort_order) AS max_sort FROM buildings'
    );
    const sortOrder = (row?.max_sort ?? -1) + 1;

    await this.db.withTransaction(async () => {
      await this.db.run(
        'INSERT INTO buildings (id, name, address, sort_order, created_at) VALUES (?, ?, ?, ?, ?)',
        [id, name.trim(), address.trim(), sortOrder, now]
      );
      for (const utilityType of ['electric', 'water'] as const) {
        await this.db.run(
          'INSERT INTO building_utility_settings (building_id, utility_type, rate_mode, rate_precision, default_landlord_deduction, default_water_minimum, root_remainder_rule) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [
            id,
            utilityType,
            'derived_from_net_bill',
            utilityType === 'electric' ? 'truncate_4' : 'exact',
            0,
            0,
            'landlord_absorbs',
          ]
        );
      }
    });

    return id;
  }

  async deleteBuilding(buildingId: string): Promise<void> {
    await this.db.withTransaction(async () => {
      await this.db.run('DELETE FROM unit_bill_snapshots WHERE building_id = ?', [buildingId]);
      await this.db.run('DELETE FROM billing_cycles WHERE building_id = ?', [buildingId]);
      await this.db.run('DELETE FROM building_utility_settings WHERE building_id = ?', [buildingId]);
      await this.db.run(
        'DELETE FROM unit_utility_configs WHERE unit_id IN (SELECT id FROM units WHERE building_id = ?)',
        [buildingId]
      );
      await this.db.run('DELETE FROM units WHERE building_id = ?', [buildingId]);
      await this.db.run('DELETE FROM utility_zones WHERE building_id = ?', [buildingId]);
      await this.db.run('DELETE FROM buildings WHERE id = ?', [buildingId]);
    });
  }

  async updateBuildingSettings(settings: BuildingUtilitySettingsRecord): Promise<void> {
    await this.db.run(
      `INSERT INTO building_utility_settings (
        building_id, utility_type, rate_mode, rate_precision, default_landlord_deduction, default_water_minimum, root_remainder_rule
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(building_id, utility_type) DO UPDATE SET
        rate_mode = excluded.rate_mode,
        rate_precision = excluded.rate_precision,
        default_landlord_deduction = excluded.default_landlord_deduction,
        default_water_minimum = excluded.default_water_minimum,
        root_remainder_rule = excluded.root_remainder_rule`,
      [
        settings.buildingId,
        settings.utilityType,
        settings.rateMode,
        settings.ratePrecision,
        settings.defaultLandlordDeduction,
        settings.defaultWaterMinimum,
        settings.rootRemainderRule,
      ]
    );
  }

  async addUnit(params: {
    buildingId: string;
    name: string;
    tenantName?: string | null;
    occupancyStatus?: OccupancyStatus;
    monthlyRent?: number;
    electricMode?: UnitMeterMode;
    waterMode?: UnitMeterMode;
  }): Promise<string> {
    const unitId = makeId('unit');
    const row = await this.db.getFirst<{ max_sort: number | null }>(
      'SELECT MAX(sort_order) AS max_sort FROM units WHERE building_id = ?',
      [params.buildingId]
    );
    const sortOrder = (row?.max_sort ?? -1) + 1;

    await this.db.withTransaction(async () => {
      await this.db.run(
        'INSERT INTO units (id, building_id, name, tenant_name, occupancy_status, monthly_rent, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [
          unitId,
          params.buildingId,
          params.name.trim(),
          params.tenantName?.trim() || null,
          params.occupancyStatus ?? 'occupied',
          params.monthlyRent ?? 0,
          sortOrder,
        ]
      );
      await this.db.run(
        'INSERT INTO unit_utility_configs (unit_id, utility_type, zone_id, meter_mode, shares_remainder, fixed_amount, last_reading, last_photo_uri) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [unitId, 'electric', null, params.electricMode ?? 'submetered', 1, 0, null, null]
      );
      await this.db.run(
        'INSERT INTO unit_utility_configs (unit_id, utility_type, zone_id, meter_mode, shares_remainder, fixed_amount, last_reading, last_photo_uri) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [unitId, 'water', null, params.waterMode ?? 'submetered', 1, 0, null, null]
      );
    });
    return unitId;
  }

  async updateUnit(unit: UnitRecord): Promise<void> {
    await this.db.run(
      'UPDATE units SET name = ?, tenant_name = ?, occupancy_status = ?, monthly_rent = ? WHERE id = ?',
      [
        unit.name.trim(),
        unit.tenantName?.trim() || null,
        unit.occupancyStatus,
        unit.monthlyRent,
        unit.id,
      ]
    );
  }

  async deleteUnit(unitId: string): Promise<void> {
    await this.db.withTransaction(async () => {
      await this.db.run('DELETE FROM unit_utility_configs WHERE unit_id = ?', [unitId]);
      await this.db.run('DELETE FROM units WHERE id = ?', [unitId]);
    });
  }

  async updateUnitUtilityConfig(config: UnitUtilityConfigRecord): Promise<void> {
    await this.db.run(
      `INSERT INTO unit_utility_configs (
        unit_id, utility_type, zone_id, meter_mode, shares_remainder, fixed_amount, last_reading, last_photo_uri
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(unit_id, utility_type) DO UPDATE SET
        zone_id = excluded.zone_id,
        meter_mode = excluded.meter_mode,
        shares_remainder = excluded.shares_remainder,
        fixed_amount = excluded.fixed_amount,
        last_reading = excluded.last_reading,
        last_photo_uri = excluded.last_photo_uri`,
      [
        config.unitId,
        config.utilityType,
        config.zoneId,
        config.meterMode,
        config.sharesRemainder ? 1 : 0,
        config.fixedAmount,
        config.lastReading,
        config.lastPhotoUri,
      ]
    );
  }

  async addZone(params: {
    buildingId: string;
    utilityType: UtilityType;
    name: string;
    meterMode: ZoneMeterMode;
    remainderRule: RemainderSplitRule;
  }): Promise<string> {
    const id = makeId('zone');
    const row = await this.db.getFirst<{ max_sort: number | null }>(
      'SELECT MAX(sort_order) AS max_sort FROM utility_zones WHERE building_id = ? AND utility_type = ?',
      [params.buildingId, params.utilityType]
    );
    const sortOrder = (row?.max_sort ?? -1) + 1;
    await this.db.run(
      'INSERT INTO utility_zones (id, building_id, utility_type, name, meter_mode, remainder_rule, last_reading, last_photo_uri, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        id,
        params.buildingId,
        params.utilityType,
        params.name.trim(),
        params.meterMode,
        params.remainderRule,
        null,
        null,
        sortOrder,
      ]
    );
    return id;
  }

  async updateZone(zone: UtilityZoneRecord): Promise<void> {
    await this.db.run(
      'UPDATE utility_zones SET name = ?, meter_mode = ?, remainder_rule = ?, last_reading = ? WHERE id = ?',
      [zone.name.trim(), zone.meterMode, zone.remainderRule, zone.lastReading, zone.id]
    );
  }

  async deleteZone(zoneId: string): Promise<void> {
    await this.db.withTransaction(async () => {
      await this.db.run('UPDATE unit_utility_configs SET zone_id = NULL WHERE zone_id = ?', [zoneId]);
      await this.db.run('DELETE FROM utility_zones WHERE id = ?', [zoneId]);
    });
  }

  async saveBillingCycle(params: {
    buildingName: string;
    draft: BillingCycleDraft;
    result: BillingCalculationResult;
  }): Promise<string> {
    const { buildingName, draft, result } = params;
    const cycleId = makeId('cycle');
    const now = new Date().toISOString();

    await this.db.withTransaction(async () => {
      // Remove any prior cycle/snapshots for the same building + utility + month so updates replace cleanly
      const existing = await this.db.getFirst<{ id: string }>(
        'SELECT id FROM billing_cycles WHERE building_id = ? AND utility_type = ? AND billing_month = ?',
        [draft.buildingId, draft.utilityType, draft.billingMonth]
      );
      if (existing) {
        await deleteCycleAndSnapshotsInTx(this.db, existing.id);
      }
      await this.db.run(
        'DELETE FROM unit_bill_snapshots WHERE building_id = ? AND utility_type = ? AND billing_month = ?',
        [draft.buildingId, draft.utilityType, draft.billingMonth]
      );

      await this.db.run(
        `INSERT INTO billing_cycles (
          id, building_id, building_name, utility_type, billing_month,
          main_bill_amount, main_total_usage, landlord_deduction_amount, water_minimum_charge,
          rate_mode, manual_rate, rate_precision, effective_rate,
          root_remainder_rule, reconciliation_variance, computed_json, saved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          cycleId,
          draft.buildingId,
          buildingName,
          draft.utilityType,
          draft.billingMonth,
          result.mainBillAmount,
          result.mainTotalUsage,
          result.landlordDeductionAmount,
          result.waterMinimumCharge ?? 0,
          draft.rateMode,
          parseOptionalNumber(draft.manualRate),
          draft.ratePrecision,
          result.effectiveRate,
          draft.rootRemainderRule,
          result.reconciliationVariance,
          JSON.stringify(result),
          now,
        ]
      );

      for (const line of result.unitBills) {
        await this.db.run(
          `INSERT INTO unit_bill_snapshots (
            id, cycle_id, building_id, utility_type, billing_month,
            unit_id, unit_name, tenant_name, zone_name, occupancy_status,
            meter_mode, previous_reading, current_reading, base_usage,
            remainder_usage, total_usage, effective_rate, amount_due,
            is_billable, photo_uri, payment_status, paid_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            makeId('snap'),
            cycleId,
            draft.buildingId,
            draft.utilityType,
            draft.billingMonth,
            line.unitId,
            line.unitName,
            line.tenantName,
            line.zoneName,
            line.occupancyStatus,
            line.meterMode,
            line.previousReading,
            line.currentReading,
            line.baseUsage,
            line.remainderUsage,
            line.totalUsage,
            line.effectiveRate,
            line.amountRounded,
            line.isBillableToTenant ? 1 : 0,
            line.photoUri,
            line.isBillableToTenant ? 'unpaid' : 'paid',
            line.isBillableToTenant ? null : now,
          ]
        );

        // Advance stored last reading for submetered units so next month auto-fills previousReading
        if (line.meterMode === 'submetered' && line.currentReading !== null) {
          await this.db.run(
            'UPDATE unit_utility_configs SET last_reading = ?, last_photo_uri = COALESCE(?, last_photo_uri) WHERE unit_id = ? AND utility_type = ?',
            [line.currentReading, line.photoUri, line.unitId, draft.utilityType]
          );
        }
      }

      for (const zoneSum of result.zoneSummaries) {
        if (zoneSum.meterMode === 'submetered' && zoneSum.currentReading !== null) {
          await this.db.run(
            'UPDATE utility_zones SET last_reading = ?, last_photo_uri = COALESCE(?, last_photo_uri) WHERE id = ?',
            [zoneSum.currentReading, zoneSum.photoUri, zoneSum.zoneId]
          );
        }
      }
    });

    return cycleId;
  }

  async listBillingCycles(buildingId?: string): Promise<SavedBillingCycleRecord[]> {
    const rows = buildingId
      ? await this.db.getAll<CycleRow>(
          'SELECT * FROM billing_cycles WHERE building_id = ? ORDER BY billing_month DESC, saved_at DESC',
          [buildingId]
        )
      : await this.db.getAll<CycleRow>(
          'SELECT * FROM billing_cycles ORDER BY billing_month DESC, saved_at DESC'
        );
    return rows.map(mapCycle);
  }

  async listSnapshotsForCycle(cycleId: string): Promise<UnitBillSnapshotRecord[]> {
    const rows = await this.db.getAll<SnapshotRow>(
      'SELECT * FROM unit_bill_snapshots WHERE cycle_id = ? ORDER BY id ASC',
      [cycleId]
    );
    return rows.map(mapSnapshot);
  }

  async listAllSnapshots(): Promise<UnitBillSnapshotRecord[]> {
    const rows = await this.db.getAll<SnapshotRow>(
      `SELECT * FROM unit_bill_snapshots
       WHERE cycle_id IN (SELECT id FROM billing_cycles)
       ORDER BY billing_month DESC, unit_name ASC`
    );
    return rows.map(mapSnapshot);
  }

  async toggleSnapshotPayment(snapshotId: string, nextStatus: PaymentStatus): Promise<void> {
    const paidAt = nextStatus === 'paid' ? new Date().toISOString() : null;
    await this.db.run(
      'UPDATE unit_bill_snapshots SET payment_status = ?, paid_at = ? WHERE id = ?',
      [nextStatus, paidAt, snapshotId]
    );
  }

  async deleteBillingCycle(cycleId: string): Promise<void> {
    await this.db.withTransaction(async () => {
      await deleteCycleAndSnapshotsInTx(this.db, cycleId);
    });
  }

  async exportBackupData(): Promise<UtilityBillMateBackup['data']> {
    const buildings = (
      await this.db.getAll<BuildingRow>('SELECT * FROM buildings ORDER BY sort_order ASC')
    ).map(mapBuilding);
    const units = (
      await this.db.getAll<UnitRow>('SELECT * FROM units ORDER BY sort_order ASC')
    ).map(mapUnit);
    const zones = (
      await this.db.getAll<ZoneRow>('SELECT * FROM utility_zones ORDER BY sort_order ASC')
    ).map(mapZone);
    const unitConfigs = (
      await this.db.getAll<UnitConfigRow>('SELECT * FROM unit_utility_configs')
    ).map(mapUnitConfig);
    const settings = (
      await this.db.getAll<SettingsRow>('SELECT * FROM building_utility_settings')
    ).map(mapSettings);
    const savedCycles = (
      await this.db.getAll<CycleRow>('SELECT * FROM billing_cycles ORDER BY billing_month DESC')
    ).map(mapCycle);
    const snapshots = (
      await this.db.getAll<SnapshotRow>(
        'SELECT * FROM unit_bill_snapshots WHERE cycle_id IN (SELECT id FROM billing_cycles)'
      )
    ).map(mapSnapshot);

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

  async exportBackupJson(): Promise<string> {
    return serializeBackup(await this.exportBackupData());
  }

  async restoreBackupData(backup: UtilityBillMateBackup): Promise<void> {
    const validCycleIds = new Set(backup.data.savedCycles.map((c) => c.id));
    const cleanedData = {
      ...backup.data,
      snapshots: backup.data.snapshots.filter((s) => validCycleIds.has(s.cycleId)),
    };
    await this.db.withTransaction(async () => {
      await this.clearAllTables();
      await insertSeedDataInTx(this.db, cleanedData);
    });
  }

  async restoreBackupJson(rawJson: string): Promise<UtilityBillMateBackup> {
    const backup = parseAndValidateBackup(rawJson);
    await this.restoreBackupData(backup);
    return backup;
  }
}
