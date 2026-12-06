import React from 'react';
import { Image, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { COLORS, RADIUS, SPACING } from '../theme';

interface PhotoViewerModalProps {
  uri: string | null;
  onClose: () => void;
}

export function PhotoViewerModal({ uri, onClose }: PhotoViewerModalProps) {
  return (
    <Modal visible={Boolean(uri)} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.header}>
          <Text style={styles.title}>Meter Reading Photo</Text>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
          >
            <Text style={styles.closeText}>Close</Text>
          </TouchableOpacity>
        </View>
        {uri ? (
          <Image
            source={{ uri }}
            style={styles.fullImage}
            resizeMode="contain"
            accessibilityLabel="Meter reading photo"
          />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.94)',
    padding: SPACING.lg,
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '700',
  },
  closeBtn: {
    backgroundColor: COLORS.card,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
  },
  closeText: {
    color: COLORS.text,
    fontWeight: '700',
  },
  fullImage: {
    width: '100%',
    height: '78%',
    borderRadius: RADIUS.md,
  },
});
