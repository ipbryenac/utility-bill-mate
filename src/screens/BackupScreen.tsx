import React from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { COLORS, RADIUS, SPACING } from '../theme';

interface BackupScreenProps {
  buildingCount: number;
  cycleCount: number;
  photoStats: { count: number; totalBytes: number };
  onExportBackup: () => Promise<void>;
  onRestoreBackup: () => Promise<void>;
  onPruneOldPhotos: (keepMonths: number) => Promise<number>;
  onResetDemo: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupScreen({
  buildingCount,
  cycleCount,
  photoStats,
  onExportBackup,
  onRestoreBackup,
  onPruneOldPhotos,
  onResetDemo,
}: BackupScreenProps) {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Storage & Backups</Text>
      <Text style={styles.subtitle}>
        All your buildings, bills, meter readings, and photos are saved safely on this phone. Nothing
        goes to the internet, and there are no monthly fees.
      </Text>

      <View style={styles.statsCard}>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>Buildings Configured</Text>
          <Text style={styles.statValue}>{buildingCount}</Text>
        </View>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>Saved Monthly Bills</Text>
          <Text style={styles.statValue}>{cycleCount}</Text>
        </View>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>Meter Photos Stored</Text>
          <Text style={styles.statValue}>
            {photoStats.count} files ({formatBytes(photoStats.totalBytes)})
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Save a Backup Copy</Text>
        <Text style={styles.cardDesc}>
          Make one file with all your buildings, bills, meter readings, and photos. Send it to yourself
          (Messenger, email, or save to your phone files) so nothing is lost if you get a new phone.
        </Text>

        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={onExportBackup}
          accessibilityRole="button"
          accessibilityLabel="Create a backup file including meter photos"
        >
          <Text style={styles.primaryBtnText}>Create Backup File</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryBtn}
          onPress={onRestoreBackup}
          accessibilityRole="button"
          accessibilityLabel="Restore from a backup file"
        >
          <Text style={styles.secondaryBtnText}>Restore From a Backup File</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Free Up Photo Space</Text>
        <Text style={styles.cardDesc}>
          Bill amounts and meter readings are kept forever. Meter photos take up space on your phone.
          Remove photos older than 12 months to make room. Your bills and readings will stay intact.
        </Text>
        <TouchableOpacity
          style={styles.secondaryBtn}
          accessibilityRole="button"
          accessibilityLabel="Delete meter photos older than 12 months"
          onPress={() =>
            Alert.alert(
              'Clean Up Old Photos',
              'Delete meter photos older than 12 months? All bill amounts and meter readings will stay intact.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Clean Up',
                  onPress: async () => {
                    const removed = await onPruneOldPhotos(12);
                    Alert.alert('Done', `Removed ${removed} old photo(s).`);
                  },
                },
              ]
            )
          }
        >
          <Text style={styles.secondaryBtnText}>Delete Photos Older Than 12 Months</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Reset to Sample Data</Text>
        <Text style={styles.cardDesc}>
          Bring back the practice data that came with the app. This replaces your current buildings and
          bills, so only use this if you want to start over or try things out safely.
        </Text>
        <TouchableOpacity
          style={styles.dangerBtn}
          accessibilityRole="button"
          accessibilityLabel="Restore built-in default data"
          onPress={() =>
            Alert.alert(
              'Restore Default Data',
              'This will replace your current buildings and bills with the built-in default templates.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Restore', style: 'destructive', onPress: onResetDemo },
              ]
            )
          }
        >
          <Text style={styles.dangerBtnText}>Restore Sample Data</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.md, paddingBottom: 40 },
  title: { fontSize: 19, fontWeight: '800', color: COLORS.text },
  subtitle: { fontSize: 13, color: COLORS.textSecondary, marginTop: 4, marginBottom: SPACING.md },
  statsCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  statLabel: { fontSize: 13, color: COLORS.textSecondary },
  statValue: { fontSize: 14, fontWeight: '800', color: COLORS.text },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  cardTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text, marginBottom: 4 },
  cardDesc: { fontSize: 13, color: COLORS.textSecondary, lineHeight: 19, marginBottom: SPACING.md },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 13,
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  primaryBtnText: { color: COLORS.white, fontWeight: '800', fontSize: 14 },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: { color: COLORS.primary, fontWeight: '700', fontSize: 14 },
  dangerBtn: {
    borderWidth: 1,
    borderColor: COLORS.danger,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerBtnText: { color: COLORS.danger, fontWeight: '700', fontSize: 14 },
});
