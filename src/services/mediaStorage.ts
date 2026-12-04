import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';

const METERS_FOLDER = 'meters';

function getMetersDirectory(): Directory {
  return new Directory(Paths.document, METERS_FOLDER);
}

function ensureMetersDirectory(): Directory {
  const dir = getMetersDirectory();
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
  return dir;
}

export function resolveMeterPhotoUri(relativePath: string | null): string | null {
  if (!relativePath) return null;
  if (relativePath.startsWith('file://') || relativePath.startsWith('content://')) {
    return relativePath;
  }
  const file = new File(Paths.document, relativePath);
  return file.uri;
}

export async function captureAndCompressMeterPhoto(
  source: 'camera' | 'gallery',
  prefix: string
): Promise<string | null> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new Error('Camera permission is required to snap meter photos.');
    }
  } else {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      throw new Error('Photo library permission is required to pick meter photos.');
    }
  }

  const pickerResult =
    source === 'camera'
      ? await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.85,
        })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.85,
        });

  if (pickerResult.canceled || !pickerResult.assets.length) {
    return null;
  }

  const asset = pickerResult.assets[0];
  const manipulatedRef = await ImageManipulator.manipulate(asset.uri)
    .resize({ width: 1200 })
    .renderAsync();
  const saved = await manipulatedRef.saveAsync({
    compress: 0.72,
    format: SaveFormat.JPEG,
  });

  const metersDir = ensureMetersDirectory();
  const sanitizedPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `${Date.now()}-${sanitizedPrefix}.jpg`;
  const destFile = new File(metersDir, fileName);

  const tempFile = new File(saved.uri);
  await tempFile.copy(destFile);
  if (tempFile.exists) {
    tempFile.delete();
  }

  return `${METERS_FOLDER}/${fileName}`;
}

export function getMeterPhotoStats(): { count: number; totalBytes: number } {
  const dir = getMetersDirectory();
  if (!dir.exists) {
    return { count: 0, totalBytes: 0 };
  }
  const entries = dir.list();
  let count = 0;
  let totalBytes = 0;
  for (const entry of entries) {
    if (entry instanceof File && entry.exists) {
      count += 1;
      totalBytes += entry.size ?? 0;
    }
  }
  return { count, totalBytes };
}

export function pruneOldMeterPhotos(keepMonths: number): number {
  const dir = getMetersDirectory();
  if (!dir.exists) return 0;

  const cutoffMs = Date.now() - keepMonths * 30 * 24 * 60 * 60 * 1000;
  let removed = 0;

  for (const entry of dir.list()) {
    if (entry instanceof File && entry.exists) {
      const modified = entry.lastModified ?? 0;
      const prefixTs = Number(entry.name.split('-')[0]);
      const fileTime = Number.isFinite(prefixTs) && prefixTs > 1_000_000_000_000 ? prefixTs : modified;
      if (fileTime > 0 && fileTime < cutoffMs) {
        entry.delete();
        removed += 1;
      }
    }
  }

  return removed;
}

export async function shareBackupJsonFile(jsonContent: string): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('File sharing is not available on this device.');
  }

  const stamp = new Date().toISOString().slice(0, 10);
  const backupFile = new File(Paths.cache, `utility-bill-mate-backup-${stamp}.json`);
  if (backupFile.exists) {
    backupFile.delete();
  }
  backupFile.create({ intermediates: true, overwrite: true });
  await backupFile.write(jsonContent);

  await Sharing.shareAsync(backupFile.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Save Utility Bill-Mate Backup',
  });
}

export async function pickBackupJsonContent(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets.length) {
    return null;
  }

  const asset = result.assets[0];
  const file = new File(asset.uri);
  return file.text();
}
