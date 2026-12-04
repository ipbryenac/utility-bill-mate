import React, { useMemo, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { calculateBillingCycle } from '../engine/billingEngine';
import { buildCalculationInput } from '../engine/networkMapper';
import {
  formatMonthLabel,
  formatPeso,
  formatRate,
  formatTenantUtilityReceipt,
} from '../engine/receiptFormatter';
import type {
  RateMode,
  RatePrecision,
  RemainderSplitRule,
  UnitBillLine,
  UtilityType,
} from '../engine/types';
import { MeterRowCard } from '../components/MeterRowCard';
import { PhotoViewerModal } from '../components/PhotoViewerModal';
import { ReceiptPreviewModal } from '../components/ReceiptPreviewModal';
import { COLORS, RADIUS, SPACING } from '../theme';
import type {
  BillingCycleDraft,
  BuildingWorkspace,
  MeterDraftEntry,
} from '../types/app';

interface ComputeScreenProps {
  workspaces: BuildingWorkspace[];
  selectedBuildingId: string;
  draft: BillingCycleDraft;
  onSelectBuilding: (buildingId: string) => void;
  onSelectUtility: (utility: UtilityType) => void;
  onChangeMonth: (nextMonth: string) => void;
  onPatchDraft: (patch: Partial<BillingCycleDraft>) => void;
  onPatchZoneDraft: (zoneId: string, patch: Partial<MeterDraftEntry>) => void;
  onPatchUnitDraft: (unitId: string, patch: Partial<MeterDraftEntry>) => void;
  onCaptureMeterPhoto: (target: { kind: 'zone' | 'unit'; id: string }, source: 'camera' | 'gallery') => void;
  onSaveCycle: (draft: BillingCycleDraft, result: ReturnType<typeof calculateBillingCycle>) => Promise<void>;
  onGoToBuildings: () => void;
  resolvePhotoUri: (relativePath: string | null) => string | null;
}

function shiftMonth(yyyyMm: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yyyyMm);
  if (!match) return yyyyMm;
  const date = new Date(Number(match[1]), Number(match[2]) - 1 + delta, 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function ComputeScreen({
  workspaces,
  selectedBuildingId,
  draft,
  onSelectBuilding,
  onSelectUtility,
  onChangeMonth,
  onPatchDraft,
  onPatchZoneDraft,
  onPatchUnitDraft,
  onCaptureMeterPhoto,
  onSaveCycle,
  onGoToBuildings,
  resolvePhotoUri,
}: ComputeScreenProps) {
  const [showAdvancedRate, setShowAdvancedRate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewingPhotoUri, setViewingPhotoUri] = useState<string | null>(null);
  const [receiptModal, setReceiptModal] = useState<{ title: string; text: string } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const workspace = workspaces.find((w) => w.building.id === selectedBuildingId) ?? workspaces[0];

  const result = useMemo(() => {
    if (!workspace) return null;
    return calculateBillingCycle(buildCalculationInput(workspace, draft));
  }, [workspace, draft]);

  if (!workspace || !result) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyTitle}>No buildings yet</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={onGoToBuildings}>
          <Text style={styles.primaryBtnText}>Add Your First Building</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const zones = workspace.zones[draft.utilityType];
  const configs = workspace.unitConfigs[draft.utilityType];
  const unitBillsById = new Map<string, UnitBillLine>(
    result.unitBills.map((line) => [line.unitId, line])
  );
  const zoneSummariesById = new Map(result.zoneSummaries.map((z) => [z.zoneId, z]));

  const rootUnits = workspace.units.filter((u) => {
    const cfg = configs[u.id];
    return !cfg?.zoneId || !zones.some((z) => z.id === cfg.zoneId);
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage((cur) => (cur === msg ? null : cur)), 2500);
  };

  const handleSave = async () => {
    if (result.mainBillAmount <= 0 && result.totalTenantBillAmount <= 0) {
      Alert.alert('Enter Bill Details', 'Please enter the monthly utility bill amount before saving.');
      return;
    }
    setSaving(true);
    try {
      await onSaveCycle(draft, result);
      showToast(`Saved ${formatMonthLabel(draft.billingMonth)}! Readings updated for next month.`);
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save billing cycle.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLine = async (line: UnitBillLine) => {
    const text = formatTenantUtilityReceipt(workspace.building.name, result, line);
    await Clipboard.setStringAsync(text);
    showToast(`Copied ${line.tenantName || line.unitName}'s bill`);
  };

  const handlePreviewLine = (line: UnitBillLine) => {
    const text = formatTenantUtilityReceipt(workspace.building.name, result, line);
    setReceiptModal({
      title: `${line.tenantName || line.unitName} — Receipt`,
      text,
    });
  };

  const isElectric = draft.utilityType === 'electric';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {toastMessage ? (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toastMessage}</Text>
        </View>
      ) : null}

      {/* Building Selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.buildingStrip}>
        {workspaces.map((ws) => {
          const active = ws.building.id === workspace.building.id;
          return (
            <TouchableOpacity
              key={ws.building.id}
              style={[styles.buildingChip, active && styles.buildingChipActive]}
              onPress={() => onSelectBuilding(ws.building.id)}
            >
              <Text style={[styles.buildingChipText, active && styles.buildingChipTextActive]}>
                {ws.building.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Month + Utility Toggle */}
      <View style={styles.controlsCard}>
        <View style={styles.monthRow}>
          <TouchableOpacity
            style={styles.monthArrowBtn}
            onPress={() => onChangeMonth(shiftMonth(draft.billingMonth, -1))}
          >
            <Text style={styles.monthArrowText}>‹</Text>
          </TouchableOpacity>
          <Text style={styles.monthTitle}>{formatMonthLabel(draft.billingMonth)}</Text>
          <TouchableOpacity
            style={styles.monthArrowBtn}
            onPress={() => onChangeMonth(shiftMonth(draft.billingMonth, 1))}
          >
            <Text style={styles.monthArrowText}>›</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.utilityTabs}>
          <TouchableOpacity
            style={[styles.utilityTab, isElectric && styles.utilityTabElectric]}
            onPress={() => onSelectUtility('electric')}
          >
            <Text style={[styles.utilityTabText, isElectric && styles.utilityTabTextActive]}>
              ⚡ Electric (kWh)
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.utilityTab, !isElectric && styles.utilityTabWater]}
            onPress={() => onSelectUtility('water')}
          >
            <Text style={[styles.utilityTabText, !isElectric && styles.utilityTabTextActive]}>
              💧 Water (m³)
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Utility Bill Inputs */}
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>
            Building {isElectric ? 'Electric' : 'Water'} Bill
          </Text>
          <View style={[styles.rateBadge, !isElectric && styles.rateBadgeWater]}>
            <Text style={styles.rateBadgeText}>
              {formatRate(result.effectiveRate)} / {result.unitLabel}
            </Text>
          </View>
        </View>

        <View style={styles.twoCol}>
          <View style={styles.fieldCol}>
            <Text style={styles.fieldLabel}>Building Bill (₱)</Text>
            <TextInput
              style={styles.mainInput}
              keyboardType="decimal-pad"
              placeholder="e.g. 3291.77"
              placeholderTextColor={COLORS.textMuted}
              value={draft.mainBillAmount}
              onChangeText={(val) => onPatchDraft({ mainBillAmount: val })}
            />
          </View>
          <View style={styles.fieldCol}>
            <Text style={styles.fieldLabel}>Total Main ({result.unitLabel})</Text>
            <TextInput
              style={styles.mainInput}
              keyboardType="decimal-pad"
              placeholder={isElectric ? 'e.g. 222' : 'e.g. 25'}
              placeholderTextColor={COLORS.textMuted}
              value={draft.mainTotalUsage}
              onChangeText={(val) => onPatchDraft({ mainTotalUsage: val })}
            />
          </View>
        </View>

        <View style={styles.twoCol}>
          <View style={styles.fieldCol}>
            <Text style={styles.fieldLabel}>
              Landlady Deduction / Min (₱)
            </Text>
            <TextInput
              style={styles.mainInput}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={COLORS.textMuted}
              value={draft.landlordDeductionAmount}
              onChangeText={(val) => onPatchDraft({ landlordDeductionAmount: val })}
            />
          </View>
          {draft.rateMode === 'manual_rate' ? (
            <View style={styles.fieldCol}>
              <Text style={styles.fieldLabel}>Manual Rate (₱/{result.unitLabel})</Text>
              <TextInput
                style={styles.mainInput}
                keyboardType="decimal-pad"
                placeholder="e.g. 14.8277"
                placeholderTextColor={COLORS.textMuted}
                value={draft.manualRate}
                onChangeText={(val) => onPatchDraft({ manualRate: val })}
              />
            </View>
          ) : (
            <View style={styles.netSummaryBox}>
              <Text style={styles.fieldLabel}>Net Billable to Tenants</Text>
              <Text style={styles.netValue}>{formatPeso(result.netVariableBillAmount)}</Text>
            </View>
          )}
        </View>

        <TouchableOpacity
          style={styles.advancedToggle}
          onPress={() => setShowAdvancedRate((v) => !v)}
        >
          <Text style={styles.advancedToggleText}>
            {showAdvancedRate ? 'Hide Rate & Remainder Options ▲' : 'Rate & Remainder Options ▼'}
          </Text>
        </TouchableOpacity>

        {showAdvancedRate ? (
          <View style={styles.advancedPanel}>
            <Text style={styles.subLabel}>Rate Calculation Method</Text>
            <View style={styles.pillWrap}>
              {(
                [
                  ['derived_from_net_bill', 'Net Bill ÷ Main Total'],
                  ['derived_from_billed_usage', 'Net Bill ÷ Billed Sum'],
                  ['manual_rate', 'Manual Rate'],
                ] as Array<[RateMode, string]>
              ).map(([mode, label]) => (
                <TouchableOpacity
                  key={mode}
                  style={[styles.optionPill, draft.rateMode === mode && styles.optionPillActive]}
                  onPress={() => onPatchDraft({ rateMode: mode })}
                >
                  <Text
                    style={[
                      styles.optionPillText,
                      draft.rateMode === mode && styles.optionPillTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.subLabel}>Rate Precision</Text>
            <View style={styles.pillWrap}>
              {(
                [
                  ['truncate_4', '4 Decimals (14.8277)'],
                  ['exact', 'Full Precision'],
                  ['round_2', '2 Decimals'],
                ] as Array<[RatePrecision, string]>
              ).map(([precision, label]) => (
                <TouchableOpacity
                  key={precision}
                  style={[
                    styles.optionPill,
                    draft.ratePrecision === precision && styles.optionPillActive,
                  ]}
                  onPress={() => onPatchDraft({ ratePrecision: precision })}
                >
                  <Text
                    style={[
                      styles.optionPillText,
                      draft.ratePrecision === precision && styles.optionPillTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.subLabel}>Building-Level Unallocated Remainder</Text>
            <View style={styles.pillWrap}>
              {(
                [
                  ['landlord_absorbs', 'Landlord Absorbs'],
                  ['split_equal', 'Split Equally'],
                  ['split_proportional', 'Proportional'],
                ] as Array<[RemainderSplitRule, string]>
              ).map(([rule, label]) => (
                <TouchableOpacity
                  key={rule}
                  style={[
                    styles.optionPill,
                    draft.rootRemainderRule === rule && styles.optionPillActive,
                  ]}
                  onPress={() => onPatchDraft({ rootRemainderRule: rule })}
                >
                  <Text
                    style={[
                      styles.optionPillText,
                      draft.rootRemainderRule === rule && styles.optionPillTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      {/* Meter Readings (Zones + Units) */}
      <View style={styles.sectionHeaderOuter}>
        <Text style={styles.outerTitle}>Sub-Meters & Rooms</Text>
        <TouchableOpacity onPress={onGoToBuildings}>
          <Text style={styles.linkText}>Configure Rooms →</Text>
        </TouchableOpacity>
      </View>

      {zones.map((zone) => {
        const zoneSummary = zoneSummariesById.get(zone.id);
        const zoneDraft = draft.zoneDrafts[zone.id] ?? {
          previousReading: '',
          currentReading: '',
          fixedAmount: '',
          photoUri: null,
        };
        const zoneUnits = workspace.units.filter((u) => configs[u.id]?.zoneId === zone.id);

        return (
          <View key={zone.id} style={styles.zoneContainer}>
            <Text style={styles.zoneBanner}>
              ZONE: {zone.name.toUpperCase()} (
              {zone.meterMode === 'submetered' ? 'Floor Sub-Meter' : 'Absorber Group'})
            </Text>

            <MeterRowCard
              title={zone.name}
              subtitle={
                zone.meterMode === 'submetered'
                  ? `Hallway/common remainder: ${zoneSummary?.remainderUsage ?? 0} ${result.unitLabel} (${zone.remainderRule.replace('_', ' ')})`
                  : `Absorbs ${zoneSummary?.zoneTotalUsage ?? 0} ${result.unitLabel} and divides among occupied rooms below`
              }
              badgeText={zone.meterMode === 'submetered' ? 'Zone Meter' : 'Zone Absorber'}
              meterMode={zone.meterMode}
              unitLabel={result.unitLabel}
              draft={zoneDraft}
              computedBaseUsage={zoneSummary?.zoneTotalUsage ?? 0}
              photoUriResolved={resolvePhotoUri(zoneDraft.photoUri)}
              onChangeDraft={(patch) => onPatchZoneDraft(zone.id, patch)}
              onCapturePhoto={() => onCaptureMeterPhoto({ kind: 'zone', id: zone.id }, 'camera')}
              onPickPhoto={() => onCaptureMeterPhoto({ kind: 'zone', id: zone.id }, 'gallery')}
              onViewPhoto={(uri) => setViewingPhotoUri(uri)}
              onRemovePhoto={() => onPatchZoneDraft(zone.id, { photoUri: null })}
            />

            <View style={styles.zoneChildren}>
              {zoneUnits.map((unit) => {
                const cfg = configs[unit.id];
                const uDraft = draft.unitDrafts[unit.id] ?? {
                  previousReading: '',
                  currentReading: '',
                  fixedAmount: '',
                  photoUri: null,
                };
                const line = unitBillsById.get(unit.id);
                return (
                  <MeterRowCard
                    key={unit.id}
                    title={unit.name}
                    subtitle={unit.tenantName || 'No tenant assigned'}
                    badgeText={
                      cfg?.meterMode === 'submetered'
                        ? 'Sub-meter'
                        : cfg?.meterMode === 'absorber'
                          ? 'Shared Absorber'
                          : cfg?.meterMode
                    }
                    occupancyStatus={unit.occupancyStatus}
                    meterMode={cfg?.meterMode ?? 'submetered'}
                    unitLabel={result.unitLabel}
                    draft={uDraft}
                    computedBaseUsage={line?.baseUsage}
                    computedRemainderUsage={line?.remainderUsage ?? 0}
                    computedAmount={line?.amountRounded}
                    photoUriResolved={resolvePhotoUri(uDraft.photoUri)}
                    onChangeDraft={(patch) => onPatchUnitDraft(unit.id, patch)}
                    onCapturePhoto={() =>
                      onCaptureMeterPhoto({ kind: 'unit', id: unit.id }, 'camera')
                    }
                    onPickPhoto={() =>
                      onCaptureMeterPhoto({ kind: 'unit', id: unit.id }, 'gallery')
                    }
                    onViewPhoto={(uri) => setViewingPhotoUri(uri)}
                    onRemovePhoto={() => onPatchUnitDraft(unit.id, { photoUri: null })}
                  />
                );
              })}
            </View>
          </View>
        );
      })}

      {rootUnits.map((unit) => {
        const cfg = configs[unit.id];
        const uDraft = draft.unitDrafts[unit.id] ?? {
          previousReading: '',
          currentReading: '',
          fixedAmount: '',
          photoUri: null,
        };
        const line = unitBillsById.get(unit.id);
        return (
          <MeterRowCard
            key={unit.id}
            title={unit.name}
            subtitle={unit.tenantName || 'No tenant assigned'}
            badgeText={
              cfg?.meterMode === 'absorber'
                ? 'Remainder Absorber'
                : cfg?.meterMode === 'submetered'
                  ? 'Sub-meter'
                  : cfg?.meterMode
            }
            occupancyStatus={unit.occupancyStatus}
            meterMode={cfg?.meterMode ?? 'submetered'}
            unitLabel={result.unitLabel}
            draft={uDraft}
            computedBaseUsage={line?.baseUsage}
            computedRemainderUsage={line?.remainderUsage ?? 0}
            computedAmount={line?.amountRounded}
            photoUriResolved={resolvePhotoUri(uDraft.photoUri)}
            onChangeDraft={(patch) => onPatchUnitDraft(unit.id, patch)}
            onCapturePhoto={() => onCaptureMeterPhoto({ kind: 'unit', id: unit.id }, 'camera')}
            onPickPhoto={() => onCaptureMeterPhoto({ kind: 'unit', id: unit.id }, 'gallery')}
            onViewPhoto={(uri) => setViewingPhotoUri(uri)}
            onRemovePhoto={() => onPatchUnitDraft(unit.id, { photoUri: null })}
          />
        );
      })}

      {/* Warnings */}
      {result.warnings.length > 0 ? (
        <View style={styles.warningCard}>
          <Text style={styles.warningTitle}>Check Readings</Text>
          {result.warnings.map((w, idx) => (
            <Text key={idx} style={styles.warningText}>
              • {w}
            </Text>
          ))}
        </View>
      ) : null}

      {/* Tenant Bills Output + Share */}
      <View style={styles.sectionHeaderOuter}>
        <Text style={styles.outerTitle}>Tenant Bills Summary</Text>
      </View>

      {result.unitBills
        .filter((line) => line.isBillableToTenant)
        .map((line) => (
          <View key={line.unitId} style={styles.billCard}>
            <View style={styles.billTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.billTenant}>
                  {line.tenantName || line.unitName}
                </Text>
                <Text style={styles.billUnit}>
                  {line.unitName}
                  {line.zoneName ? ` • ${line.zoneName}` : ''}
                </Text>
                <Text style={styles.billBreakdown}>
                  {line.meterMode === 'fixed_amount'
                    ? 'Fixed charge'
                    : line.remainderUsage > 0
                      ? `${line.baseUsage} + ${line.remainderUsage} shared = ${line.totalUsage} ${result.unitLabel} × ${formatRate(line.effectiveRate)}`
                      : `${line.totalUsage} ${result.unitLabel} × ${formatRate(line.effectiveRate)}`}
                </Text>
              </View>
              <Text style={styles.billAmount}>{formatPeso(line.amountRounded)}</Text>
            </View>
            <View style={styles.billActions}>
              <TouchableOpacity
                style={styles.billActionBtn}
                onPress={() => handleCopyLine(line)}
              >
                <Text style={styles.billActionText}>Copy Text</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.billActionBtn, styles.billActionBtnPrimary]}
                onPress={() => handlePreviewLine(line)}
              >
                <Text style={styles.billActionTextPrimary}>Preview & Share</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}

      {/* Reconciliation Check */}
      <View style={styles.reconcileCard}>
        <Text style={styles.reconcileTitle}>Reconciliation Check</Text>
        <View style={styles.reconcileRow}>
          <Text style={styles.reconcileLabel}>Main Building Bill</Text>
          <Text style={styles.reconcileVal}>{formatPeso(result.mainBillAmount)}</Text>
        </View>
        {result.landlordDeductionAmount > 0 ? (
          <View style={styles.reconcileRow}>
            <Text style={styles.reconcileLabel}>Less Landlady Deduction / Min</Text>
            <Text style={styles.reconcileVal}>-{formatPeso(result.landlordDeductionAmount)}</Text>
          </View>
        ) : null}
        <View style={styles.reconcileRow}>
          <Text style={styles.reconcileLabel}>Net Billable to Tenants</Text>
          <Text style={styles.reconcileVal}>
            {formatPeso(result.mainBillAmount - result.landlordDeductionAmount)}
          </Text>
        </View>
        <View style={styles.reconcileRow}>
          <Text style={styles.reconcileLabel}>
            Computed Tenant Total ({result.totalTenantUsage} {result.unitLabel})
          </Text>
          <Text style={styles.reconcileValBold}>{formatPeso(result.totalTenantBillAmount)}</Text>
        </View>
        {result.vacantOrLandlordUsage > 0 ? (
          <View style={styles.reconcileRow}>
            <Text style={styles.reconcileLabel}>Vacant / Unbilled Usage</Text>
            <Text style={styles.reconcileVal}>
              {result.vacantOrLandlordUsage} {result.unitLabel} (~
              {formatPeso(result.vacantOrLandlordAmount)})
            </Text>
          </View>
        ) : null}
        <View style={styles.reconcileRow}>
          <Text style={styles.reconcileLabel}>Rounding / Unallocated Diff</Text>
          <Text style={styles.reconcileVal}>{formatPeso(result.reconciliationVariance)}</Text>
        </View>
      </View>

      <TouchableOpacity
        style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
        disabled={saving}
        onPress={handleSave}
      >
        <Text style={styles.saveBtnText}>
          {saving ? 'Saving...' : `Save ${formatMonthLabel(draft.billingMonth)} & Update Readings`}
        </Text>
      </TouchableOpacity>

      <PhotoViewerModal uri={viewingPhotoUri} onClose={() => setViewingPhotoUri(null)} />
      <ReceiptPreviewModal
        visible={Boolean(receiptModal)}
        title={receiptModal?.title ?? ''}
        receiptText={receiptModal?.text ?? ''}
        onClose={() => setReceiptModal(null)}
        onCopied={() => showToast('Copied receipt to clipboard')}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: SPACING.md, paddingBottom: 40 },
  toast: {
    backgroundColor: COLORS.primaryDark,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.sm,
  },
  toastText: { color: COLORS.white, fontWeight: '700', textAlign: 'center', fontSize: 13 },
  buildingStrip: { marginBottom: SPACING.sm },
  buildingChip: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    marginRight: SPACING.sm,
  },
  buildingChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  buildingChipText: { fontSize: 13, fontWeight: '700', color: COLORS.textSecondary },
  buildingChipTextActive: { color: COLORS.white },
  controlsCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  monthArrowBtn: {
    width: 36,
    height: 36,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cardMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthArrowText: { fontSize: 22, fontWeight: '700', color: COLORS.text },
  monthTitle: { fontSize: 17, fontWeight: '800', color: COLORS.text },
  utilityTabs: { flexDirection: 'row', gap: SPACING.sm },
  utilityTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.cardMuted,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  utilityTabElectric: { backgroundColor: COLORS.electricSoft, borderColor: COLORS.electric },
  utilityTabWater: { backgroundColor: COLORS.waterSoft, borderColor: COLORS.water },
  utilityTabText: { fontWeight: '700', color: COLORS.textSecondary, fontSize: 14 },
  utilityTabTextActive: { color: COLORS.text },
  sectionCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  rateBadge: {
    backgroundColor: COLORS.electricSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  rateBadgeWater: { backgroundColor: COLORS.waterSoft },
  rateBadgeText: { fontSize: 12, fontWeight: '800', color: COLORS.text },
  twoCol: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.sm },
  fieldCol: { flex: 1 },
  fieldLabel: { fontSize: 12, fontWeight: '600', color: COLORS.textMuted, marginBottom: 4 },
  mainInput: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  netSummaryBox: {
    flex: 1,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    padding: 8,
    justifyContent: 'center',
  },
  netValue: { fontSize: 15, fontWeight: '800', color: COLORS.primaryDark },
  advancedToggle: { paddingTop: 4 },
  advancedToggleText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  advancedPanel: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  subLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, marginBottom: 6 },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: SPACING.sm },
  optionPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  optionPillActive: { backgroundColor: COLORS.primarySoft, borderColor: COLORS.primary },
  optionPillText: { fontSize: 12, color: COLORS.textSecondary, fontWeight: '600' },
  optionPillTextActive: { color: COLORS.primaryDark, fontWeight: '700' },
  sectionHeaderOuter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
    marginTop: SPACING.xs,
  },
  outerTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  linkText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  zoneContainer: {
    borderLeftWidth: 3,
    borderLeftColor: COLORS.primary,
    paddingLeft: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  zoneBanner: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.primaryDark,
    marginBottom: 6,
    letterSpacing: 0.4,
  },
  zoneChildren: { paddingLeft: SPACING.sm },
  warningCard: {
    backgroundColor: COLORS.warningSoft,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  warningTitle: { fontWeight: '800', color: COLORS.warning, marginBottom: 4 },
  warningText: { fontSize: 13, color: COLORS.text, lineHeight: 19 },
  billCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  billTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  billTenant: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  billUnit: { fontSize: 12, color: COLORS.textMuted, marginTop: 2 },
  billBreakdown: { fontSize: 12, color: COLORS.textSecondary, marginTop: 4 },
  billAmount: { fontSize: 19, fontWeight: '800', color: COLORS.primaryDark, marginLeft: SPACING.sm },
  billActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  billActionBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingVertical: 8,
    alignItems: 'center',
  },
  billActionBtnPrimary: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
  },
  billActionText: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  billActionTextPrimary: { fontSize: 12, fontWeight: '700', color: COLORS.primaryDark },
  reconcileCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginTop: SPACING.xs,
    marginBottom: SPACING.md,
  },
  reconcileTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text, marginBottom: SPACING.sm },
  reconcileRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  reconcileLabel: { fontSize: 13, color: COLORS.textSecondary },
  reconcileVal: { fontSize: 13, fontWeight: '600', color: COLORS.text },
  reconcileValBold: { fontSize: 14, fontWeight: '800', color: COLORS.primaryDark },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 15,
    alignItems: 'center',
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: COLORS.white, fontSize: 15, fontWeight: '800' },
  emptyBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  emptyTitle: { fontSize: 18, fontWeight: '700', marginBottom: SPACING.md },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
  },
  primaryBtnText: { color: COLORS.white, fontWeight: '700' },
});
