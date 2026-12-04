import React from 'react';
import {
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { OccupancyStatus, UnitMeterMode, ZoneMeterMode } from '../engine/types';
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
  computedAmount?: number | null;
  onChangeDraft: (patch: Partial<MeterDraftEntry>) => void;
  onCapturePhoto: () => void;
  onPickPhoto: () => void;
  onViewPhoto: (uri: string) => void;
  onRemovePhoto: () => void;
  photoUriResolved?: string | null;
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
  computedAmount,
  onChangeDraft,
  onCapturePhoto,
  onPickPhoto,
  onViewPhoto,
  onRemovePhoto,
  photoUriResolved,
}: MeterRowCardProps) {
  const isVacant = occupancyStatus === 'vacant';
  const showSubmeterInputs = meterMode === 'submetered';

  return (
    <View style={[styles.card, isVacant && styles.cardVacant]}>
      <View style={styles.headerRow}>
        <View style={styles.titleBlock}>
          <Text style={[styles.title, isVacant && styles.textMuted]}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        <View style={styles.badgesRow}>
          {isVacant ? (
            <View style={[styles.badge, styles.badgeVacant]}>
              <Text style={styles.badgeVacantText}>VACANT</Text>
            </View>
          ) : null}
          {badgeText ? (
            <View style={[styles.badge, meterMode === 'absorber' ? styles.badgeAbsorber : styles.badgeNormal]}>
              <Text style={styles.badgeText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {showSubmeterInputs ? (
        <>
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
              />
            </View>
            <Text style={styles.arrow}>→</Text>
            <View style={styles.inputBox}>
              <Text style={styles.inputLabel}>Current</Text>
              <TextInput
                style={styles.input}
                keyboardType="decimal-pad"
                placeholder="Enter"
                placeholderTextColor={COLORS.textMuted}
                value={draft.currentReading}
                onChangeText={(text) => onChangeDraft({ currentReading: text })}
              />
            </View>
            <View style={styles.usagePill}>
              <Text style={styles.usageLabel}>Used</Text>
              <Text style={styles.usageValue}>
                {computedBaseUsage !== undefined ? computedBaseUsage : 0} {unitLabel}
              </Text>
            </View>
          </View>

          <View style={styles.photoRow}>
            {photoUriResolved ? (
              <View style={styles.photoPreviewRow}>
                <TouchableOpacity onPress={() => onViewPhoto(photoUriResolved)}>
                  <Image source={{ uri: photoUriResolved }} style={styles.thumbnail} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.smallBtn}
                  onPress={() => onViewPhoto(photoUriResolved)}
                >
                  <Text style={styles.smallBtnText}>View Photo</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.smallBtnDanger} onPress={onRemovePhoto}>
                  <Text style={styles.smallBtnDangerText}>Remove</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.photoButtons}>
                <TouchableOpacity style={styles.photoBtn} onPress={onCapturePhoto}>
                  <Text style={styles.photoBtnText}>📷 Snap Meter</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.photoBtnSecondary} onPress={onPickPhoto}>
                  <Text style={styles.photoBtnSecondaryText}>Gallery</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        </>
      ) : null}

      {meterMode === 'absorber' ? (
        <View style={styles.infoBanner}>
          <Text style={styles.infoText}>
            Auto-calculated remainder:{' '}
            <Text style={styles.bold}>
              {computedBaseUsage !== undefined ? computedBaseUsage : 0} {unitLabel}
            </Text>
          </Text>
        </View>
      ) : null}

      {meterMode === 'fixed_amount' ? (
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
            />
          </View>
        </View>
      ) : null}

      {meterMode === 'none' ? (
        <Text style={styles.noneText}>Not billed for this utility.</Text>
      ) : null}

      {(computedRemainderUsage > 0 || (computedAmount !== undefined && computedAmount !== null)) && (
        <View style={styles.footerRow}>
          <Text style={styles.footerMeta}>
            {computedRemainderUsage > 0
              ? `+ ${computedRemainderUsage} ${unitLabel} shared hallway/common`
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
  cardVacant: {
    backgroundColor: COLORS.vacantBg,
    borderStyle: 'dashed',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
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
  subtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  textMuted: {
    color: COLORS.vacantText,
  },
  badgesRow: {
    flexDirection: 'row',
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
  arrow: {
    fontSize: 16,
    color: COLORS.textMuted,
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
    minWidth: 74,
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
  photoRow: {
    marginTop: SPACING.sm,
  },
  photoButtons: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  photoBtn: {
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
  },
  photoBtnText: {
    color: COLORS.primaryDark,
    fontWeight: '700',
    fontSize: 12,
  },
  photoBtnSecondary: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
  },
  photoBtnSecondaryText: {
    color: COLORS.textSecondary,
    fontWeight: '600',
    fontSize: 12,
  },
  photoPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  thumbnail: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  smallBtn: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.sm,
  },
  smallBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
  },
  smallBtnDanger: {
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  smallBtnDangerText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.danger,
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
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.primaryDark,
  },
});
