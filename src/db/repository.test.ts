import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { calculateBillingCycle } from '../engine/billingEngine.ts';
import { buildCalculationInput, createDraftFromWorkspace } from '../engine/networkMapper.ts';
import { BillingRepository } from './repository.ts';
import type { DatabaseAdapter, SqlParam } from './schema.ts';

function createNodeSqliteAdapter(): DatabaseAdapter {
  const db = new DatabaseSync(':memory:');
  return {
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
}

describe('BillingRepository (SQLite)', () => {
  it('initializes schema, seeds demo buildings + Nov 2024 cycle, and loads workspaces', async () => {
    const repo = new BillingRepository(createNodeSqliteAdapter());
    await repo.init(true);

    const workspaces = await repo.listWorkspaces();
    assert.equal(workspaces.length, 2);
    assert.equal(workspaces[0].building.name, 'Main Residence (2-Floor)');
    assert.equal(workspaces[0].units.length, 3);
    assert.equal(workspaces[0].zones.electric.length, 1);
    assert.equal(workspaces[0].zones.water.length, 1);

    const cycles = await repo.listBillingCycles(workspaces[0].building.id);
    assert.equal(cycles.length, 1);
    assert.equal(cycles[0].billingMonth, '2024-11');
    assert.equal(cycles[0].effectiveRate, 14.8277);
  });

  it('saves a new month, updates previous readings automatically, toggles payments, and restores backup', async () => {
    const repo = new BillingRepository(createNodeSqliteAdapter());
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
    assert.equal(draft.unitDrafts['unit-main-prince'].previousReading, '1699');

    draft.mainBillAmount = '4500';
    draft.mainTotalUsage = '300';
    draft.zoneDrafts['zone-main-elec-upper'].previousReading = '1000';
    draft.zoneDrafts['zone-main-elec-upper'].currentReading = '1120';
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
});
