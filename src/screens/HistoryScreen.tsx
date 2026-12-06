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
import { CircleCheck, ChevronUp, Droplets, Zap } from 'lucide-react-native';
import type { UtilityType } from '../engine/types';
import {
  formatCombinedTenantStatement,
  formatMonthLabel,
  formatPeso,
  formatRate,
  formatTenantUtilityReceipt,
} from '../engine/receiptFormatter';
import { AnimatedChevron } from '../components/AnimatedChevron';
import { COLORS, RADIUS, SPACING } from '../theme';
import { animateLayout } from '../utils/layoutAnimation';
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
  const [electricExpanded, setElectricExpanded] = useState(false);
  const [waterExpanded, setWaterExpanded] = useState(false);
  const [expandedCycleId, setExpandedCycleId] = useState<string | null>(null);
  const [expandedCombinedKey, setExpandedCombinedKey] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'cycles' | 'combined'>('cycles');
  const [viewingPhoto, setViewingPhoto] = useState<string | null>(null);
  const [receiptModal, setReceiptModal] = useState<{ title: string; text: string } | null>(null);

  const buildingCycles = useMemo(
    () =>
      filterBuildingId === 'all'
        ? cycles
        : cycles.filter((c) => c.buildingId === filterBuildingId),
    [cycles, filterBuildingId]
  );

  const electricCycles = useMemo(
    () => buildingCycles.filter((c) => c.utilityType === 'electric'),
    [buildingCycles]
  );

  const waterCycles = useMemo(
    () => buildingCycles.filter((c) => c.utilityType === 'water'),
    [buildingCycles]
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

  const unpaidTotals = useMemo(() => {
    const validCycleIds = new Set(buildingCycles.map((c) => c.id));
    let electric = 0;
    let water = 0;
    for (const s of snapshots) {
      if (!validCycleIds.has(s.cycleId) || !s.isBillable || s.paymentStatus !== 'unpaid') {
        continue;
      }
      if (s.utilityType === 'electric') electric += s.amountDue;
      else water += s.amountDue;
    }
    return {
      electric,
      water,
      all: electric + water,
    };
  }, [snapshots, buildingCycles]);

  const focusedUtility: 'all' | UtilityType =
    viewMode === 'cycles' && electricExpanded && !waterExpanded
      ? 'electric'
      : viewMode === 'cycles' && waterExpanded && !electricExpanded
        ? 'water'
        : 'all';

  const bannerLabel =
    focusedUtility === 'electric'
      ? 'Outstanding Unpaid Electric Bills'
      : focusedUtility === 'water'
        ? 'Outstanding Unpaid Water Bills'
        : 'Outstanding Unpaid Utility Bills';
  const bannerAmount = unpaidTotals[focusedUtility];

  const renderUtilityDropdown = (utility: UtilityType) => {
    const isElectric = utility === 'electric';
    const isExpanded = isElectric ? electricExpanded : waterExpanded;
    const toggleSection = () => {
      animateLayout();
      if (isElectric) setElectricExpanded((prev) => !prev);
      else setWaterExpanded((prev) => !prev);
      setExpandedCycleId(null);
    };
    const sectionCycles = isElectric ? electricCycles : waterCycles;
    const sectionUnpaid = isElectric ? unpaidTotals.electric : unpaidTotals.water;

    return (
      <View key={utility} style={styles.sectionBlock}>
        <TouchableOpacity
          style={[
            styles.utilityDropdownHeader,
            isExpanded &&
              (isElectric ? styles.utilityDropdownHeaderElec : styles.utilityDropdownHeaderWater),
          ]}
          onPress={toggleSection}
          accessibilityRole="button"
          accessibilityLabel={`${isElectric ? 'Electric' : 'Water'} bills, ${
            sectionCycles.length
          } saved months`}
          accessibilityState={{ expanded: isExpanded }}
        >
          <View style={{ flex: 1 }}>
            <View style={styles.utilityTitleRow}>
              {isElectric ? (
                <Zap size={16} color={COLORS.electric} strokeWidth={2.5} />
              ) : (
                <Droplets size={16} color={COLORS.water} strokeWidth={2.5} />
              )}
              <Text style={styles.utilityDropdownTitle}>
                {isElectric ? 'Electric Bills' : 'Water Bills'} ({sectionCycles.length})
              </Text>
            </View>
            <Text style={styles.utilityDropdownSub}>
              {sectionUnpaid > 0
                ? `Unpaid: ${formatPeso(sectionUnpaid)} • Tap to ${isExpanded ? 'hide' : 'view'}`
                : `All paid • Tap to ${isExpanded ? 'hide' : 'view'}`}
            </Text>
          </View>
          <View style={styles.rightCluster}>
            <View
              style={[
                styles.sectionStatusPill,
                sectionUnpaid > 0 ? styles.unpaidBadge : styles.paidBadge,
              ]}
            >
              {sectionUnpaid > 0 ? (
                <Text style={[styles.sectionStatusText, styles.unpaidText]}>
                  {formatPeso(sectionUnpaid)}
                </Text>
              ) : (
                <View style={styles.statusPillContent}>
                  <CircleCheck size={12} color={COLORS.success} strokeWidth={2.8} />
                  <Text style={[styles.sectionStatusText, styles.paidText]}>Paid</Text>
                </View>
              )}
            </View>
            <AnimatedChevron expanded={isExpanded} size={17} />
          </View>
        </TouchableOpacity>

        {isExpanded ? (
          <>
            <View style={styles.sectionToolbar}>
              <Text style={styles.sectionHint}>Tap a month card to view tenant bills</Text>
            </View>
            {sectionCycles.length === 0 ? (
              <Text style={styles.emptySectionText}>
                No saved {isElectric ? 'electric' : 'water'} billing months yet.
              </Text>
            ) : (
              sectionCycles.map((cycle) => {
              const cycleSnaps = (snapshotsByCycle.get(cycle.id) ?? []).filter(
                (s) => s.isBillable
              );
              const excludedSnaps = (snapshotsByCycle.get(cycle.id) ?? []).filter((s) => {
                if (s.isBillable) return false;
                const matchedLine = cycle.result.unitBills.find((b) => b.unitId === s.unitId);
                return matchedLine?.excludedFromBill ?? false;
              });
              const cycleUnpaidCount = cycleSnaps.filter(
                (s) => s.paymentStatus === 'unpaid'
              ).length;
              const cycleUnpaidSum = cycleSnaps
                .filter((s) => s.paymentStatus === 'unpaid')
                .reduce((sum, s) => sum + s.amountDue, 0);
              const isEnlarged = expandedCycleId === cycle.id;

              return (
                <View
                  key={cycle.id}
                  style={[styles.card, isEnlarged && styles.enlargedCard]}
                >
                  <TouchableOpacity
                    style={styles.cardHeader}
                    onPress={() => {
                      animateLayout();
                      setExpandedCycleId(isEnlarged ? null : cycle.id);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${formatMonthLabel(cycle.billingMonth)}, ${
                      cycle.buildingName
                    }, ${cycleUnpaidCount} unpaid`}
                    accessibilityHint={
                      isEnlarged ? 'Collapses tenant bills' : 'Expands tenant bills'
                    }
                    accessibilityState={{ expanded: isEnlarged }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.cycleTitle, isEnlarged && styles.enlargedTitle]}>
                        {formatMonthLabel(cycle.billingMonth)} • {cycle.buildingName}
                      </Text>
                      <Text style={styles.cycleSub}>
                        Main {formatPeso(cycle.mainBillAmount)} / {cycle.mainTotalUsage}{' '}
                        {cycle.result.unitLabel}
                        {isEnlarged ? ` • Rate ${formatRate(cycle.effectiveRate)}` : ''}
                      </Text>
                    </View>
                    <View style={styles.rightCluster}>
                      <View
                        style={[
                          styles.sectionStatusPill,
                          cycleUnpaidCount > 0 ? styles.unpaidBadge : styles.paidBadge,
                        ]}
                      >
                        {cycleUnpaidCount > 0 ? (
                          <Text style={[styles.sectionStatusText, styles.unpaidText]}>
                            {cycleUnpaidCount} Unpaid ({formatPeso(cycleUnpaidSum)})
                          </Text>
                        ) : (
                          <View style={styles.statusPillContent}>
                            <CircleCheck size={12} color={COLORS.success} strokeWidth={2.8} />
                            <Text style={[styles.sectionStatusText, styles.paidText]}>Paid</Text>
                          </View>
                        )}
                      </View>
                      <AnimatedChevron expanded={isEnlarged} size={15} />
                    </View>
                  </TouchableOpacity>

                  {isEnlarged ? (
                    <>
                      {cycleSnaps.map((snap) => {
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
                                  accessibilityRole="button"
                                  accessibilityLabel={`View meter photo for ${
                                    snap.tenantName || snap.unitName
                                  }`}
                                >
                                  <Image source={{ uri: resolvedPhoto }} style={styles.miniThumb} />
                                  <Text style={styles.photoTagText}>View Meter Photo</Text>
                                </TouchableOpacity>
                              ) : null}
                            </View>

                            <View style={styles.snapActions}>
                              <TouchableOpacity
                                style={[
                                  styles.payBadge,
                                  isPaid ? styles.paidBadge : styles.unpaidBadge,
                                ]}
                                onPress={() =>
                                  onTogglePayment(snap.id, isPaid ? 'unpaid' : 'paid')
                                }
                                accessibilityRole="button"
                                accessibilityLabel={`${
                                  snap.tenantName || snap.unitName
                                } is ${isPaid ? 'paid' : 'unpaid'}. Mark as ${
                                  isPaid ? 'unpaid' : 'paid'
                                }`}
                              >
                                {isPaid ? (
                                  <>
                                    <CircleCheck
                                      size={12}
                                      color={COLORS.success}
                                      strokeWidth={2.8}
                                    />
                                    <Text style={[styles.payBadgeText, styles.paidText]}>
                                      Paid
                                    </Text>
                                  </>
                                ) : (
                                  <Text style={[styles.payBadgeText, styles.unpaidText]}>
                                    Unpaid
                                  </Text>
                                )}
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
                                  accessibilityRole="button"
                                  accessibilityLabel={`Share receipt for ${
                                    snap.tenantName || snap.unitName
                                  }`}
                                >
                                  <Text style={styles.shareLink}>Share</Text>
                                </TouchableOpacity>
                              ) : null}
                            </View>
                          </View>
                        );
                      })}

                      {excludedSnaps.map((snap) => (
                        <View key={snap.id} style={styles.snapRowExcluded}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.snapTenantExcluded}>
                              {snap.tenantName || snap.unitName} ({snap.unitName})
                            </Text>
                            <Text style={styles.snapDetailExcluded}>
                              Not billed this month • Not yet moved in
                            </Text>
                          </View>
                          <View style={styles.badgeExcluded}>
                            <Text style={styles.badgeExcludedText}>NOT BILLED</Text>
                          </View>
                        </View>
                      ))}

                      <View style={styles.enlargedFooter}>
                        <TouchableOpacity
                          onPress={() => {
                            animateLayout();
                            setExpandedCycleId(null);
                          }}
                          style={styles.minimizeBtn}
                          accessibilityRole="button"
                          accessibilityLabel="Minimize month details"
                        >
                          <ChevronUp size={13} color={COLORS.textSecondary} strokeWidth={2.6} />
                          <Text style={styles.minimizeBtnText}>Minimize</Text>
                        </TouchableOpacity>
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
                          accessibilityRole="button"
                          accessibilityLabel={`Delete saved bill for ${formatMonthLabel(
                            cycle.billingMonth
                          )}`}
                        >
                          <Text style={styles.deleteText}>Delete Month</Text>
                        </TouchableOpacity>
                      </View>
                    </>
                  ) : null}
                </View>
              );
            })
            )}
          </>
        ) : null}
      </View>
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.summaryBanner}>
        <View style={styles.bannerTopRow}>
          <Text style={styles.bannerTitle}>{bannerLabel}</Text>
          <Text style={styles.bannerAmount}>{formatPeso(bannerAmount)}</Text>
        </View>
        <View style={styles.bannerBreakdownRow}>
          <TouchableOpacity
            style={[
              styles.bannerBreakPill,
              focusedUtility === 'electric' && styles.bannerBreakPillActive,
            ]}
            onPress={() => {
              setViewMode('cycles');
              setElectricExpanded(true);
              setWaterExpanded(false);
              setExpandedCycleId(null);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Show electric unpaid balance ${formatPeso(
              unpaidTotals.electric
            )}`}
            accessibilityState={{ selected: focusedUtility === 'electric' }}
          >
            <View style={styles.bannerBreakContent}>
              <Zap size={12} color={COLORS.white} strokeWidth={2.5} />
              <Text style={styles.bannerBreakText}>
                Electric: {formatPeso(unpaidTotals.electric)}
              </Text>
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.bannerBreakPill,
              focusedUtility === 'water' && styles.bannerBreakPillActive,
            ]}
            onPress={() => {
              setViewMode('cycles');
              setElectricExpanded(false);
              setWaterExpanded(true);
              setExpandedCycleId(null);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Show water unpaid balance ${formatPeso(unpaidTotals.water)}`}
            accessibilityState={{ selected: focusedUtility === 'water' }}
          >
            <View style={styles.bannerBreakContent}>
              <Droplets size={12} color={COLORS.white} strokeWidth={2.5} />
              <Text style={styles.bannerBreakText}>Water: {formatPeso(unpaidTotals.water)}</Text>
            </View>
          </TouchableOpacity>
        </View>
      </View>

      {/* Building filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
        <TouchableOpacity
          style={[styles.chip, filterBuildingId === 'all' && styles.chipActive]}
          onPress={() => setFilterBuildingId('all')}
          accessibilityRole="tab"
          accessibilityLabel="All buildings"
          accessibilityState={{ selected: filterBuildingId === 'all' }}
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
            accessibilityRole="tab"
            accessibilityLabel={ws.building.name}
            accessibilityState={{ selected: filterBuildingId === ws.building.id }}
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
          onPress={() => {
            animateLayout();
            setViewMode('cycles');
          }}
          accessibilityRole="tab"
          accessibilityLabel="By utility bill"
          accessibilityState={{ selected: viewMode === 'cycles' }}
        >
          <Text style={[styles.modeTabText, viewMode === 'cycles' && styles.modeTabTextActive]}>
            By Utility Bill
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeTab, viewMode === 'combined' && styles.modeTabActive]}
          onPress={() => {
            animateLayout();
            setViewMode('combined');
          }}
          accessibilityRole="tab"
          accessibilityLabel="Combined tenant statements"
          accessibilityState={{ selected: viewMode === 'combined' }}
        >
          <Text style={[styles.modeTabText, viewMode === 'combined' && styles.modeTabTextActive]}>
            Combined Tenant Statements
          </Text>
        </TouchableOpacity>
      </View>

      {viewMode === 'cycles' ? (
        <View>
          {renderUtilityDropdown('electric')}
          {renderUtilityDropdown('water')}
        </View>
      ) : combinedStatements.length === 0 ? (
        <Text style={styles.emptyText}>Save Electric and/or Water bills to see combined statements.</Text>
      ) : (
        combinedStatements.map((item) => {
          const electricAmount = item.electric?.snap.amountDue ?? 0;
          const waterAmount = item.water?.snap.amountDue ?? 0;
          const total = item.monthlyRent + electricAmount + waterAmount;
          const isEnlarged = expandedCombinedKey === item.key;

          const electricLine = item.electric?.cycle.result.unitBills.find(
            (b) => b.unitId === item.unitId
          );
          const waterLine = item.water?.cycle.result.unitBills.find(
            (b) => b.unitId === item.unitId
          );

          return (
            <View key={item.key} style={[styles.card, isEnlarged && styles.enlargedCard]}>
              <TouchableOpacity
                style={styles.cardHeader}
                onPress={() => {
                  animateLayout();
                  setExpandedCombinedKey(isEnlarged ? null : item.key);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${
                  item.tenantName || item.unitName
                }, ${formatMonthLabel(item.billingMonth)}, total ${formatPeso(total)}`}
                accessibilityHint={
                  isEnlarged ? 'Collapses combined statement' : 'Expands combined statement'
                }
                accessibilityState={{ expanded: isEnlarged }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.cycleTitle}>
                    {item.tenantName || item.unitName} ({item.unitName})
                  </Text>
                  <Text style={styles.cycleSub}>
                    {item.buildingName} • {formatMonthLabel(item.billingMonth)}
                  </Text>
                </View>
                <View style={styles.rightCluster}>
                  <Text style={styles.combinedTotal}>{formatPeso(total)}</Text>
                  <AnimatedChevron expanded={isEnlarged} size={15} />
                </View>
              </TouchableOpacity>

              {isEnlarged ? (
                <>
                  {item.monthlyRent > 0 ? (
                    <Text style={styles.combinedLine}>Rent: {formatPeso(item.monthlyRent)}</Text>
                  ) : null}
                  {item.electric ? (
                    <View style={styles.combinedLineRow}>
                      <Zap size={13} color={COLORS.electric} strokeWidth={2.4} />
                      <Text style={styles.combinedLine}>
                        Electric ({item.electric.snap.totalUsage} kWh):{' '}
                        {formatPeso(electricAmount)} ({item.electric.snap.paymentStatus})
                      </Text>
                    </View>
                  ) : null}
                  {item.water ? (
                    <View style={styles.combinedLineRow}>
                      <Droplets size={13} color={COLORS.water} strokeWidth={2.4} />
                      <Text style={styles.combinedLine}>
                        Water ({item.water.snap.totalUsage} m³): {formatPeso(waterAmount)} (
                        {item.water.snap.paymentStatus})
                      </Text>
                    </View>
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
                    accessibilityRole="button"
                    accessibilityLabel={`Preview and share combined statement for ${
                      item.tenantName || item.unitName
                    }`}
                  >
                    <Text style={styles.shareCombinedText}>Preview & Share Combined Statement</Text>
                  </TouchableOpacity>
                </>
              ) : null}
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
  },
  bannerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bannerTitle: { color: COLORS.primarySoft, fontWeight: '700', fontSize: 13 },
  bannerAmount: { color: COLORS.white, fontWeight: '800', fontSize: 20 },
  bannerBreakdownRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginTop: SPACING.sm,
  },
  bannerBreakPill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  bannerBreakPillActive: {
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  bannerBreakText: {
    color: COLORS.white,
    fontSize: 12,
    fontWeight: '700',
  },
  bannerBreakContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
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
  sectionBlock: {
    marginBottom: SPACING.md,
  },
  utilityDropdownHeader: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.xs,
  },
  utilityDropdownHeaderElec: {
    borderColor: COLORS.electric,
    backgroundColor: COLORS.electricSoft,
  },
  utilityDropdownHeaderWater: {
    borderColor: COLORS.water,
    backgroundColor: COLORS.waterSoft,
  },
  utilityTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  utilityDropdownTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.text,
  },
  utilityDropdownSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
    marginLeft: 22,
  },
  rightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionStatusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  sectionStatusText: {
    fontSize: 11,
    fontWeight: '800',
  },
  statusPillContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  sectionToolbar: {
    paddingHorizontal: 2,
    marginBottom: SPACING.xs,
  },
  sectionHint: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  emptySectionText: {
    fontSize: 13,
    color: COLORS.textMuted,
    textAlign: 'center',
    paddingVertical: SPACING.sm,
  },
  enlargedCard: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
    padding: SPACING.lg,
  },
  enlargedTitle: {
    fontSize: 16,
  },
  enlargedFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  minimizeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
  },
  minimizeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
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
  snapRowExcluded: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    marginTop: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    opacity: 0.85,
  },
  snapTenantExcluded: { fontSize: 14, fontWeight: '700', color: COLORS.textMuted },
  snapDetailExcluded: { fontSize: 12, color: COLORS.textMuted, marginTop: 2, fontStyle: 'italic' },
  badgeExcluded: {
    backgroundColor: COLORS.warningSoft,
    borderWidth: 1,
    borderColor: COLORS.warning,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  badgeExcludedText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.warning,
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
  payBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
  },
  paidBadge: { backgroundColor: COLORS.successSoft },
  unpaidBadge: { backgroundColor: COLORS.warningSoft },
  payBadgeText: { fontSize: 12, fontWeight: '800' },
  paidText: { color: COLORS.success },
  unpaidText: { color: COLORS.warning },
  shareLink: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  combinedTotal: { fontSize: 18, fontWeight: '800', color: COLORS.primaryDark },
  combinedLine: { fontSize: 13, color: COLORS.textSecondary, marginTop: 3 },
  combinedLineRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  shareCombinedBtn: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.primarySoft,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
  },
  shareCombinedText: { color: COLORS.primaryDark, fontWeight: '700', fontSize: 13 },
});
