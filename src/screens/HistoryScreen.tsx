import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { PhotoViewerModal } from '../components/PhotoViewerModal';
import { ReceiptPreviewModal } from '../components/ReceiptPreviewModal';
import {
  formatCombinedTenantStatement,
  formatMonthLabel,
  formatPeso,
  formatRate,
  formatTenantUtilityReceipt,
} from '../engine/receiptFormatter';
import { COLORS, RADIUS, SPACING } from '../theme';
import type {
  BuildingWorkspace,
  PaymentStatus,
  SavedBillingCycleRecord,
  UnitBillSnapshotRecord,
} from '../types/app';

interface HistoryScreenProps {
  workspaces: BuildingWorkspace[];
  cycles: SavedBillingCycleRecord[];
  snapshots: UnitBillSnapshotRecord[];
  onTogglePayment: (snapshotId: string, nextStatus: PaymentStatus) => Promise<void>;
  onDeleteCycle: (cycleId: string) => Promise<void>;
  resolvePhotoUri: (relativePath: string | null) => string | null;
}

export function HistoryScreen({
  workspaces,
  cycles,
  snapshots,
  onTogglePayment,
  onDeleteCycle,
  resolvePhotoUri,
}: HistoryScreenProps) {
  const [filterBuildingId, setFilterBuildingId] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'cycles' | 'combined'>('cycles');
  const [viewingPhoto, setViewingPhoto] = useState<string | null>(null);
  const [receiptModal, setReceiptModal] = useState<{ title: string; text: string } | null>(null);

  const filteredCycles = useMemo(
    () =>
      filterBuildingId === 'all'
        ? cycles
        : cycles.filter((c) => c.buildingId === filterBuildingId),
    [cycles, filterBuildingId]
  );

  const snapshotsByCycle = useMemo(() => {
    const map = new Map<string, UnitBillSnapshotRecord[]>();
    for (const s of snapshots) {
      const list = map.get(s.cycleId) ?? [];
      list.push(s);
      map.set(s.cycleId, list);
    }
    return map;
  }, [snapshots]);

  // Combined Monthly Statements grouped by buildingId + billingMonth + unitId
  const combinedStatements = useMemo(() => {
    const groups = new Map<
      string,
      {
        key: string;
        buildingId: string;
        buildingName: string;
        billingMonth: string;
        unitId: string;
        unitName: string;
        tenantName: string | null;
        monthlyRent: number;
        electric?: { cycle: SavedBillingCycleRecord; snap: UnitBillSnapshotRecord };
        water?: { cycle: SavedBillingCycleRecord; snap: UnitBillSnapshotRecord };
      }
    >();

    const cycleMap = new Map(cycles.map((c) => [c.id, c]));
    const wsMap = new Map(workspaces.map((w) => [w.building.id, w]));

    for (const snap of snapshots) {
      if (!snap.isBillable) continue;
      if (filterBuildingId !== 'all' && snap.buildingId !== filterBuildingId) continue;
      const cycle = cycleMap.get(snap.cycleId);
      if (!cycle) continue;

      const ws = wsMap.get(snap.buildingId);
      const unit = ws?.units.find((u) => u.id === snap.unitId);
      const key = `${snap.buildingId}::${snap.billingMonth}::${snap.unitId}`;

      const existing = groups.get(key) ?? {
        key,
        buildingId: snap.buildingId,
        buildingName: cycle.buildingName,
        billingMonth: snap.billingMonth,
        unitId: snap.unitId,
        unitName: snap.unitName,
        tenantName: snap.tenantName,
        monthlyRent: unit?.monthlyRent ?? 0,
      };

      if (snap.utilityType === 'electric') {
        existing.electric = { cycle, snap };
      } else {
        existing.water = { cycle, snap };
      }
      groups.set(key, existing);
    }

    return Array.from(groups.values()).sort((a, b) =>
      b.billingMonth.localeCompare(a.billingMonth)
    );
  }, [cycles, snapshots, workspaces, filterBuildingId]);

  const totalUnpaid = useMemo(() => {
    const validCycleIds = new Set(filteredCycles.map((c) => c.id));
    return snapshots
      .filter(
        (s) =>
          validCycleIds.has(s.cycleId) &&
          s.isBillable &&
          s.paymentStatus === 'unpaid'
      )
      .reduce((sum, s) => sum + s.amountDue, 0);
  }, [snapshots, filteredCycles]);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.summaryBanner}>
        <Text style={styles.bannerTitle}>Outstanding Unpaid Utility Bills</Text>
        <Text style={styles.bannerAmount}>{formatPeso(totalUnpaid)}</Text>
      </View>

      {/* Building filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
        <TouchableOpacity
          style={[styles.chip, filterBuildingId === 'all' && styles.chipActive]}
          onPress={() => setFilterBuildingId('all')}
        >
          <Text style={[styles.chipText, filterBuildingId === 'all' && styles.chipTextActive]}>
            All Buildings
          </Text>
        </TouchableOpacity>
        {workspaces.map((ws) => (
          <TouchableOpacity
            key={ws.building.id}
            style={[styles.chip, filterBuildingId === ws.building.id && styles.chipActive]}
            onPress={() => setFilterBuildingId(ws.building.id)}
          >
            <Text
              style={[
                styles.chipText,
                filterBuildingId === ws.building.id && styles.chipTextActive,
              ]}
            >
              {ws.building.name}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* View Mode Tabs */}
      <View style={styles.modeTabs}>
        <TouchableOpacity
          style={[styles.modeTab, viewMode === 'cycles' && styles.modeTabActive]}
          onPress={() => setViewMode('cycles')}
        >
          <Text style={[styles.modeTabText, viewMode === 'cycles' && styles.modeTabTextActive]}>
            By Utility Bill
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeTab, viewMode === 'combined' && styles.modeTabActive]}
          onPress={() => setViewMode('combined')}
        >
          <Text style={[styles.modeTabText, viewMode === 'combined' && styles.modeTabTextActive]}>
            Combined Tenant Statements
          </Text>
        </TouchableOpacity>
      </View>

      {viewMode === 'cycles' ? (
        filteredCycles.length === 0 ? (
          <Text style={styles.emptyText}>No saved billing months yet.</Text>
        ) : (
          filteredCycles.map((cycle) => {
            const cycleSnaps = snapshotsByCycle.get(cycle.id) ?? [];
            const isElectric = cycle.utilityType === 'electric';

            return (
              <View key={cycle.id} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cycleTitle}>
                      {isElectric ? '⚡' : '💧'} {cycle.buildingName}
                    </Text>
                    <Text style={styles.cycleSub}>
                      {formatMonthLabel(cycle.billingMonth)} • Main {formatPeso(cycle.mainBillAmount)} /{' '}
                      {cycle.mainTotalUsage} {cycle.result.unitLabel} • Rate{' '}
                      {formatRate(cycle.effectiveRate)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() =>
                      Alert.alert('Delete Month', 'Remove this saved billing record?', [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () => onDeleteCycle(cycle.id),
                        },
                      ])
                    }
                  >
                    <Text style={styles.deleteText}>Delete</Text>
                  </TouchableOpacity>
                </View>

                {cycleSnaps
                  .filter((s) => s.isBillable)
                  .map((snap) => {
                    const resolvedPhoto = resolvePhotoUri(snap.photoUri);
                    const isPaid = snap.paymentStatus === 'paid';
                    const matchedLine = cycle.result.unitBills.find(
                      (b) => b.unitId === snap.unitId
                    );

                    return (
                      <View key={snap.id} style={styles.snapRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.snapTenant}>
                            {snap.tenantName || snap.unitName} ({snap.unitName})
                          </Text>
                          <Text style={styles.snapDetail}>
                            {snap.previousReading !== null && snap.currentReading !== null
                              ? `${snap.previousReading} → ${snap.currentReading} • `
                              : ''}
                            {snap.totalUsage} {cycle.result.unitLabel} ={' '}
                            <Text style={styles.bold}>{formatPeso(snap.amountDue)}</Text>
                          </Text>
                          {resolvedPhoto ? (
                            <TouchableOpacity
                              style={styles.photoTag}
                              onPress={() => setViewingPhoto(resolvedPhoto)}
                            >
                              <Image source={{ uri: resolvedPhoto }} style={styles.miniThumb} />
                              <Text style={styles.photoTagText}>View Meter Photo</Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>

                        <View style={styles.snapActions}>
                          <TouchableOpacity
                            style={[styles.payBadge, isPaid ? styles.paidBadge : styles.unpaidBadge]}
                            onPress={() =>
                              onTogglePayment(snap.id, isPaid ? 'unpaid' : 'paid')
                            }
                          >
                            <Text
                              style={[
                                styles.payBadgeText,
                                isPaid ? styles.paidText : styles.unpaidText,
                              ]}
                            >
                              {isPaid ? '✓ Paid' : 'Unpaid'}
                            </Text>
                          </TouchableOpacity>

                          {matchedLine ? (
                            <TouchableOpacity
                              onPress={() =>
                                setReceiptModal({
                                  title: `${snap.tenantName || snap.unitName} — Receipt`,
                                  text: formatTenantUtilityReceipt(
                                    cycle.buildingName,
                                    cycle.result,
                                    matchedLine
                                  ),
                                })
                              }
                            >
                              <Text style={styles.shareLink}>Share</Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>
                    );
                  })}
              </View>
            );
          })
        )
      ) : combinedStatements.length === 0 ? (
        <Text style={styles.emptyText}>Save Electric and/or Water bills to see combined statements.</Text>
      ) : (
        combinedStatements.map((item) => {
          const electricAmount = item.electric?.snap.amountDue ?? 0;
          const waterAmount = item.water?.snap.amountDue ?? 0;
          const total = item.monthlyRent + electricAmount + waterAmount;

          const electricLine = item.electric?.cycle.result.unitBills.find(
            (b) => b.unitId === item.unitId
          );
          const waterLine = item.water?.cycle.result.unitBills.find(
            (b) => b.unitId === item.unitId
          );

          return (
            <View key={item.key} style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cycleTitle}>
                    {item.tenantName || item.unitName} ({item.unitName})
                  </Text>
                  <Text style={styles.cycleSub}>
                    {item.buildingName} • {formatMonthLabel(item.billingMonth)}
                  </Text>
                </View>
                <Text style={styles.combinedTotal}>{formatPeso(total)}</Text>
              </View>

              {item.monthlyRent > 0 ? (
                <Text style={styles.combinedLine}>Rent: {formatPeso(item.monthlyRent)}</Text>
              ) : null}
              {item.electric ? (
                <Text style={styles.combinedLine}>
                  ⚡ Electric ({item.electric.snap.totalUsage} kWh): {formatPeso(electricAmount)} (
                  {item.electric.snap.paymentStatus})
                </Text>
              ) : null}
              {item.water ? (
                <Text style={styles.combinedLine}>
                  💧 Water ({item.water.snap.totalUsage} m³): {formatPeso(waterAmount)} (
                  {item.water.snap.paymentStatus})
                </Text>
              ) : null}

              <TouchableOpacity
                style={styles.shareCombinedBtn}
                onPress={() =>
                  setReceiptModal({
                    title: `${item.tenantName || item.unitName} — Full Statement`,
                    text: formatCombinedTenantStatement({
                      buildingName: item.buildingName,
                      billingMonth: item.billingMonth,
                      unitName: item.unitName,
                      tenantName: item.tenantName,
                      monthlyRent: item.monthlyRent,
                      electric:
                        item.electric && electricLine
                          ? { result: item.electric.cycle.result, line: electricLine }
                          : null,
                      water:
                        item.water && waterLine
                          ? { result: item.water.cycle.result, line: waterLine }
                          : null,
                    }),
                  })
                }
              >
                <Text style={styles.shareCombinedText}>Preview & Share Combined Statement</Text>
              </TouchableOpacity>
            </View>
          );
        })
      )}

      <PhotoViewerModal uri={viewingPhoto} onClose={() => setViewingPhoto(null)} />
      <ReceiptPreviewModal
        visible={Boolean(receiptModal)}
        title={receiptModal?.title ?? ''}
        receiptText={receiptModal?.text ?? ''}
        onClose={() => setReceiptModal(null)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.md, paddingBottom: 40 },
  summaryBanner: {
    backgroundColor: COLORS.primaryDark,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bannerTitle: { color: COLORS.primarySoft, fontWeight: '700', fontSize: 13 },
  bannerAmount: { color: COLORS.white, fontWeight: '800', fontSize: 20 },
  chipsRow: { marginBottom: SPACING.sm },
  chip: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    marginRight: SPACING.sm,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipText: { fontWeight: '700', color: COLORS.textSecondary, fontSize: 13 },
  chipTextActive: { color: COLORS.white },
  modeTabs: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.md },
  modeTab: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingVertical: 9,
    alignItems: 'center',
  },
  modeTabActive: { backgroundColor: COLORS.primarySoft, borderColor: COLORS.primary },
  modeTabText: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary },
  modeTabTextActive: { color: COLORS.primaryDark },
  emptyText: {
    textAlign: 'center',
    color: COLORS.textMuted,
    marginTop: SPACING.xl,
    fontSize: 14,
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.sm,
  },
  cycleTitle: { fontSize: 15, fontWeight: '800', color: COLORS.text },
  cycleSub: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  deleteText: { fontSize: 12, fontWeight: '700', color: COLORS.danger },
  snapRow: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    marginTop: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  snapTenant: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  snapDetail: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  bold: { fontWeight: '800', color: COLORS.text },
  photoTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  miniThumb: { width: 28, height: 28, borderRadius: 4 },
  photoTagText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  snapActions: { alignItems: 'flex-end', gap: 6 },
  payBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADIUS.pill },
  paidBadge: { backgroundColor: COLORS.successSoft },
  unpaidBadge: { backgroundColor: COLORS.warningSoft },
  payBadgeText: { fontSize: 12, fontWeight: '800' },
  paidText: { color: COLORS.success },
  unpaidText: { color: COLORS.warning },
  shareLink: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  combinedTotal: { fontSize: 18, fontWeight: '800', color: COLORS.primaryDark },
  combinedLine: { fontSize: 13, color: COLORS.textSecondary, marginTop: 3 },
  shareCombinedBtn: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.primarySoft,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  shareCombinedText: { color: COLORS.primaryDark, fontWeight: '700', fontSize: 13 },
});
