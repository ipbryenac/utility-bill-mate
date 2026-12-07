import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Droplets,
  Zap,
} from 'lucide-react-native';
import { calculateBillingCycle } from '../engine/billingEngine';
import { buildCalculationInput, findSavedCycle, shiftMonth } from '../engine/networkMapper';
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
import { AnimatedChevron } from '../components/AnimatedChevron';
import { MeterRowCard } from '../components/MeterRowCard';
import { PhotoViewerModal } from '../components/PhotoViewerModal';
import { ReceiptPreviewModal } from '../components/ReceiptPreviewModal';
import { COLORS, RADIUS, SPACING } from '../theme';
import { animateLayout } from '../utils/layoutAnimation';
import type {
  BillingCycleDraft,
  BuildingWorkspace,
  MeterDraftEntry,
  SavedBillingCycleRecord,
} from '../types/app';

const MAX_VISIBLE_UNITS_WITHOUT_ZONE_METER = 1;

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
  savedCycles: SavedBillingCycleRecord[];
  onGoToBuildings: () => void;
  resolvePhotoUri: (relativePath: string | null) => string | null;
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

function MonthPreviewPane({
  month,
  cycle,
  utility,
  side,
}: {
  month: string;
  cycle: SavedBillingCycleRecord | undefined;
  utility: UtilityType;
  side: 'previous' | 'next';
}) {
  const isElectric = utility === 'electric';
  const UtilityIcon = isElectric ? Zap : Droplets;
  const accent = isElectric ? COLORS.electric : COLORS.water;
  const soft = isElectric ? COLORS.electricSoft : COLORS.waterSoft;

  return (
    <View style={styles.previewCard}>
      <View style={[styles.previewUtilityPill, { backgroundColor: soft }]}>
        <UtilityIcon size={13} color={accent} strokeWidth={2.4} />
        <Text style={[styles.previewUtilityText, { color: accent }]}>
          {isElectric ? 'Electric' : 'Water'}
        </Text>
      </View>

      <Text style={styles.previewMonth}>{formatShortMonth(month)}</Text>
      <Text style={styles.previewSideLabel}>{side === 'next' ? 'Next month' : 'Previous month'}</Text>

      {cycle ? (
        <View style={styles.previewStats}>
          <View style={styles.previewStatRow}>
            <Text style={styles.previewStatLabel}>Main bill</Text>
            <Text style={styles.previewStatValue}>{formatPeso(cycle.mainBillAmount)}</Text>
          </View>
          <View style={styles.previewStatRow}>
            <Text style={styles.previewStatLabel}>Usage</Text>
            <Text style={styles.previewStatValue}>
              {cycle.mainTotalUsage} {cycle.result.unitLabel}
            </Text>
          </View>
          <View style={styles.previewStatRow}>
            <Text style={styles.previewStatLabel}>Rate</Text>
            <Text style={styles.previewStatValue}>{formatRate(cycle.effectiveRate)}</Text>
          </View>
          <View style={styles.previewSavedRow}>
            <CircleCheck size={14} color={COLORS.success} strokeWidth={2.6} />
            <Text style={styles.previewSavedText}>Saved month</Text>
          </View>
        </View>
      ) : (
        <View style={styles.previewEmptyBox}>
          <Text style={styles.previewEmptyTitle}>Not saved yet</Text>
          <Text style={styles.previewEmptyText}>Swipe across to start this month.</Text>
        </View>
      )}

      <View style={styles.previewSwipeHint}>
        {side === 'next' ? (
          <ChevronLeft size={14} color={COLORS.textMuted} />
        ) : (
          <ChevronRight size={14} color={COLORS.textMuted} />
        )}
        <Text style={styles.previewSwipeHintText}>
          {side === 'next' ? 'Keep swiping to open next month' : 'Swipe right to go back'}
        </Text>
      </View>
    </View>
  );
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
  savedCycles,
  onGoToBuildings,
  resolvePhotoUri,
}: ComputeScreenProps) {
  const [step, setStep] = useState<ComputeStep>('bill');
  const [showAdvancedRate, setShowAdvancedRate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [viewingPhotoUri, setViewingPhotoUri] = useState<string | null>(null);
  const [receiptModal, setReceiptModal] = useState<{ title: string; text: string } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [swipePreviewMonth, setSwipePreviewMonth] = useState<string | null>(null);
  const [collapsedMeterGroups, setCollapsedMeterGroups] = useState<Record<string, boolean>>({});
  const [expandedFloorOverflow, setExpandedFloorOverflow] = useState<Record<string, boolean>>({});
  const [pagerWidth, setPagerWidth] = useState(0);
  const { width: windowWidth } = useWindowDimensions();
  const pageWidth = pagerWidth || windowWidth;

  const swipeTranslateX = useRef(new Animated.Value(0)).current;
  const pageOpacity = useRef(new Animated.Value(1)).current;
  const swipeActionRef = useRef<(delta: number) => void>(() => {});
  swipeActionRef.current = (delta: number) => {
    onChangeMonth(shiftMonth(draft.billingMonth, delta));
  };

  // The PanResponder is created once, so keep the latest values reachable from it.
  const currentMonthRef = useRef(draft.billingMonth);
  currentMonthRef.current = draft.billingMonth;
  const pageWidthRef = useRef(pageWidth);
  pageWidthRef.current = pageWidth;
  const swipeDirectionRef = useRef(0);

  const hasUnsavedInput =
    !isSavedMonth &&
    (draft.mainBillAmount.trim() !== '' ||
      draft.mainTotalUsage.trim() !== '' ||
      draft.excludedUnitIds.length > 0 ||
      Object.values(draft.unitDrafts).some((entry) => entry.currentReading.trim() !== '') ||
      Object.values(draft.zoneDrafts).some((entry) => entry.currentReading.trim() !== ''));

  const animateToMonth = (delta: number, width: number) => {
    Animated.timing(swipeTranslateX, {
      toValue: delta > 0 ? -width : width,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      swipeActionRef.current(delta);
      swipeTranslateX.setValue(0);
      setSwipePreviewMonth(null);
      pageOpacity.setValue(0);
      Animated.timing(pageOpacity, {
        toValue: 1,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    });
  };

  const resetSwipe = () => {
    swipeDirectionRef.current = 0;
    setSwipePreviewMonth(null);
    Animated.spring(swipeTranslateX, {
      toValue: 0,
      useNativeDriver: true,
      speed: 20,
      bounciness: 5,
    }).start();
  };

  // Called from the once-created PanResponder, so keep the latest closures in refs.
  const commitSwipeRef = useRef<(delta: number, width: number) => void>(() => {});
  commitSwipeRef.current = (delta, width) => {
    if (hasUnsavedInput && Platform.OS !== 'web') {
      resetSwipe();
      Alert.alert(
        'Unsaved values',
        `You entered values for ${formatMonthLabel(
          draft.billingMonth
        )} that are not saved yet. Switch month and discard them?`,
        [
          { text: 'Stay', style: 'cancel' },
          {
            text: 'Switch',
            style: 'destructive',
            onPress: () => animateToMonth(delta, width),
          },
        ]
      );
      return;
    }
    animateToMonth(delta, width);
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_evt, gesture) =>
        Math.abs(gesture.dx) > 20 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
      onMoveShouldSetPanResponder: (_evt, gesture) =>
        Math.abs(gesture.dx) > 20 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_evt, gesture) => {
        const width = pageWidthRef.current || 1;
        const clamped = Math.max(-width, Math.min(width, gesture.dx));
        swipeTranslateX.setValue(clamped);

        const direction = gesture.dx < -24 ? 1 : gesture.dx > 24 ? -1 : 0;
        if (direction !== swipeDirectionRef.current) {
          swipeDirectionRef.current = direction;
          setSwipePreviewMonth(
            direction === 0 ? null : shiftMonth(currentMonthRef.current, direction)
          );
        }
      },
      onPanResponderRelease: (_evt, gesture) => {
        const width = pageWidthRef.current || 1;
        const goNext = gesture.dx < -width * 0.18 || gesture.vx < -0.35;
        const goPrev = gesture.dx > width * 0.18 || gesture.vx > 0.35;
        swipeDirectionRef.current = 0;

        if (goNext || goPrev) {
          commitSwipeRef.current(goNext ? 1 : -1, width);
        } else {
          resetSwipe();
        }
      },
      onPanResponderTerminate: resetSwipe,
    })
  ).current;

  const workspace = workspaces.find((w) => w.building.id === selectedBuildingId) ?? workspaces[0];

  const result = useMemo(() => {
    if (!workspace) return null;
    return calculateBillingCycle(buildCalculationInput(workspace, draft));
  }, [workspace, draft]);

  if (!workspace || !result) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyTitle}>No buildings yet</Text>
        <TouchableOpacity
          style={styles.primaryBtn}
          onPress={onGoToBuildings}
          accessibilityRole="button"
          accessibilityLabel="Add your first building"
        >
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
  const exceededZones = result.zoneSummaries.filter(
    (z) => z.meterMode === 'submetered' && z.explicitChildUsage > z.zoneTotalUsage + 1e-6
  );

  const upperZone = zones.find((z) => /upper/i.test(z.name));
  const isAssignedToZone = (unitId: string, zoneId: string): boolean => {
    const cfgZoneId = configs[unitId]?.zoneId;
    if (cfgZoneId === zoneId) return true;
    const unit = workspace.units.find((u) => u.id === unitId);
    // Keep unzoned "Upper ..." units grouped visually under Upper Floor above Bottom Floor
    return Boolean(
      unit &&
        (!cfgZoneId || !zones.some((z) => z.id === cfgZoneId)) &&
        upperZone?.id === zoneId &&
        /upper/i.test(unit.name)
    );
  };

  const rootUnits = workspace.units.filter(
    (u) =>
      u.occupancyStatus === 'occupied' &&
      !zones.some((z) => isAssignedToZone(u.id, z.id))
  );

  const renderMeterUnitsWithOverflow = (
    units: BuildingWorkspace['units'],
    sectionKey: string,
    defaultAbsorberBadge: 'Shared' | 'Absorber',
    firstItemHasNoDivider = false,
    maxVisible = MAX_VISIBLE_UNITS_WITHOUT_ZONE_METER
  ) => {
    const hasOverflow = units.length > maxVisible;
    const isExpanded = Boolean(expandedFloorOverflow[sectionKey]);
    const visibleUnits = hasOverflow && !isExpanded ? units.slice(0, maxVisible) : units;
    const hiddenCount = units.length - maxVisible;

    return (
      <>
        {visibleUnits.map((unit, idx) => {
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
                    ? defaultAbsorberBadge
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
              excludedFromBill={draft.excludedUnitIds.includes(unit.id)}
              onToggleExcluded={
                unit.occupancyStatus === 'occupied' ? () => toggleUnitExcluded(unit.id) : undefined
              }
              embedded
              isFirstInGroup={firstItemHasNoDivider && idx === 0}
            />
          );
        })}

        {hasOverflow ? (
          <TouchableOpacity
            style={styles.overflowCard}
            onPress={() => {
              animateLayout();
              setExpandedFloorOverflow((prev) => ({
                ...prev,
                [sectionKey]: !isExpanded,
              }));
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isExpanded
                ? `Hide ${hiddenCount} unit${hiddenCount > 1 ? 's' : ''}`
                : `Show ${hiddenCount} ${maxVisible === 0 ? '' : 'more '}unit${hiddenCount > 1 ? 's' : ''}`
            }
            accessibilityState={{ expanded: isExpanded }}
          >
            <Text style={styles.overflowCardText}>
              {isExpanded
                ? `Hide ${hiddenCount} unit${hiddenCount > 1 ? 's' : ''}`
                : `Show ${hiddenCount} ${maxVisible === 0 ? '' : 'more '}unit${hiddenCount > 1 ? 's' : ''}`}
            </Text>
            <AnimatedChevron expanded={isExpanded} color={COLORS.primaryDark} size={16} />
          </TouchableOpacity>
        ) : null}
      </>
    );
  };

  const previousMonthKey = shiftMonth(draft.billingMonth, -1);
  const nextMonthKey = shiftMonth(draft.billingMonth, 1);
  const previousMonthCycle = findSavedCycle(
    savedCycles,
    workspace.building.id,
    draft.utilityType,
    previousMonthKey
  );
  const nextMonthCycle = findSavedCycle(
    savedCycles,
    workspace.building.id,
    draft.utilityType,
    nextMonthKey
  );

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
    if (exceededZones.length > 0) {
      const first = exceededZones[0];
      Alert.alert(
        'Sub-meters Exceed Floor Meter',
        `${first.zoneName}: unit sub-meters (${first.explicitChildUsage} ${result.unitLabel}) exceed the floor meter (${first.zoneTotalUsage} ${result.unitLabel}). Please fix the readings before saving.`
      );
      setStep('meters');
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

  const toggleUnitExcluded = (unitId: string) => {
    const isExcluded = draft.excludedUnitIds.includes(unitId);
    onPatchDraft({
      excludedUnitIds: isExcluded
        ? draft.excludedUnitIds.filter((id) => id !== unitId)
        : [...draft.excludedUnitIds, unitId],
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
                accessibilityRole="tab"
                accessibilityLabel={ws.building.name}
                accessibilityState={{ selected: active }}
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
          <View
            style={styles.monthCompact}
            {...panResponder.panHandlers}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel={`Billing month ${formatMonthLabel(draft.billingMonth)}`}
            accessibilityHint="Swipe left or right, or use increase and decrease, to change month"
            accessibilityValue={{ text: formatMonthLabel(draft.billingMonth) }}
            accessibilityActions={[
              { name: 'increment', label: 'Next month' },
              { name: 'decrement', label: 'Previous month' },
            ]}
            onAccessibilityAction={(event) => {
              const delta = event.nativeEvent.actionName === 'increment' ? 1 : -1;
              commitSwipeRef.current(delta, pageWidthRef.current || 1);
            }}
          >
            {swipePreviewMonth ? (
              <ArrowLeftRight size={14} color={COLORS.primary} strokeWidth={2.4} />
            ) : (
              <CalendarDays size={14} color={COLORS.textSecondary} strokeWidth={2.2} />
            )}
            <Text style={[styles.monthText, swipePreviewMonth && styles.monthTextPreview]}>
              {formatShortMonth(swipePreviewMonth ?? draft.billingMonth)}
            </Text>
          </View>

          <View style={styles.utilitySeg}>
            <TouchableOpacity
              style={[styles.utilBtn, isElectric && styles.utilBtnElectric]}
              onPress={() => onSelectUtility('electric')}
              accessibilityRole="tab"
              accessibilityLabel="Electric utility"
              accessibilityState={{ selected: isElectric }}
            >
              <Zap
                size={14}
                color={isElectric ? COLORS.electric : COLORS.textSecondary}
                strokeWidth={2.4}
              />
              <Text style={[styles.utilText, isElectric && styles.utilTextActive]}>
                Electric
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.utilBtn, !isElectric && styles.utilBtnWater]}
              onPress={() => onSelectUtility('water')}
              accessibilityRole="tab"
              accessibilityLabel="Water utility"
              accessibilityState={{ selected: !isElectric }}
            >
              <Droplets
                size={14}
                color={!isElectric ? COLORS.water : COLORS.textSecondary}
                strokeWidth={2.4}
              />
              <Text style={[styles.utilText, !isElectric && styles.utilTextActive]}>Water</Text>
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
                onPress={() => {
                  animateLayout(180);
                  setStep(key);
                }}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.stepPillText, active && styles.stepPillTextActive]}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      <View
        style={styles.pagerViewport}
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          if (width > 0 && width !== pagerWidth) setPagerWidth(width);
        }}
      >
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.previewPane,
            {
              width: pageWidth,
              left: -pageWidth,
              opacity: swipeTranslateX.interpolate({
                inputRange: [0, pageWidth],
                outputRange: [0.35, 1],
                extrapolate: 'clamp',
              }),
              transform: [
                { translateX: swipeTranslateX },
                {
                  scale: swipeTranslateX.interpolate({
                    inputRange: [0, pageWidth],
                    outputRange: [0.94, 1],
                    extrapolate: 'clamp',
                  }),
                },
              ],
            },
          ]}
        >
          <MonthPreviewPane
            month={previousMonthKey}
            cycle={previousMonthCycle}
            utility={draft.utilityType}
            side="previous"
          />
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[
            styles.previewPane,
            {
              width: pageWidth,
              left: pageWidth,
              opacity: swipeTranslateX.interpolate({
                inputRange: [-pageWidth, 0],
                outputRange: [1, 0.35],
                extrapolate: 'clamp',
              }),
              transform: [
                { translateX: swipeTranslateX },
                {
                  scale: swipeTranslateX.interpolate({
                    inputRange: [-pageWidth, 0],
                    outputRange: [1, 0.94],
                    extrapolate: 'clamp',
                  }),
                },
              ],
            },
          ]}
        >
          <MonthPreviewPane
            month={nextMonthKey}
            cycle={nextMonthCycle}
            utility={draft.utilityType}
            side="next"
          />
        </Animated.View>

        <Animated.View
          style={[
            styles.page,
            { width: pageWidth, opacity: pageOpacity, transform: [{ translateX: swipeTranslateX }] },
          ]}
          {...panResponder.panHandlers}
        >
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.swipeHint}>
              {swipePreviewMonth
                ? `Release to open ${formatShortMonth(swipePreviewMonth)}`
                : 'Swipe the bill area left or right to change month'}
            </Text>
            {toastMessage ? (
              <View style={styles.toast}>
                <Text style={styles.toastText}>{toastMessage}</Text>
              </View>
            ) : null}

            {/* STEP 1: MAIN BILL */}
            {step === 'bill' ? (
              <>
                <View style={styles.sectionCard}>
                  <View style={styles.cardMonthHeader}>
                    <View style={styles.cardMonthPill}>
                      <CalendarDays size={13} color={COLORS.primaryDark} strokeWidth={2.4} />
                      <Text style={styles.cardMonthText}>
                        {formatMonthLabel(draft.billingMonth)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.sectionHeaderRow}>
                    <View style={styles.sectionTitleRow}>
                      {isElectric ? (
                        <Zap size={18} color={COLORS.electric} strokeWidth={2.5} />
                      ) : (
                        <Droplets size={18} color={COLORS.water} strokeWidth={2.5} />
                      )}
                      <Text style={styles.sectionTitle}>
                        Building {isElectric ? 'Electric' : 'Water'} Bill
                      </Text>
                    </View>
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
                    accessibilityLabel="Total building bill in pesos"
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
                    accessibilityLabel={`Total building usage in ${result.unitLabel}`}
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
                        accessibilityLabel="Landlady share or deduction in pesos"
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
                        accessibilityLabel="Water minimum charge in pesos"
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
                        accessibilityLabel={`Manual rate in pesos per ${result.unitLabel}`}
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
                    onPress={() => {
                      animateLayout();
                      setShowAdvancedRate((v) => !v);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Rate, deduction, and remainder options"
                    accessibilityState={{ expanded: showAdvancedRate }}
                  >
                    <Text style={styles.advancedToggleText}>
                      Rate, Deduction & Remainder Options
                    </Text>
                    <AnimatedChevron
                      expanded={showAdvancedRate}
                      size={16}
                      color={COLORS.primary}
                    />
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
                            accessibilityRole="radio"
                            accessibilityLabel={label}
                            accessibilityState={{ selected: draft.rateMode === mode }}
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
                            accessibilityRole="radio"
                            accessibilityLabel={label}
                            accessibilityState={{ selected: draft.ratePrecision === precision }}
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
                            accessibilityRole="radio"
                            accessibilityLabel={`${label} remainder rule`}
                            accessibilityState={{ selected: draft.rootRemainderRule === rule }}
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

                <TouchableOpacity
                  style={styles.nextBtn}
                  onPress={() => setStep('meters')}
                  accessibilityRole="button"
                  accessibilityLabel="Next, enter meter readings"
                >
                  <Text style={styles.nextBtnText}>Next: Enter Meter Readings</Text>
                  <ArrowRight size={16} color={COLORS.white} strokeWidth={2.6} />
                </TouchableOpacity>
              </>
            ) : null}

            {/* STEP 2: METERS & ROOMS */}
            {step === 'meters' ? (
              <>
                <View style={styles.stepHeaderRow}>
                  <Text style={styles.stepHeading}>Meter Readings</Text>
                  <TouchableOpacity
                    onPress={onGoToBuildings}
                    style={styles.linkRow}
                    accessibilityRole="button"
                    accessibilityLabel="Configure rooms"
                  >
                    <Text style={styles.linkText}>Configure Rooms</Text>
                    <ArrowRight size={13} color={COLORS.primary} strokeWidth={2.6} />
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
                  const zoneUnits = workspace.units.filter(
                    (u) => u.occupancyStatus === 'occupied' && isAssignedToZone(u.id, zone.id)
                  );

                  const zoneKey = `zone:${zone.id}`;
                  const zoneUnitsOpen = !collapsedMeterGroups[zoneKey];
                  const zoneExceeded = Boolean(
                    zoneSummary &&
                      zone.meterMode === 'submetered' &&
                      zoneSummary.explicitChildUsage > zoneSummary.zoneTotalUsage + 1e-6
                  );
                  const zoneExcessAmount = zoneSummary
                    ? Number((zoneSummary.explicitChildUsage - zoneSummary.zoneTotalUsage).toFixed(2))
                    : 0;

                  return (
                    <View
                      key={zone.id}
                      style={[styles.floorGroupCard, zoneExceeded && styles.floorGroupCardError]}
                    >
                      <TouchableOpacity
                        style={styles.floorGroupHeader}
                        onPress={() => {
                          animateLayout();
                          setCollapsedMeterGroups((prev) => ({
                            ...prev,
                            [zoneKey]: zoneUnitsOpen,
                          }));
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`${zone.name}, ${zoneUnits.length} units`}
                        accessibilityState={{ expanded: zoneUnitsOpen }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.floorGroupTitle, zoneExceeded && styles.floorGroupTitleError]}>
                            {zone.name}
                          </Text>
                          <Text style={[styles.floorGroupSub, zoneExceeded && styles.floorGroupSubError]}>
                            {zoneExceeded && zoneSummary
                              ? `Sub-meters (${zoneSummary.explicitChildUsage} ${result.unitLabel}) exceed floor meter (${zoneSummary.zoneTotalUsage} ${result.unitLabel})`
                              : zone.meterMode === 'submetered'
                                ? `${zoneSummary?.explicitChildUsage ?? 0} / ${zoneSummary?.zoneTotalUsage ?? 0} ${result.unitLabel} allocated • ${zoneSummary?.remainderUsage ?? 0} ${result.unitLabel} left`
                                : `Absorbs ${zoneSummary?.zoneTotalUsage ?? 0} ${result.unitLabel}`}{' '}
                            • {zoneUnits.length} unit{zoneUnits.length === 1 ? '' : 's'}
                          </Text>
                        </View>
                        <AnimatedChevron
                          expanded={zoneUnitsOpen}
                          color={zoneExceeded ? COLORS.danger : COLORS.primaryDark}
                          size={17}
                        />
                      </TouchableOpacity>

                      {zoneExceeded && zoneSummary ? (
                        <View style={styles.zoneErrorBanner}>
                          <Text style={styles.zoneErrorText}>
                            Unit sub-meters ({zoneSummary.explicitChildUsage} {result.unitLabel}) cannot exceed{' '}
                            {zone.name} ({zoneSummary.zoneTotalUsage} {result.unitLabel}) — over by{' '}
                            {zoneExcessAmount} {result.unitLabel}. Fix readings before saving.
                          </Text>
                        </View>
                      ) : null}

                      {zoneUnitsOpen ? (
                        <View style={styles.floorGroupBody}>
                          {zone.meterMode === 'submetered' ? (
                            <MeterRowCard
                              title={zone.name}
                              subtitle="Floor Meter"
                              badgeText="Zone"
                              meterMode={zone.meterMode}
                              unitLabel={result.unitLabel}
                              draft={zoneDraft}
                              computedBaseUsage={zoneSummary?.zoneTotalUsage ?? 0}
                              allocatedUsage={zoneSummary?.explicitChildUsage ?? 0}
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
                              embedded
                              isFirstInGroup
                            />
                          ) : null}

                          {renderMeterUnitsWithOverflow(
                            zoneUnits,
                            zoneKey,
                            'Shared',
                            zone.meterMode !== 'submetered',
                            zone.meterMode === 'submetered'
                              ? 0
                              : MAX_VISIBLE_UNITS_WITHOUT_ZONE_METER
                          )}
                        </View>
                      ) : null}
                    </View>
                  );
                })}

                {rootUnits.length > 0 ? (
                  <View style={styles.floorGroupCard}>
                    <TouchableOpacity
                      style={styles.floorGroupHeader}
                      onPress={() => {
                        animateLayout();
                        setCollapsedMeterGroups((prev) => ({
                          ...prev,
                          root: !collapsedMeterGroups.root,
                        }));
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Bottom floor group, ${rootUnits.length} units`}
                      accessibilityState={{ expanded: !collapsedMeterGroups.root }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.floorGroupTitle}>
                          {rootUnits.some((u) => /bottom/i.test(u.name))
                            ? 'Bottom Floor'
                            : zones.length > 0
                              ? 'Other Units'
                              : 'Building Units'}
                        </Text>
                        <Text style={styles.floorGroupSub}>
                          {rootUnits.length} unit{rootUnits.length === 1 ? '' : 's'}
                        </Text>
                      </View>
                      <AnimatedChevron
                        expanded={!collapsedMeterGroups.root}
                        color={COLORS.primaryDark}
                        size={17}
                      />
                    </TouchableOpacity>

                    {!collapsedMeterGroups.root ? (
                      <View style={styles.floorGroupBody}>
                        {renderMeterUnitsWithOverflow(rootUnits, 'root', 'Absorber', true)}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <View style={styles.navRow}>
                  <TouchableOpacity
                    style={styles.backBtn}
                    onPress={() => setStep('bill')}
                    accessibilityRole="button"
                    accessibilityLabel="Back to main bill"
                  >
                    <ArrowLeft size={15} color={COLORS.text} strokeWidth={2.6} />
                    <Text style={styles.backBtnText}>Main Bill</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.nextBtn, { flex: 1.5 }]}
                    onPress={() => setStep('summary')}
                    accessibilityRole="button"
                    accessibilityLabel="Next, view bills"
                  >
                    <Text style={styles.nextBtnText}>Next: View Bills</Text>
                    <ArrowRight size={16} color={COLORS.white} strokeWidth={2.6} />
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
                        <CircleCheck size={13} color={COLORS.success} strokeWidth={2.6} />
                        <Text style={styles.savedBadgeText}>Saved</Text>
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
                          accessibilityRole="button"
                          accessibilityLabel={`Copy bill text for ${
                            line.tenantName || line.unitName
                          }`}
                        >
                          <Text style={styles.billActionText}>Copy Text</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.billActionBtn, styles.billActionBtnPrimary]}
                          onPress={() => handlePreviewLine(line)}
                          accessibilityRole="button"
                          accessibilityLabel={`Preview and share bill for ${
                            line.tenantName || line.unitName
                          }`}
                        >
                          <Text style={styles.billActionTextPrimary}>Preview & Share</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}

                {result.unitBills.some((line) => line.excludedFromBill) ? (
                  <View style={styles.excludedCard}>
                    <Text style={styles.excludedCardTitle}>Not billed this month</Text>
                    {result.unitBills
                      .filter((line) => line.excludedFromBill)
                      .map((line) => (
                        <View key={line.unitId} style={styles.excludedRow}>
                          <Text style={styles.excludedRowText}>
                            {line.tenantName || line.unitName} ({line.unitName})
                          </Text>
                          <Text style={styles.excludedRowAmount}>Not yet moved in</Text>
                        </View>
                      ))}
                  </View>
                ) : null}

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
                  <TouchableOpacity
                    style={styles.backBtn}
                    onPress={() => setStep('meters')}
                    accessibilityRole="button"
                    accessibilityLabel="Back to meter readings"
                  >
                    <ArrowLeft size={15} color={COLORS.text} strokeWidth={2.6} />
                    <Text style={styles.backBtnText}>Meters</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.saveBtn, { flex: 1.8 }, saving && styles.saveBtnDisabled]}
                    disabled={saving}
                    onPress={handleSave}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isSavedMonth ? 'Update saved month' : 'Save month and update readings'
                    }
                    accessibilityState={{ disabled: saving, busy: saving }}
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
                    accessibilityRole="button"
                    accessibilityLabel={`Start next month, ${formatShortMonth(
                      shiftMonth(draft.billingMonth, 1)
                    )}`}
                  >
                    <Text style={styles.nextMonthBtnText}>
                      Start Next Month ({formatShortMonth(shiftMonth(draft.billingMonth, 1))})
                    </Text>
                    <ArrowRight size={14} color={COLORS.primaryDark} strokeWidth={2.6} />
                  </TouchableOpacity>
                ) : null}
              </>
            ) : null}
          </ScrollView>
        </Animated.View>
      </View>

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
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 5,
  },
  monthText: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  monthTextPreview: { color: COLORS.primary },
  pagerViewport: {
    flex: 1,
    overflow: 'hidden',
  },
  page: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
  previewPane: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    padding: SPACING.md,
    backgroundColor: COLORS.bg,
  },
  previewCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  previewUtilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  previewUtilityText: { fontSize: 11, fontWeight: '800' },
  previewMonth: { fontSize: 26, fontWeight: '800', color: COLORS.text },
  previewSideLabel: { fontSize: 12, fontWeight: '600', color: COLORS.textMuted, marginTop: -6 },
  previewStats: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    gap: 5,
  },
  previewStatRow: { flexDirection: 'row', justifyContent: 'space-between' },
  previewStatLabel: { fontSize: 12, color: COLORS.textSecondary },
  previewStatValue: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  previewSavedRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  previewSavedText: { fontSize: 12, fontWeight: '700', color: COLORS.success },
  previewEmptyBox: {
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingTop: SPACING.sm,
    gap: 3,
  },
  previewEmptyTitle: { fontSize: 13, fontWeight: '700', color: COLORS.text },
  previewEmptyText: { fontSize: 12, color: COLORS.textMuted },
  previewSwipeHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: SPACING.xs,
  },
  previewSwipeHintText: { fontSize: 11, fontWeight: '600', color: COLORS.textMuted },
  swipeHint: {
    textAlign: 'center',
    fontSize: 11,
    color: COLORS.textMuted,
    marginBottom: SPACING.xs,
  },
  utilitySeg: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
  },
  utilBtn: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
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
  cardMonthHeader: {
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  cardMonthPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  cardMonthText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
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
  advancedToggle: {
    marginTop: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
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
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  rateInline: { fontSize: 12, fontWeight: '700', color: COLORS.primaryDark },
  zoneSection: { marginBottom: SPACING.sm },
  floorGroupCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  floorGroupCardError: {
    borderColor: COLORS.danger,
  },
  floorGroupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  floorGroupTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  floorGroupTitleError: {
    color: COLORS.danger,
  },
  floorGroupSubError: {
    color: COLORS.danger,
    fontWeight: '600',
  },
  zoneErrorBanner: {
    marginTop: SPACING.sm,
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.danger,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs + 2,
  },
  zoneErrorText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.danger,
    lineHeight: 17,
  },
  floorGroupSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  floorGroupBody: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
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
  overflowCard: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.primary,
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    marginBottom: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  overflowCardText: {
    fontSize: 13,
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
  excludedCard: {
    backgroundColor: COLORS.warningSoft,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.warning,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  excludedCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.warning,
    marginBottom: SPACING.xs,
  },
  excludedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
  },
  excludedRowText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    flex: 1,
  },
  excludedRowAmount: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.warning,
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
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 5,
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
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    alignItems: 'center',
  },
  nextBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
  stepHeadingGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  savedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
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
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 4,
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
