import type {
  BuildingRecord,
  BuildingUtilitySettingsRecord,
  SavedBillingCycleRecord,
  UnitBillSnapshotRecord,
  UnitRecord,
  UnitUtilityConfigRecord,
  UtilityZoneRecord,
} from '../types/app.ts';

export const BACKUP_FORMAT_VERSION = 2;

/** A meter photo embedded in the backup as base64, keyed by its relative path. */
export interface BackupPhoto {
  path: string;
  mimeType: string;
  base64: string;
}

export interface UtilityBillMateBackup {
  format: 'utility-bill-mate-backup';
  version: number;
  exportedAt: string;
  data: {
    buildings: BuildingRecord[];
    units: UnitRecord[];
    zones: UtilityZoneRecord[];
    unitConfigs: UnitUtilityConfigRecord[];
    settings: BuildingUtilitySettingsRecord[];
    savedCycles: SavedBillingCycleRecord[];
    snapshots: UnitBillSnapshotRecord[];
  };
  /** Present in version 2+ backups. Older backups simply omit photos. */
  photos?: BackupPhoto[];
}

export function serializeBackup(
  data: UtilityBillMateBackup['data'],
  photos: BackupPhoto[] = []
): string {
  const payload: UtilityBillMateBackup = {
    format: 'utility-bill-mate-backup',
    version: BACKUP_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    data,
    photos,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseAndValidateBackup(rawJson: string): UtilityBillMateBackup {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Selected file is not valid JSON.');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed as UtilityBillMateBackup).format !== 'utility-bill-mate-backup'
  ) {
    throw new Error('This file is not a Utility Bill-Mate backup.');
  }

  const backup = parsed as UtilityBillMateBackup;
  if (
    !backup.data ||
    !Array.isArray(backup.data.buildings) ||
    !Array.isArray(backup.data.units) ||
    !Array.isArray(backup.data.zones) ||
    !Array.isArray(backup.data.unitConfigs) ||
    !Array.isArray(backup.data.settings) ||
    !Array.isArray(backup.data.savedCycles) ||
    !Array.isArray(backup.data.snapshots)
  ) {
    throw new Error('Backup file is missing required database tables.');
  }

  if (backup.photos !== undefined) {
    if (!Array.isArray(backup.photos)) {
      throw new Error('Backup file has an invalid photos section.');
    }
    for (const photo of backup.photos) {
      if (
        !photo ||
        typeof photo.path !== 'string' ||
        !photo.path ||
        typeof photo.base64 !== 'string'
      ) {
        throw new Error('Backup file contains an invalid meter photo.');
      }
    }
  }

  return backup;
}
