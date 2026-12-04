import { buildNov2026WaterSeed } from './seedData.ts';
import type { SavedBillingCycleRecord, UnitBillSnapshotRecord } from '../types/app.ts';

export type SqlParam = string | number | null;

export interface DatabaseAdapter {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<void>;
  getAll<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  getFirst<T>(sql: string, params?: SqlParam[]): Promise<T | null>;
  withTransaction(fn: () => Promise<void>): Promise<void>;
}

export async function insertSavedCycleAndSnapshotsInTx(
  db: DatabaseAdapter,
  c: SavedBillingCycleRecord,
  snaps: UnitBillSnapshotRecord[]
): Promise<void> {
  await db.run(
    `INSERT INTO billing_cycles (
      id, building_id, building_name, utility_type, billing_month,
      main_bill_amount, main_total_usage, landlord_deduction_amount, water_minimum_charge,
      rate_mode, manual_rate, rate_precision, effective_rate,
      root_remainder_rule, reconciliation_variance, computed_json, saved_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      c.id,
      c.buildingId,
      c.buildingName,
      c.utilityType,
      c.billingMonth,
      c.mainBillAmount,
      c.mainTotalUsage,
      c.landlordDeductionAmount,
      c.waterMinimumCharge ?? 0,
      c.rateMode,
      c.manualRate,
      c.ratePrecision,
      c.effectiveRate,
      c.rootRemainderRule,
      c.reconciliationVariance,
      JSON.stringify(c.result),
      c.savedAt,
    ]
  );
  for (const snap of snaps) {
    await db.run(
      `INSERT INTO unit_bill_snapshots (
        id, cycle_id, building_id, utility_type, billing_month,
        unit_id, unit_name, tenant_name, zone_name, occupancy_status,
        meter_mode, previous_reading, current_reading, base_usage,
        remainder_usage, total_usage, effective_rate, amount_due,
        is_billable, photo_uri, payment_status, paid_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        snap.id,
        snap.cycleId,
        snap.buildingId,
        snap.utilityType,
        snap.billingMonth,
        snap.unitId,
        snap.unitName,
        snap.tenantName,
        snap.zoneName,
        snap.occupancyStatus,
        snap.meterMode,
        snap.previousReading,
        snap.currentReading,
        snap.baseUsage,
        snap.remainderUsage,
        snap.totalUsage,
        snap.effectiveRate,
        snap.amountDue,
        snap.isBillable ? 1 : 0,
        snap.photoUri,
        snap.paymentStatus,
        snap.paidAt,
      ]
    );
  }
}

export const LATEST_SCHEMA_VERSION = 4;

