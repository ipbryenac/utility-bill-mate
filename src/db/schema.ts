export type SqlParam = string | number | null;

export interface DatabaseAdapter {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<void>;
  getAll<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  getFirst<T>(sql: string, params?: SqlParam[]): Promise<T | null>;
  withTransaction(fn: () => Promise<void>): Promise<void>;
}

export const LATEST_SCHEMA_VERSION = 1;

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
}
