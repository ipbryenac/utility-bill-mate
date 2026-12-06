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

  it('round-trips embedded meter photos', () => {
    const seed = buildDefaultSeedPayload('2026-12-01T00:00:00.000Z');
    const photos = [
      { path: 'meters/1-zone.jpg', mimeType: 'image/jpeg', base64: 'aGVsbG8=' },
      { path: 'meters/2-unit.jpg', mimeType: 'image/jpeg', base64: 'd29ybGQ=' },
    ];
    const json = serializeBackup(seed, photos);
    const parsed = parseAndValidateBackup(json);
    assert.equal(parsed.version, 2);
    assert.deepEqual(parsed.photos, photos);
  });

  it('accepts older backups without a photos section', () => {
    const seed = buildDefaultSeedPayload('2026-12-01T00:00:00.000Z');
    const legacy = JSON.parse(serializeBackup(seed));
    delete legacy.photos;
    legacy.version = 1;
    const parsed = parseAndValidateBackup(JSON.stringify(legacy));
    assert.equal(parsed.photos, undefined);
  });

  it('rejects malformed photo entries', () => {
    const seed = buildDefaultSeedPayload('2026-12-01T00:00:00.000Z');
    const payload = JSON.parse(serializeBackup(seed));
    payload.photos = [{ path: 'meters/x.jpg' }];
    assert.throws(() => parseAndValidateBackup(JSON.stringify(payload)), /invalid meter photo/);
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
