import React from 'react';
import {
  Modal,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { COLORS, RADIUS, SPACING } from '../theme';

interface ReceiptPreviewModalProps {
  visible: boolean;
  title: string;
  receiptText: string;
  onClose: () => void;
  onCopied?: () => void;
}

export function ReceiptPreviewModal({
  visible,
  title,
  receiptText,
  onClose,
  onCopied,
}: ReceiptPreviewModalProps) {
  const handleCopy = async () => {
    await Clipboard.setStringAsync(receiptText);
    onCopied?.();
  };

  const handleShare = async () => {
    await Share.share({ message: receiptText });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close receipt preview"
            >
              <Text style={styles.closeText}>Done</Text>
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.previewBox}>
            <Text selectable style={styles.monoText} accessibilityLabel="Receipt message preview">
              {receiptText}
            </Text>
          </ScrollView>
          <View style={styles.actions}>
            <TouchableOpacity
              style={styles.btnSecondary}
              onPress={handleCopy}
              accessibilityRole="button"
              accessibilityLabel="Copy receipt message"
            >
              <Text style={styles.btnSecondaryText}>Copy Message</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.btnPrimary}
              onPress={handleShare}
              accessibilityRole="button"
              accessibilityLabel="Share receipt message"
            >
              <Text style={styles.btnPrimaryText}>Share to Messenger / SMS</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.card,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    padding: SPACING.lg,
    maxHeight: '80%',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.text,
  },
  closeText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.primary,
  },
  previewBox: {
    backgroundColor: COLORS.cardMuted,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  monoText: {
    fontSize: 14,
    lineHeight: 22,
    color: COLORS.text,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  btnSecondary: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnSecondaryText: {
    color: COLORS.primary,
    fontWeight: '700',
    fontSize: 14,
  },
  btnPrimary: {
    flex: 1.4,
    backgroundColor: COLORS.primary,
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  btnPrimaryText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 14,
  },
});
