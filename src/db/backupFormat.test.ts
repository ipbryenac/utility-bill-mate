/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseAndValidateBackup, serializeBackup } from './backupFormat.ts';
import { buildDefaultSeedPayload } from './seedData.ts';

describe('backupFormat', () => {
  it('round-trips a valid backup JSON payload', () => {
    const seed = buildDefaultSeedPayload('2026-12-01T00:00:00.000Z');
    const json = serializeBackup(seed);
    const parsed = parseAndValidateBackup(json);
    assert.equal(parsed.format, 'utility-bill-mate-backup');
    assert.equal(parsed.data.buildings.length, 2);
    assert.equal(parsed.data.savedCycles.length, 2);
  });

  it('rejects malformed JSON and non-backup objects', () => {
    assert.throws(() => parseAndValidateBackup('{not json'), /not valid JSON/);
    assert.throws(
      () => parseAndValidateBackup('{"format":"other"}'),
      /not a Utility Bill-Mate backup/
    );
    assert.throws(
      () => parseAndValidateBackup('{"format":"utility-bill-mate-backup","data":{}}'),
      /missing required database tables/
    );
  });
});