const MIGRATION_V1_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS buildings (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS units (
  id TEXT PRIMARY KEY,
  building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  tenant_name TEXT,
  occupancy_status TEXT NOT NULL DEFAULT 'occupied',
  monthly_rent REAL NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS utility_zones (
  id TEXT PRIMARY KEY,
  building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  utility_type TEXT NOT NULL,
  name TEXT NOT NULL,
  meter_mode TEXT NOT NULL,
  remainder_rule TEXT NOT NULL,
  last_reading REAL,
  last_photo_uri TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS unit_utility_configs (
  unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  utility_type TEXT NOT NULL,
  zone_id TEXT REFERENCES utility_zones(id) ON DELETE SET NULL,
  meter_mode TEXT NOT NULL,
  shares_remainder INTEGER NOT NULL DEFAULT 1,
  fixed_amount REAL NOT NULL DEFAULT 0,
  last_reading REAL,
  last_photo_uri TEXT,
  PRIMARY KEY (unit_id, utility_type)
);

CREATE TABLE IF NOT EXISTS building_utility_settings (
  building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  utility_type TEXT NOT NULL,
  rate_mode TEXT NOT NULL,
  rate_precision TEXT NOT NULL,
  default_landlord_deduction REAL NOT NULL DEFAULT 0,
  root_remainder_rule TEXT NOT NULL,
  PRIMARY KEY (building_id, utility_type)
);

CREATE TABLE IF NOT EXISTS billing_cycles (
  id TEXT PRIMARY KEY,
  building_id TEXT NOT NULL REFERENCES buildings(id) ON DELETE CASCADE,
  building_name TEXT NOT NULL,
  utility_type TEXT NOT NULL,
  billing_month TEXT NOT NULL,
  main_bill_amount REAL NOT NULL,
  main_total_usage REAL NOT NULL,
  landlord_deduction_amount REAL NOT NULL DEFAULT 0,
  rate_mode TEXT NOT NULL,
  manual_rate REAL,
  rate_precision TEXT NOT NULL,
  effective_rate REAL NOT NULL,
  root_remainder_rule TEXT NOT NULL,
  reconciliation_variance REAL NOT NULL,
  computed_json TEXT NOT NULL,
  saved_at TEXT NOT NULL,
  UNIQUE (building_id, utility_type, billing_month)
);

CREATE TABLE IF NOT EXISTS unit_bill_snapshots (
  id TEXT PRIMARY KEY,
  cycle_id TEXT NOT NULL REFERENCES billing_cycles(id) ON DELETE CASCADE,
  building_id TEXT NOT NULL,
  utility_type TEXT NOT NULL,
  billing_month TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  unit_name TEXT NOT NULL,
  tenant_name TEXT,
  zone_name TEXT,
  occupancy_status TEXT NOT NULL,
  meter_mode TEXT NOT NULL,
  previous_reading REAL,
  current_reading REAL,
  base_usage REAL NOT NULL,
  remainder_usage REAL NOT NULL,
  total_usage REAL NOT NULL,
  effective_rate REAL NOT NULL,
  amount_due REAL NOT NULL,
  is_billable INTEGER NOT NULL,
  photo_uri TEXT,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  paid_at TEXT
);
`;

export async function runMigrations(db: DatabaseAdapter): Promise<void> {
  await db.exec('PRAGMA foreign_keys = ON;');
  const row = await db.getFirst<{ user_version: number }>('PRAGMA user_version;');
  const currentVersion = row?.user_version ?? 0;

  if (currentVersion < 1) {
    await db.withTransaction(async () => {
      await db.exec(MIGRATION_V1_SQL);
      await db.exec('PRAGMA user_version = 1;');
    });
  }

  if (currentVersion < 2) {
    await db.withTransaction(async () => {
      // Purge orphaned child rows left behind when prior transactions ran without foreign_keys = ON
      await db.exec(`
        DELETE FROM unit_bill_snapshots
        WHERE cycle_id NOT IN (SELECT id FROM billing_cycles);
        DELETE FROM billing_cycles
        WHERE building_id NOT IN (SELECT id FROM buildings);
        DELETE FROM unit_utility_configs
        WHERE unit_id NOT IN (SELECT id FROM units);
        UPDATE unit_utility_configs
        SET zone_id = NULL
        WHERE zone_id IS NOT NULL AND zone_id NOT IN (SELECT id FROM utility_zones);
        DELETE FROM utility_zones
        WHERE building_id NOT IN (SELECT id FROM buildings);
        DELETE FROM units
        WHERE building_id NOT IN (SELECT id FROM buildings);
        DELETE FROM building_utility_settings
        WHERE building_id NOT IN (SELECT id FROM buildings);
      `);
      await db.exec('PRAGMA user_version = 2;');
    });
  }

  if (currentVersion < 3) {
    await db.withTransaction(async () => {
      // Relabel the seeded demo cycle from Nov 2024 to Nov 2026 on existing databases
      const demoCycle = await db.getFirst<{
        id: string;
        building_id: string;
        utility_type: string;
        computed_json: string;
      }>(
        "SELECT id, building_id, utility_type, computed_json FROM billing_cycles WHERE id = 'cycle-demo-2024-11-electric' AND billing_month = '2024-11'"
      );

      if (demoCycle) {
        const collision = await db.getFirst<{ id: string }>(
          "SELECT id FROM billing_cycles WHERE building_id = ? AND utility_type = ? AND billing_month = '2026-11'",
          [demoCycle.building_id, demoCycle.utility_type]
        );
        if (!collision) {
          let nextJson = demoCycle.computed_json;
          try {
            const parsed = JSON.parse(demoCycle.computed_json) as { billingMonth?: string };
            if (parsed && typeof parsed === 'object') {
              parsed.billingMonth = '2026-11';
              nextJson = JSON.stringify(parsed);
            }
          } catch {
            // Preserve existing JSON if unreadable
          }
          await db.run(
            "UPDATE billing_cycles SET billing_month = '2026-11', saved_at = '2026-11-30T10:00:00.000Z', computed_json = ? WHERE id = ?",
            [nextJson, demoCycle.id]
          );
          await db.run(
            "UPDATE unit_bill_snapshots SET billing_month = '2026-11', paid_at = CASE WHEN paid_at = '2024-12-01T09:00:00.000Z' THEN '2026-12-01T09:00:00.000Z' ELSE paid_at END WHERE cycle_id = ?",
            [demoCycle.id]
          );
        }
      }
      await db.exec('PRAGMA user_version = 3;');
    });
  }

  if (currentVersion < 4) {
    await db.withTransaction(async () => {
      const settingsCols = await db.getAll<{ name: string }>(
        'PRAGMA table_info(building_utility_settings);'
      );
      if (!settingsCols.some((col) => col.name === 'default_water_minimum')) {
        await db.exec(
          'ALTER TABLE building_utility_settings ADD COLUMN default_water_minimum REAL NOT NULL DEFAULT 0;'
        );
      }

      const cycleCols = await db.getAll<{ name: string }>(
        'PRAGMA table_info(billing_cycles);'
      );
      if (!cycleCols.some((col) => col.name === 'water_minimum_charge')) {
        await db.exec(
          'ALTER TABLE billing_cycles ADD COLUMN water_minimum_charge REAL NOT NULL DEFAULT 0;'
        );
      }

      // Upgrade Main Residence Water defaults & seed Nov 2026 Water (137 -> 149) on existing DBs
      const mainBldg = await db.getFirst<{ id: string }>(
        "SELECT id FROM buildings WHERE id = 'bldg-main-residence'"
      );
      if (mainBldg) {
        await db.run(
          `UPDATE building_utility_settings
           SET rate_mode = 'derived_from_gross_bill',
               rate_precision = 'truncate_4',
               default_landlord_deduction = 100,
               default_water_minimum = 175
           WHERE building_id = 'bldg-main-residence' AND utility_type = 'water'`
        );

        await db.run(
          `UPDATE unit_utility_configs
           SET last_reading = 149
           WHERE unit_id = 'unit-main-sirdan' AND utility_type = 'water' AND last_reading IS NULL`
        );

        const existingNovWater = await db.getFirst<{ id: string }>(
          "SELECT id FROM billing_cycles WHERE building_id = 'bldg-main-residence' AND utility_type = 'water' AND billing_month = '2026-11'"
        );
        if (!existingNovWater) {
          const { cycle: c, snapshots: snaps } = buildNov2026WaterSeed();
          await insertSavedCycleAndSnapshotsInTx(db, c, snaps);
        }
      }

      await db.exec('PRAGMA user_version = 4;');
    });
  }
}
