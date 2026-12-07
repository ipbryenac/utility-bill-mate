import React from 'react';
import {
  Alert,
  Image,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { OccupancyStatus, UnitMeterMode, ZoneMeterMode } from '../engine/types';
import { ArrowRight, Camera } from 'lucide-react-native';
import { COLORS, RADIUS, SPACING } from '../theme';
import type { MeterDraftEntry } from '../types/app';

interface MeterRowCardProps {
  title: string;
  subtitle?: string | null;
  badgeText?: string;
  occupancyStatus?: OccupancyStatus;
  meterMode: UnitMeterMode | ZoneMeterMode;
  unitLabel: 'kWh' | 'm³';
  draft: MeterDraftEntry;
  computedBaseUsage?: number;
  computedRemainderUsage?: number;
  allocatedUsage?: number;
  computedAmount?: number | null;
  onChangeDraft: (patch: Partial<MeterDraftEntry>) => void;
  onCapturePhoto: () => void;
  onPickPhoto: () => void;
  onViewPhoto: (uri: string) => void;
  onRemovePhoto: () => void;
  photoUriResolved?: string | null;
  excludedFromBill?: boolean;
  onToggleExcluded?: () => void;
  embedded?: boolean;
  isFirstInGroup?: boolean;
}

export function MeterRowCard({
  title,
  subtitle,
  badgeText,
  occupancyStatus = 'occupied',
  meterMode,
  unitLabel,
  draft,
  computedBaseUsage,
  computedRemainderUsage = 0,
  allocatedUsage,
  computedAmount,
  onChangeDraft,
  onCapturePhoto,
  onPickPhoto,
  onViewPhoto,
  onRemovePhoto,
  photoUriResolved,
  excludedFromBill = false,
  onToggleExcluded,
  embedded = false,
  isFirstInGroup = false,
}: MeterRowCardProps) {
  const isVacant = occupancyStatus === 'vacant';
  const isExcluded = excludedFromBill;
  const showSubmeterInputs = meterMode === 'submetered';

  const openPhotoMenu = () => {
    if (photoUriResolved) {
      Alert.alert('Meter Photo', 'Manage attached meter photo:', [
        { text: 'View Photo', onPress: () => onViewPhoto(photoUriResolved) },
        { text: 'Retake (Camera)', onPress: onCapturePhoto },
        { text: 'Replace (Gallery)', onPress: onPickPhoto },
        { text: 'Remove', style: 'destructive', onPress: onRemovePhoto },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    Alert.alert('Attach Meter Photo', `Add reading proof for ${title}:`, [
      { text: 'Take Photo (Camera)', onPress: onCapturePhoto },
      { text: 'Choose from Gallery', onPress: onPickPhoto },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return (
    <View
      style={[
        embedded ? styles.embeddedRow : styles.card,
        embedded && isFirstInGroup && styles.embeddedRowFirst,
        isVacant && styles.cardVacant,
        isExcluded && styles.cardExcluded,
      ]}
    >
      <View style={[styles.headerRow, embedded && styles.headerRowCompact]}>
        <View style={styles.titleBlock}>
          <Text style={[styles.title, isVacant && styles.textMuted]} numberOfLines={1}>
            {title}
            {subtitle ? <Text style={styles.subtitleInline}> • {subtitle}</Text> : null}
          </Text>
        </View>

        <View style={styles.rightHeader}>
          {isExcluded ? (
            <View style={[styles.badge, styles.badgeExcluded]}>
              <Text style={styles.badgeExcludedText}>NOT BILLED</Text>
            </View>
          ) : isVacant ? (
            <View style={[styles.badge, styles.badgeVacant]}>
              <Text style={styles.badgeVacantText}>VACANT</Text>
            </View>
          ) : badgeText ? (
            <View
              style={[
                styles.badge,
                meterMode === 'absorber' ? styles.badgeAbsorber : styles.badgeNormal,
              ]}
            >
              <Text style={styles.badgeText}>{badgeText}</Text>
            </View>
          ) : null}

          {showSubmeterInputs ? (
            <TouchableOpacity
              style={styles.camBtn}
              onPress={openPhotoMenu}
              accessibilityRole="button"
              accessibilityLabel={
                photoUriResolved
                  ? `Manage meter photo for ${title}`
                  : `Attach meter photo for ${title}`
              }
              accessibilityHint="Opens options to take, choose, view, or remove a photo"
            >
              {photoUriResolved ? (
                <Image source={{ uri: photoUriResolved }} style={styles.camThumb} />
              ) : (
                <Camera size={18} color={COLORS.primary} strokeWidth={2.2} />
              )}
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {showSubmeterInputs && !isExcluded ? (
        <View style={styles.inputsRow}>
          <View style={styles.inputBox}>
            <Text style={styles.inputLabel}>Previous</Text>
            <TextInput
              style={styles.input}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={COLORS.textMuted}
              value={draft.previousReading}
              onChangeText={(text) => onChangeDraft({ previousReading: text })}
              accessibilityLabel={`${title} previous meter reading`}
            />
          </View>
          <View style={styles.arrowIcon}>
            <ArrowRight size={15} color={COLORS.textMuted} strokeWidth={2.4} />
          </View>
          <View style={styles.inputBox}>
            <Text style={styles.inputLabel}>Current</Text>
            <TextInput
              style={[styles.input, styles.inputCurrent]}
              keyboardType="decimal-pad"
              placeholder="Enter"
              placeholderTextColor={COLORS.textMuted}
              value={draft.currentReading}
              onChangeText={(text) => onChangeDraft({ currentReading: text })}
              accessibilityLabel={`${title} current meter reading`}
            />
          </View>
          <View
            style={[
              styles.usagePill,
              allocatedUsage !== undefined && styles.usagePillWide,
              allocatedUsage !== undefined &&
                allocatedUsage > (computedBaseUsage ?? 0) + 1e-6 &&
                styles.usagePillError,
            ]}
          >
            <Text style={styles.usageLabel}>
              {allocatedUsage !== undefined ? 'Used / Alloc' : 'Used'}
            </Text>
            <Text
              style={[
                styles.usageValue,
                allocatedUsage !== undefined &&
                  allocatedUsage > (computedBaseUsage ?? 0) + 1e-6 &&
                  styles.usageValueError,
              ]}
            >
              {allocatedUsage !== undefined
                ? `${computedBaseUsage ?? 0}/${allocatedUsage} ${unitLabel}`
                : `${computedBaseUsage !== undefined ? computedBaseUsage : 0} ${unitLabel}`}
            </Text>
            {allocatedUsage !== undefined ? (
              <Text
                style={[
                  styles.usageSubValue,
                  allocatedUsage > (computedBaseUsage ?? 0) + 1e-6 && styles.usageValueError,
                ]}
                numberOfLines={1}
              >
                {allocatedUsage > (computedBaseUsage ?? 0) + 1e-6
                  ? `${Number((allocatedUsage - (computedBaseUsage ?? 0)).toFixed(2))} over`
                  : `${Number(((computedBaseUsage ?? 0) - allocatedUsage).toFixed(2))} left`}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {showSubmeterInputs &&
      !isExcluded &&
      allocatedUsage !== undefined &&
      allocatedUsage <= (computedBaseUsage ?? 0) + 1e-6 ? (
        <View style={styles.allocBar}>
          <Text style={styles.allocBarText}>
            <Text style={styles.bold}>
              {allocatedUsage} {unitLabel}
            </Text>{' '}
            allocated,{' '}
            <Text style={styles.bold}>
              {Number(((computedBaseUsage ?? 0) - allocatedUsage).toFixed(2))} {unitLabel}
            </Text>{' '}
            left
            {(computedBaseUsage ?? 0) - allocatedUsage > 1e-6
              ? ' (divided among floor units)'
              : ''}
          </Text>
        </View>
      ) : null}

      {meterMode === 'absorber' && !isExcluded ? (
        <View style={styles.infoBanner}>
          <Text style={styles.infoText}>
            Auto-calculated share:{' '}
            <Text style={styles.bold}>
              {computedBaseUsage !== undefined ? computedBaseUsage : 0} {unitLabel}
            </Text>
          </Text>
        </View>
      ) : null}

      {meterMode === 'fixed_amount' && !isExcluded ? (
        <View style={styles.inputsRow}>
          <View style={styles.inputBox}>
            <Text style={styles.inputLabel}>Fixed Charge (₱)</Text>
            <TextInput
              style={styles.input}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={COLORS.textMuted}
              value={draft.fixedAmount}
              onChangeText={(text) => onChangeDraft({ fixedAmount: text })}
              accessibilityLabel={`${title} fixed charge in pesos`}
            />
          </View>
        </View>
      ) : null}

      {meterMode === 'none' ? (
        <Text style={styles.noneText}>Not billed for this utility.</Text>
      ) : null}

      {isExcluded ? (
        <View style={styles.excludedBanner}>
          <Text style={styles.excludedText}>
            Not included in this bill. Previous reading{' '}
            <Text style={styles.bold}>{draft.previousReading || '—'}</Text> kept for next month.
          </Text>
        </View>
      ) : null}

      {!embedded &&
        !isExcluded &&
        (computedRemainderUsage > 0 ||
          (computedAmount !== undefined && computedAmount !== null)) && (
          <View style={styles.footerRow}>
            <Text style={styles.footerMeta}>
              {computedRemainderUsage > 0
                ? `+ ${computedRemainderUsage} ${unitLabel} shared hallway`
                : ''}
            </Text>
            {computedAmount !== undefined && computedAmount !== null ? (
              <Text style={styles.amountDue}>
                {isVacant ? 'Vacant: ' : ''}₱
                {computedAmount.toLocaleString('en-PH', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </Text>
            ) : null}
          </View>
        )}

      {embedded &&
      ((!isExcluded &&
        (computedRemainderUsage > 0 ||
          (computedAmount !== undefined && computedAmount !== null))) ||
        onToggleExcluded) ? (
        <View style={styles.compactMetaRow}>
          {onToggleExcluded ? (
            <View style={styles.compactToggleWrap}>
              <Switch
                value={!isExcluded}
                onValueChange={onToggleExcluded}
                trackColor={{ false: COLORS.borderStrong, true: COLORS.primarySoft }}
                thumbColor={isExcluded ? COLORS.textMuted : COLORS.primary}
                style={styles.compactSwitch}
                accessibilityRole="switch"
                accessibilityLabel={`Include ${title} in this bill`}
                accessibilityState={{ checked: !isExcluded }}
              />
              <Text style={styles.compactToggleLabel}>
                {isExcluded ? 'Excluded' : 'Include'}
              </Text>
            </View>
          ) : (
            <Text style={styles.footerMeta}>
              {!isExcluded && computedRemainderUsage > 0
                ? `+ ${computedRemainderUsage} ${unitLabel} shared`
                : ''}
            </Text>
          )}
          <View style={styles.compactRightMeta}>
            {!isExcluded && onToggleExcluded && computedRemainderUsage > 0 ? (
              <Text style={styles.compactSharedText}>
                +{computedRemainderUsage} {unitLabel} shared
              </Text>
            ) : null}
            {!isExcluded && computedAmount !== undefined && computedAmount !== null ? (
              <Text style={styles.amountDue}>
                {isVacant ? 'Vacant: ' : ''}₱
                {computedAmount.toLocaleString('en-PH', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {!embedded && onToggleExcluded ? (
        <View style={styles.toggleRow}>
          <Text style={styles.toggleLabel}>Include in this bill</Text>
          <Switch
            value={!isExcluded}
            onValueChange={onToggleExcluded}
            trackColor={{ false: COLORS.borderStrong, true: COLORS.primarySoft }}
            thumbColor={isExcluded ? COLORS.textMuted : COLORS.primary}
            accessibilityRole="switch"
            accessibilityLabel={`Include ${title} in this bill`}
            accessibilityState={{ checked: !isExcluded }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.md,
    marginBottom: SPACING.sm,
  },
  embeddedRow: {
    paddingTop: 10,
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  embeddedRowFirst: {
    paddingTop: 0,
    marginTop: 0,
    borderTopWidth: 0,
  },
  headerRowCompact: {
    marginBottom: 6,
  },
  compactMetaRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.xs,
  },
  compactToggleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  compactSwitch: {
    transform: [{ scale: 0.82 }],
  },
  compactToggleLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  compactRightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  compactSharedText: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  cardVacant: {
    backgroundColor: COLORS.vacantBg,
    borderStyle: 'dashed',
  },
  cardExcluded: {
    backgroundColor: COLORS.warningSoft,
    borderStyle: 'dashed',
    borderColor: COLORS.warning,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  titleBlock: {
    flex: 1,
    paddingRight: SPACING.sm,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  subtitleInline: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  textMuted: {
    color: COLORS.vacantText,
  },
  rightHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
  },
  badgeNormal: {
    backgroundColor: COLORS.primarySoft,
  },
  badgeAbsorber: {
    backgroundColor: COLORS.electricSoft,
  },
  badgeVacant: {
    backgroundColor: COLORS.border,
  },
  badgeExcluded: {
    backgroundColor: COLORS.warningSoft,
    borderWidth: 1,
    borderColor: COLORS.warning,
  },
  badgeExcludedText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.warning,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.text,
  },
  badgeVacantText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.vacantText,
  },
  camBtn: {
    width: 34,
    height: 34,
    borderRadius: RADIUS.sm,
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  camThumb: {
    width: '100%',
    height: '100%',
  },
  inputsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
  },
  inputBox: {
    flex: 1,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginBottom: 4,
  },
  input: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.text,
  },
  inputCurrent: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.primary,
  },
  arrowIcon: {
    paddingBottom: 10,
  },
  usagePill: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignItems: 'center',
    minWidth: 72,
  },
  usagePillWide: {
    minWidth: 92,
    paddingHorizontal: 8,
  },
  usagePillError: {
    backgroundColor: COLORS.dangerSoft,
    borderColor: COLORS.danger,
  },
  usageLabel: {
    fontSize: 10,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  usageValue: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  usageValueError: {
    color: COLORS.danger,
  },
  usageSubValue: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  allocBar: {
    marginTop: SPACING.xs + 2,
    backgroundColor: COLORS.cardMuted,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
  },
  allocBarText: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  infoBanner: {
    backgroundColor: COLORS.cardMuted,
    borderRadius: RADIUS.sm,
    padding: SPACING.sm,
  },
  infoText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  bold: {
    fontWeight: '700',
    color: COLORS.text,
  },
  noneText: {
    fontSize: 13,
    color: COLORS.textMuted,
    fontStyle: 'italic',
  },
  footerRow: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerMeta: {
    fontSize: 12,
    color: COLORS.textSecondary,
    flex: 1,
  },
  amountDue: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
  excludedBanner: {
    backgroundColor: COLORS.card,
    borderRadius: RADIUS.sm,
    padding: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  excludedText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  toggleRow: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  toggleLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
