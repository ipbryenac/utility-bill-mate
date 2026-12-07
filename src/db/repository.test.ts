/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { calculateBillingCycle } from '../engine/billingEngine.ts';
import { buildCalculationInput, createDraftFromWorkspace } from '../engine/networkMapper.ts';
import { BillingRepository } from './repository.ts';
import type { DatabaseAdapter, SqlParam } from './schema.ts';

function createNodeSqliteAdapter(options?: { disableFkInTx?: boolean }): {
  db: DatabaseSync;
  adapter: DatabaseAdapter;
} {
  const db = new DatabaseSync(':memory:');
  const adapter: DatabaseAdapter = {
    async exec(sql: string): Promise<void> {
      db.exec(sql);
    },
    async run(sql: string, params: SqlParam[] = []): Promise<void> {
      const stmt = db.prepare(sql);
      stmt.run(...(params as SQLInputValue[]));
    },
    async getAll<T>(sql: string, params: SqlParam[] = []): Promise<T[]> {
      const stmt = db.prepare(sql);
      return stmt.all(...(params as SQLInputValue[])) as T[];
    },
    async getFirst<T>(sql: string, params: SqlParam[] = []): Promise<T | null> {
      const stmt = db.prepare(sql);
      const row = stmt.get(...(params as SQLInputValue[])) as T | undefined;
      return row ?? null;
    },
    async withTransaction(fn: () => Promise<void>): Promise<void> {
      if (options?.disableFkInTx) {
        db.exec('PRAGMA foreign_keys = OFF');
      }
      db.exec('BEGIN IMMEDIATE');
      try {
        await fn();
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
  };
  return { db, adapter };
}

describe('BillingRepository (SQLite)', () => {
  it('initializes schema, seeds demo buildings + Nov 2026 cycle, and loads workspaces', async () => {
    const { adapter } = createNodeSqliteAdapter();
    const repo = new BillingRepository(adapter);
    await repo.init(true);

    const workspaces = await repo.listWorkspaces();
    assert.equal(workspaces.length, 2);
    assert.equal(workspaces[0].building.name, 'Main Residence (2-Floor)');
    assert.equal(workspaces[0].units.length, 3);
    assert.equal(workspaces[0].zones.electric.length, 1);
    assert.equal(workspaces[0].zones.water.length, 1);

    const cycles = await repo.listBillingCycles(workspaces[0].building.id);
    assert.equal(cycles.length, 2);
    const elecNov = cycles.find((c) => c.utilityType === 'electric')!;
    const waterNov = cycles.find((c) => c.utilityType === 'water')!;
    assert.equal(elecNov.billingMonth, '2026-11');
    assert.equal(elecNov.effectiveRate, 14.8277);
    assert.equal(waterNov.billingMonth, '2026-11');
    assert.equal(waterNov.effectiveRate, 20.4166);
    assert.equal(workspaces[0].settings.water.defaultLandlordDeduction, 100);
    assert.equal(workspaces[0].settings.water.defaultWaterMinimum, 175);
  });

  it('saves a new month, updates previous readings automatically, toggles payments, and restores backup', async () => {
    const { adapter } = createNodeSqliteAdapter();
    const repo = new BillingRepository(adapter);
    await repo.init(true);

    let workspaces = await repo.listWorkspaces();
    const mainWs = workspaces[0];
    const neighbor = mainWs.units.find((u) => u.id === 'unit-main-neighbor')!;
    await repo.updateUnit({
      ...neighbor,
      occupancyStatus: 'occupied',
      tenantName: 'Marco',
    });

    workspaces = await repo.listWorkspaces();
    const updatedMain = workspaces[0];
    const draft = createDraftFromWorkspace(updatedMain, 'electric', '2026-12');
    assert.equal(draft.zoneDrafts['zone-main-elec-upper'].previousReading, '1699');
    assert.equal(draft.unitDrafts['unit-main-prince'].previousReading, '355');
    assert.equal(draft.unitDrafts['unit-main-neighbor'].previousReading, '488');

    draft.mainBillAmount = '4500';
    draft.mainTotalUsage = '300';
    draft.zoneDrafts['zone-main-elec-upper'].previousReading = '1000';
    draft.zoneDrafts['zone-main-elec-upper'].currentReading = '1120';
    draft.unitDrafts['unit-main-prince'].previousReading = '1700';
    draft.unitDrafts['unit-main-prince'].currentReading = '1739';
    draft.unitDrafts['unit-main-neighbor'].previousReading = '200';
    draft.unitDrafts['unit-main-neighbor'].currentReading = '265';

    const result = calculateBillingCycle(buildCalculationInput(updatedMain, draft));
    const cycleId = await repo.saveBillingCycle({
      buildingName: updatedMain.building.name,
      draft,
      result,
    });

    // Next month auto-loads updated readings
    const afterSave = await repo.listWorkspaces();
    assert.equal(
      afterSave[0].unitConfigs.electric['unit-main-prince'].lastReading,
      1739
    );
    assert.equal(afterSave[0].zones.electric[0].lastReading, 1120);

    // Payment status toggling
    const snapshots = await repo.listSnapshotsForCycle(cycleId);
    assert.equal(snapshots.length, 3);
    assert.equal(snapshots[0].paymentStatus, 'unpaid');
    await repo.toggleSnapshotPayment(snapshots[0].id, 'paid');
    const updatedSnaps = await repo.listSnapshotsForCycle(cycleId);
    assert.equal(updatedSnaps[0].paymentStatus, 'paid');
    assert.ok(updatedSnaps[0].paidAt);

    // Export JSON backup, create a brand-new building, then restore backup and verify old state returns
    const backupJson = await repo.exportBackupJson();
    await repo.createBuilding('Temporary Building');
    assert.equal((await repo.listWorkspaces()).length, 3);

    await repo.restoreBackupJson(backupJson);
    const restoredWorkspaces = await repo.listWorkspaces();
    assert.equal(restoredWorkspaces.length, 2);
    const restoredSnaps = await repo.listSnapshotsForCycle(cycleId);
    assert.equal(restoredSnaps[0].paymentStatus, 'paid');
  });

  it('replaces snapshots without leaving orphans even if foreign_keys is OFF during transactions', async () => {
    const { db, adapter } = createNodeSqliteAdapter({ disableFkInTx: true });
    const repo = new BillingRepository(adapter);
    await repo.init(true);

    let ws = (await repo.listWorkspaces())[0];
    const neighbor = ws.units.find((u) => u.id === 'unit-main-neighbor')!;
    await repo.updateUnit({
      ...neighbor,
      occupancyStatus: 'occupied',
      tenantName: 'Future Neighbor',
    });
    ws = (await repo.listWorkspaces())[0];

    const draft = createDraftFromWorkspace(ws, 'electric', '2027-01');
    draft.mainBillAmount = '3000';
    draft.mainTotalUsage = '97';
    draft.zoneDrafts['zone-main-elec-upper'].previousReading = '1120';
    draft.zoneDrafts['zone-main-elec-upper'].currentReading = '1205';
    draft.unitDrafts['unit-main-prince'].previousReading = '1739';
    draft.unitDrafts['unit-main-prince'].currentReading = '1765';
    draft.unitDrafts['unit-main-neighbor'].previousReading = '454';
    draft.unitDrafts['unit-main-neighbor'].currentReading = '478';

    // Simulate saving and re-updating the same month 3 times
    for (let i = 0; i < 3; i += 1) {
      const result = calculateBillingCycle(buildCalculationInput(ws, draft));
      await repo.saveBillingCycle({
        buildingName: ws.building.name,
        draft,
        result,
      });
    }

    const rawSnapshotCount = (
      db
        .prepare("SELECT COUNT(*) AS count FROM unit_bill_snapshots WHERE billing_month = '2027-01'")
        .get() as { count: number }
    ).count;
    assert.equal(rawSnapshotCount, 3);

    const unpaidTotal = (await repo.listAllSnapshots())
      .filter((s) => s.isBillable && s.paymentStatus === 'unpaid')
      .reduce((sum, s) => sum + s.amountDue, 0);
    assert.equal(Math.round(unpaidTotal * 100) / 100, 2999.99);
  });

  it('purges pre-existing orphaned snapshots during v1 -> v2 schema migration', async () => {
    const { db, adapter } = createNodeSqliteAdapter();
    const repo = new BillingRepository(adapter);
    await repo.init(true);

    // Simulate a legacy v1 database containing an orphaned snapshot whose parent cycle was deleted
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('PRAGMA user_version = 1');
    db.exec(`
      INSERT INTO unit_bill_snapshots (
        id, cycle_id, building_id, utility_type, billing_month,
        unit_id, unit_name, tenant_name, zone_name, occupancy_status,
        meter_mode, previous_reading, current_reading, base_usage,
        remainder_usage, total_usage, effective_rate, amount_due,
        is_billable, photo_uri, payment_status, paid_at
      ) VALUES (
        'snap-orphan-1', 'cycle-deleted-old', 'bldg-main-residence', 'electric', '2027-01',
        'unit-main-prince', 'Upper Unit A', 'Prince', 'Upper Floor Meter', 'occupied',
        'submetered', 1739, 1765, 26,
        17.5, 43.5, 30.9278, 1345.36,
        1, NULL, 'unpaid', NULL
      );
    `);
    db.exec('PRAGMA foreign_keys = ON');

    await repo.init(true);

    const versionRow = db.prepare('PRAGMA user_version').get() as { user_version: number };
    assert.equal(versionRow.user_version, 4);

    const orphanRow = db
      .prepare("SELECT id FROM unit_bill_snapshots WHERE id = 'snap-orphan-1'")
      .get();
    assert.equal(orphanRow, undefined);
  });

  it('migrates legacy Nov 2024 seeded demo cycle to Nov 2026 in existing databases', async () => {
    const { db, adapter } = createNodeSqliteAdapter();
    const repo = new BillingRepository(adapter);
    await repo.init(true);

    // Simulate an existing v2 database that was originally seeded with Nov 2024
    const existing = (await repo.listBillingCycles('bldg-main-residence')).find(
      (c) => c.utilityType === 'electric'
    )!;
    const oldResultJson = JSON.stringify({ ...existing.result, billingMonth: '2024-11' });
    db.exec('PRAGMA foreign_keys = OFF');
    db.prepare(
      "UPDATE billing_cycles SET id = 'cycle-demo-2024-11-electric', billing_month = '2024-11', computed_json = ? WHERE id = ?"
    ).run(oldResultJson, existing.id);
    db.prepare(
      "UPDATE unit_bill_snapshots SET cycle_id = 'cycle-demo-2024-11-electric', billing_month = '2024-11', paid_at = '2024-12-01T09:00:00.000Z' WHERE cycle_id = ?"
    ).run(existing.id);
    db.exec('PRAGMA user_version = 2');
    db.exec('PRAGMA foreign_keys = ON');

    await repo.init(true);

    const versionRow = db.prepare('PRAGMA user_version').get() as { user_version: number };
    assert.equal(versionRow.user_version, 4);

    const migratedCycles = await repo.listBillingCycles('bldg-main-residence');
    const migratedElec = migratedCycles.find((c) => c.utilityType === 'electric')!;
    assert.equal(migratedElec.billingMonth, '2026-11');
    assert.equal(migratedElec.result.billingMonth, '2026-11');

    const migratedSnaps = await repo.listSnapshotsForCycle('cycle-demo-2024-11-electric');
    assert.ok(migratedSnaps.every((s) => s.billingMonth === '2026-11'));
  });

  it('upgrades v3 water settings to gross-bill mode, Landlady 100, Min 175, and seeds Nov 2026 water', async () => {
    const { db, adapter } = createNodeSqliteAdapter();
    const repo = new BillingRepository(adapter);
    await repo.init(true);

    // Simulate a v3 database before Water Minimum Split existed
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec("DELETE FROM unit_bill_snapshots WHERE cycle_id = 'cycle-demo-2026-11-water'");
    db.exec("DELETE FROM billing_cycles WHERE id = 'cycle-demo-2026-11-water'");
    db.exec(
      "UPDATE building_utility_settings SET rate_mode = 'derived_from_net_bill', rate_precision = 'exact', default_landlord_deduction = 180, default_water_minimum = 0 WHERE building_id = 'bldg-main-residence' AND utility_type = 'water'"
    );
    db.exec(
      "UPDATE unit_utility_configs SET last_reading = NULL WHERE unit_id = 'unit-main-sirdan' AND utility_type = 'water'"
    );
    // Recreate tables without v4 columns? Easier: verify idempotent upgrade by resetting v3 settings + dropping columns in a clean v3 SQLite test
    db.exec('DROP TABLE unit_bill_snapshots; DROP TABLE billing_cycles; DROP TABLE building_utility_settings;');
    db.exec(`
      CREATE TABLE building_utility_settings (
        building_id TEXT NOT NULL,
        utility_type TEXT NOT NULL,
        rate_mode TEXT NOT NULL,
        rate_precision TEXT NOT NULL,
        default_landlord_deduction REAL NOT NULL DEFAULT 0,
        root_remainder_rule TEXT NOT NULL,
        PRIMARY KEY (building_id, utility_type)
      );
      INSERT INTO building_utility_settings VALUES
        ('bldg-main-residence', 'electric', 'derived_from_net_bill', 'truncate_4', 0, 'landlord_absorbs'),
        ('bldg-main-residence', 'water', 'derived_from_net_bill', 'exact', 180, 'landlord_absorbs');
      CREATE TABLE billing_cycles (
        id TEXT PRIMARY KEY,
        building_id TEXT NOT NULL,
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
      CREATE TABLE unit_bill_snapshots (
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
      PRAGMA user_version = 3;
      PRAGMA foreign_keys = ON;
    `);

    await repo.init(true);

    const ws = (await repo.listWorkspaces())[0];
    assert.equal(ws.settings.water.defaultLandlordDeduction, 100);
    assert.equal(ws.settings.water.defaultWaterMinimum, 175);
    assert.equal(ws.settings.water.rateMode, 'derived_from_gross_bill');
    assert.equal(ws.settings.water.ratePrecision, 'truncate_4');
    assert.equal(ws.unitConfigs.water['unit-main-sirdan'].lastReading, 149);

    const waterCycle = (await repo.listBillingCycles('bldg-main-residence')).find(
      (c) => c.utilityType === 'water'
    )!;
    assert.equal(waterCycle.billingMonth, '2026-11');
    assert.equal(waterCycle.effectiveRate, 20.4166);
    assert.equal(waterCycle.landlordDeductionAmount, 100);
    assert.equal(waterCycle.waterMinimumCharge, 175);
  });
});
