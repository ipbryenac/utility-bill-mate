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
  SavedBillingCycleRecord,
} from '../types/app';

type ComputeStep = 'bill' | 'meters' | 'summary';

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
  onCaptureMeterPhoto: (
    target: { kind: 'zone' | 'unit'; id: string },
    source: 'camera' | 'gallery'
  ) => void;
  onSaveCycle: (
    draft: BillingCycleDraft,
    result: ReturnType<typeof calculateBillingCycle>
  ) => Promise<void>;
  isSavedMonth: boolean;
  previousCycle: SavedBillingCycleRecord | null;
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

function formatShortMonth(yyyyMm: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yyyyMm.trim());
  if (!match) return yyyyMm;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  if (Number.isNaN(date.getTime())) return yyyyMm;
  return date.toLocaleString('en-US', { month: 'short', year: 'numeric' });
}

function formatBillLineBreakdown(line: UnitBillLine, unitLabel: 'kWh' | 'm³'): string {
  if (line.meterMode === 'fixed_amount') {
    return 'Fixed charge';
  }
  const usagePart =
    line.remainderUsage > 0
      ? `${line.baseUsage} + ${line.remainderUsage} shared = ${line.totalUsage} ${unitLabel}`
      : `${line.totalUsage} ${unitLabel} × ${formatRate(line.effectiveRate)}`;
  const adjustments: string[] = [];
  if ((line.minimumCreditAmount ?? 0) > 0) {
    adjustments.push(`− ${formatPeso(line.minimumCreditAmount ?? 0)} min`);
  }
  if ((line.minimumShareAmount ?? 0) > 0) {
    adjustments.push(`+ ${formatPeso(line.minimumShareAmount ?? 0)} min share`);
  }
  return adjustments.length > 0 ? `${usagePart} ${adjustments.join(' ')}` : usagePart;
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
  isSavedMonth,
  previousCycle,
  onGoToBuildings,
  resolvePhotoUri,
}: ComputeScreenProps) {
  const [step, setStep] = useState<ComputeStep>('bill');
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
      Alert.alert(
        'Enter Bill Details',
        'Please enter the monthly utility bill amount in Step 1 before saving.'
      );
      setStep('bill');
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
  const showDeductionField =
    !isElectric ||
    showAdvancedRate ||
    (Number(draft.landlordDeductionAmount) || 0) > 0;
  const showWaterMinimumField =
    !isElectric ||
    showAdvancedRate ||
    (Number(draft.waterMinimumCharge) || 0) > 0;

  return (
    <View style={styles.root}>
      {/* Compact Sticky Context Controls */}
      <View style={styles.stickyControls}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.buildingRow}
        >
          {workspaces.map((ws) => {
            const active = ws.building.id === workspace.building.id;
            return (
              <TouchableOpacity
                key={ws.building.id}
                style={[styles.buildingChip, active && styles.buildingChipActive]}
                onPress={() => onSelectBuilding(ws.building.id)}
              >
                <Text
                  style={[styles.buildingChipText, active && styles.buildingChipTextActive]}
                >
                  {ws.building.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <View style={styles.periodUtilityBar}>
          <View style={styles.monthCompact}>
            <TouchableOpacity
              style={styles.monthBtn}
              onPress={() => onChangeMonth(shiftMonth(draft.billingMonth, -1))}
            >
              <Text style={styles.monthBtnText}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.monthText}>{formatShortMonth(draft.billingMonth)}</Text>
            <TouchableOpacity
              style={styles.monthBtn}
              onPress={() => onChangeMonth(shiftMonth(draft.billingMonth, 1))}
            >
              <Text style={styles.monthBtnText}>›</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.utilitySeg}>
            <TouchableOpacity
              style={[styles.utilBtn, isElectric && styles.utilBtnElectric]}
              onPress={() => onSelectUtility('electric')}
            >
              <Text style={[styles.utilText, isElectric && styles.utilTextActive]}>
                ⚡ Electric
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.utilBtn, !isElectric && styles.utilBtnWater]}
              onPress={() => onSelectUtility('water')}
            >
              <Text style={[styles.utilText, !isElectric && styles.utilTextActive]}>
                💧 Water
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 3-Step Segmented Tabs */}
        <View style={styles.stepperRow}>
          {(
            [
              ['bill', '1. Main Bill'],
              ['meters', '2. Meters'],
              ['summary', '3. Bills'],
            ] as Array<[ComputeStep, string]>
          ).map(([key, label]) => {
            const active = step === key;
            return (
              <TouchableOpacity
                key={key}
                style={[styles.stepPill, active && styles.stepPillActive]}
                onPress={() => setStep(key)}
              >
                <Text style={[styles.stepPillText, active && styles.stepPillTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
      >
        {toastMessage ? (
          <View style={styles.toast}>
            <Text style={styles.toastText}>{toastMessage}</Text>
          </View>
        ) : null}

        {/* STEP 1: MAIN BILL */}
        {step === 'bill' ? (
          <>
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>
                  {isElectric ? '⚡ Building Electric Bill' : '💧 Building Water Bill'}
                </Text>
                <View style={[styles.rateBadge, !isElectric && styles.rateBadgeWater]}>
                  <Text style={styles.rateBadgeText}>
                    {formatRate(result.effectiveRate)} / {result.unitLabel}
                  </Text>
                </View>
              </View>

              {previousCycle ? (
                <View style={styles.prevRefBar}>
                  <Text style={styles.prevRefText}>
                    Previous ({formatShortMonth(previousCycle.billingMonth)}):{' '}
                    {formatPeso(previousCycle.mainBillAmount)} • {previousCycle.mainTotalUsage}{' '}
                    {result.unitLabel} • {formatRate(previousCycle.effectiveRate)}/
                    {result.unitLabel}
                  </Text>
                </View>
              ) : null}

              <Text style={styles.fieldLabel}>Total Building Bill (₱)</Text>
              <TextInput
                style={styles.bigInput}
                keyboardType="decimal-pad"
                placeholder={previousCycle ? `e.g. ${previousCycle.mainBillAmount}` : '0.00'}
                placeholderTextColor={COLORS.textMuted}
                value={draft.mainBillAmount}
                onChangeText={(val) => onPatchDraft({ mainBillAmount: val })}
              />

              <Text style={[styles.fieldLabel, { marginTop: SPACING.md }]}>
                Total Building Usage ({result.unitLabel})
              </Text>
              <TextInput
                style={styles.bigInput}
                keyboardType="decimal-pad"
                placeholder={previousCycle ? `e.g. ${previousCycle.mainTotalUsage}` : '0'}
                placeholderTextColor={COLORS.textMuted}
                value={draft.mainTotalUsage}
                onChangeText={(val) => onPatchDraft({ mainTotalUsage: val })}
              />

              {showDeductionField ? (
                <View style={{ marginTop: SPACING.md }}>
                  <Text style={styles.fieldLabel}>
                    {isElectric
                      ? 'Landlady Deduction (₱)'
                      : 'Landlady Share / Deduction (₱)'}
                  </Text>
                  <TextInput
                    style={styles.bigInput}
                    keyboardType="decimal-pad"
                    placeholder={
                      previousCycle ? String(previousCycle.landlordDeductionAmount) : '0'
                    }
                    placeholderTextColor={COLORS.textMuted}
                    value={draft.landlordDeductionAmount}
                    onChangeText={(val) => onPatchDraft({ landlordDeductionAmount: val })}
                  />
                </View>
              ) : null}

              {showWaterMinimumField ? (
                <View style={{ marginTop: SPACING.md }}>
                  <Text style={styles.fieldLabel}>Water Minimum Charge (₱)</Text>
                  <TextInput
                    style={styles.bigInput}
                    keyboardType="decimal-pad"
                    placeholder={
                      previousCycle ? String(previousCycle.waterMinimumCharge ?? 0) : '0'
                    }
                    placeholderTextColor={COLORS.textMuted}
                    value={draft.waterMinimumCharge}
                    onChangeText={(val) => onPatchDraft({ waterMinimumCharge: val })}
                  />
                </View>
              ) : null}

              {draft.rateMode === 'manual_rate' ? (
                <View style={{ marginTop: SPACING.md }}>
                  <Text style={styles.fieldLabel}>Manual Rate (₱ / {result.unitLabel})</Text>
                  <TextInput
                    style={styles.bigInput}
                    keyboardType="decimal-pad"
                    placeholder={
                      previousCycle ? `e.g. ${previousCycle.effectiveRate}` : '0.0000'
                    }
                    placeholderTextColor={COLORS.textMuted}
                    value={draft.manualRate}
                    onChangeText={(val) => onPatchDraft({ manualRate: val })}
                  />
                </View>
              ) : null}

              <View style={styles.netRow}>
                <Text style={styles.netLabel}>Net Billable to Tenants</Text>
                <Text style={styles.netValue}>{formatPeso(result.netVariableBillAmount)}</Text>
              </View>
              {(result.waterMinimumCharge ?? 0) > 0 ? (
                <Text style={styles.minSplitHint}>
                  Min {formatPeso(result.waterMinimumCharge ?? 0)}: Landlady pays{' '}
                  {formatPeso(
                    Math.min(result.waterMinimumCharge ?? 0, result.landlordDeductionAmount)
                  )}{' '}
                  • Tenants split{' '}
                  {formatPeso(
                    Math.max(
                      0,
                      (result.waterMinimumCharge ?? 0) - result.landlordDeductionAmount
                    )
                  )}
                </Text>
              ) : null}

              <TouchableOpacity
                style={styles.advancedToggle}
                onPress={() => setShowAdvancedRate((v) => !v)}
              >
                <Text style={styles.advancedToggleText}>
                  {showAdvancedRate
                    ? 'Hide Rate & Deduction Options ▲'
                    : 'Rate, Deduction & Remainder Options ▼'}
                </Text>
              </TouchableOpacity>

              {showAdvancedRate ? (
                <View style={styles.advancedPanel}>
                  <Text style={styles.subLabel}>Rate Calculation Method</Text>
                  <View style={styles.pillWrap}>
                    {(
                      [
                        ['derived_from_gross_bill', 'Gross Bill ÷ Main Total'],
                        ['derived_from_net_bill', 'Net Bill ÷ Main Total'],
                        ['derived_from_billed_usage', 'Net Bill ÷ Billed Sum'],
                        ['manual_rate', 'Manual Rate'],
                      ] as Array<[RateMode, string]>
                    ).map(([mode, label]) => (
                      <TouchableOpacity
                        key={mode}
                        style={[
                          styles.optionPill,
                          draft.rateMode === mode && styles.optionPillActive,
                        ]}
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
                        [
                          'truncate_4',
                          previousCycle
                            ? `4 Decimals (${previousCycle.effectiveRate.toFixed(4)})`
                            : '4 Decimals (Truncated)',
                        ],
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

                  <Text style={styles.subLabel}>Unallocated Remainder (Root)</Text>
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

            <TouchableOpacity style={styles.nextBtn} onPress={() => setStep('meters')}>
              <Text style={styles.nextBtnText}>Next: Enter Meter Readings →</Text>
            </TouchableOpacity>
          </>
        ) : null}

        {/* STEP 2: METERS & ROOMS */}
        {step === 'meters' ? (
          <>
            <View style={styles.stepHeaderRow}>
              <Text style={styles.stepHeading}>Meter Readings</Text>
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
                <View key={zone.id} style={styles.zoneSection}>
                  <View style={styles.zoneHeaderPill}>
                    <Text style={styles.zoneHeaderText}>
                      {zone.name} •{' '}
                      {zone.meterMode === 'submetered'
                        ? `Hallway remainder: ${zoneSummary?.remainderUsage ?? 0} ${result.unitLabel}`
                        : `Absorbs ${zoneSummary?.zoneTotalUsage ?? 0} ${result.unitLabel}`}
                    </Text>
                  </View>

                  {zone.meterMode === 'submetered' ? (
                    <MeterRowCard
                      title={zone.name}
                      subtitle="Floor Meter"
                      badgeText="Zone"
                      meterMode={zone.meterMode}
                      unitLabel={result.unitLabel}
                      draft={zoneDraft}
                      computedBaseUsage={zoneSummary?.zoneTotalUsage ?? 0}
                      photoUriResolved={resolvePhotoUri(zoneDraft.photoUri)}
                      onChangeDraft={(patch) => onPatchZoneDraft(zone.id, patch)}
                      onCapturePhoto={() =>
                        onCaptureMeterPhoto({ kind: 'zone', id: zone.id }, 'camera')
                      }
                      onPickPhoto={() =>
                        onCaptureMeterPhoto({ kind: 'zone', id: zone.id }, 'gallery')
                      }
                      onViewPhoto={(uri) => setViewingPhotoUri(uri)}
                      onRemovePhoto={() => onPatchZoneDraft(zone.id, { photoUri: null })}
                    />
                  ) : null}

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
                        subtitle={unit.tenantName}
                        badgeText={
                          cfg?.meterMode === 'submetered'
                            ? 'Sub-meter'
                            : cfg?.meterMode === 'absorber'
                              ? 'Shared'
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
                  subtitle={unit.tenantName}
                  badgeText={
                    cfg?.meterMode === 'absorber'
                      ? 'Absorber'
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

            <View style={styles.navRow}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('bill')}>
                <Text style={styles.backBtnText}>← Main Bill</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.nextBtn, { flex: 1.5 }]}
                onPress={() => setStep('summary')}
              >
                <Text style={styles.nextBtnText}>Next: View Bills →</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}

        {/* STEP 3: TENANT BILLS, RECONCILIATION & SAVE */}
        {step === 'summary' ? (
          <>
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

            <View style={styles.stepHeaderRow}>
              <View style={styles.stepHeadingGroup}>
                <Text style={styles.stepHeading}>Tenant Bills</Text>
                {isSavedMonth ? (
                  <View style={styles.savedBadge}>
                    <Text style={styles.savedBadgeText}>✓ Saved</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.rateInline}>
                Rate: {formatRate(result.effectiveRate)}/{result.unitLabel}
              </Text>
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
                        {formatBillLineBreakdown(line, result.unitLabel)}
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

            <View style={styles.reconcileCard}>
              <Text style={styles.reconcileTitle}>Reconciliation Check</Text>
              <View style={styles.reconcileRow}>
                <Text style={styles.reconcileLabel}>Main Building Bill</Text>
                <Text style={styles.reconcileVal}>{formatPeso(result.mainBillAmount)}</Text>
              </View>
              {result.landlordDeductionAmount > 0 ? (
                <View style={styles.reconcileRow}>
                  <Text style={styles.reconcileLabel}>Less Landlady Share / Deduction</Text>
                  <Text style={styles.reconcileVal}>
                    -{formatPeso(result.landlordDeductionAmount)}
                  </Text>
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
                  Computed Total ({result.totalTenantUsage} {result.unitLabel})
                </Text>
                <Text style={styles.reconcileValBold}>
                  {formatPeso(result.totalTenantBillAmount)}
                </Text>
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
                <Text style={styles.reconcileVal}>
                  {formatPeso(result.reconciliationVariance)}
                </Text>
              </View>
            </View>

            <View style={styles.navRow}>
              <TouchableOpacity style={styles.backBtn} onPress={() => setStep('meters')}>
                <Text style={styles.backBtnText}>← Meters</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, { flex: 1.8 }, saving && styles.saveBtnDisabled]}
                disabled={saving}
                onPress={handleSave}
              >
                <Text style={styles.saveBtnText}>
                  {saving
                    ? 'Saving...'
                    : isSavedMonth
                      ? 'Update Saved Month'
                      : 'Save Month & Update Readings'}
                </Text>
              </TouchableOpacity>
            </View>
            {isSavedMonth ? (
              <TouchableOpacity
                style={styles.nextMonthBtn}
                onPress={() => {
                  onChangeMonth(shiftMonth(draft.billingMonth, 1));
                  setStep('bill');
                }}
              >
                <Text style={styles.nextMonthBtnText}>
                  Start Next Month ({formatShortMonth(shiftMonth(draft.billingMonth, 1))}) →
                </Text>
              </TouchableOpacity>
            ) : null}
          </>
        ) : null}
      </ScrollView>

      <PhotoViewerModal uri={viewingPhotoUri} onClose={() => setViewingPhotoUri(null)} />
      <ReceiptPreviewModal
        visible={Boolean(receiptModal)}
        title={receiptModal?.title ?? ''}
        receiptText={receiptModal?.text ?? ''}
        onClose={() => setReceiptModal(null)}
        onCopied={() => showToast('Copied receipt to clipboard')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  stickyControls: {
    backgroundColor: COLORS.card,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  buildingRow: { paddingBottom: SPACING.xs },
  buildingChip: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    marginRight: SPACING.sm,
  },
  buildingChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  buildingChipText: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  buildingChipTextActive: { color: COLORS.white },
  periodUtilityBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginTop: 4,
    marginBottom: SPACING.sm,
  },
  monthCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.cardMuted,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  monthBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthBtnText: { fontSize: 18, fontWeight: '800', color: COLORS.text },
  monthText: { fontSize: 13, fontWeight: '800', color: COLORS.text, paddingHorizontal: 4 },
  utilitySeg: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
  },
  utilBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
  },
  utilBtnElectric: { backgroundColor: COLORS.electricSoft, borderColor: COLORS.electric },
  utilBtnWater: { backgroundColor: COLORS.waterSoft, borderColor: COLORS.water },
  utilText: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary },
  utilTextActive: { color: COLORS.text },
  stepperRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.cardMuted,
    borderRadius: RADIUS.sm,
    padding: 3,
    gap: 4,
  },
  stepPill: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 6,
    alignItems: 'center',
  },
  stepPillActive: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  stepPillText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  stepPillTextActive: { color: COLORS.primaryDark },
  scroll: { flex: 1 },
  content: { padding: SPACING.md, paddingBottom: 36 },
  toast: {
    backgroundColor: COLORS.primaryDark,
    padding: SPACING.sm,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.sm,
  },
  toastText: { color: COLORS.white, fontWeight: '700', textAlign: 'center', fontSize: 13 },
  sectionCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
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
  prevRefBar: {
    backgroundColor: COLORS.cardMuted,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: SPACING.md,
  },
  prevRefText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: COLORS.textSecondary, marginBottom: 6 },
  bigInput: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.text,
  },
  netRow: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  netLabel: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary },
  netValue: { fontSize: 16, fontWeight: '800', color: COLORS.primaryDark },
  minSplitHint: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 6,
  },
  advancedToggle: { marginTop: SPACING.md },
  advancedToggleText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  advancedPanel: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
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
  stepHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  stepHeading: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  linkText: { fontSize: 13, fontWeight: '700', color: COLORS.primary },
  rateInline: { fontSize: 12, fontWeight: '700', color: COLORS.primaryDark },
  zoneSection: { marginBottom: SPACING.sm },
  zoneHeaderPill: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.sm,
    marginBottom: SPACING.xs,
  },
  zoneHeaderText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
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
  billAmount: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.primaryDark,
    marginLeft: SPACING.sm,
  },
  billActions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  billActionBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingVertical: 9,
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
  navRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  backBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  backBtnText: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  nextBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  nextBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  stepHeadingGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  savedBadge: {
    backgroundColor: COLORS.successSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  savedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.success,
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  nextMonthBtn: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  nextMonthBtnText: {
    color: COLORS.primaryDark,
    fontSize: 13,
    fontWeight: '700',
  },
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
