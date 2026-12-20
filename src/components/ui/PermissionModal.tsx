import { MaterialIcons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { getPermissionMeta, type PermissionKey } from '@/services/permissions';

interface PermissionRationaleModalProps {
  permission: PermissionKey | null;
  onAllow: () => void;
  onDismiss: () => void;
}

/**
 * Modern pre-permission sheet explaining why GoTogether needs a device permission
 * right before showing the native OS dialog.
 */
export function PermissionRationaleModal({
  permission,
  onAllow,
  onDismiss,
}: PermissionRationaleModalProps) {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  if (!permission) return null;
  const meta = getPermissionMeta(permission);

  return (
    <Modal
      visible={Boolean(permission)}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={[styles.card, Shadow.nav]}>
          <View style={styles.iconCircle}>
            <MaterialIcons name={meta.icon} size={28} color={Palette.primary} />
          </View>
          <Text style={styles.title}>Allow {meta.title} Access</Text>
          <Text style={styles.body}>{meta.reason}</Text>

          <View style={styles.actions}>
            <PrimaryButton label={`Allow ${meta.title}`} onPress={onAllow} />
            <Pressable onPress={onDismiss} style={styles.secondaryBtn}>
              <Text style={styles.secondaryText}>Not Now</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.pageX,
  },
  card: {
    width: '100%',
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 19,
    color: Palette.onSurface,
    textAlign: 'center',
  },
  body: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  secondaryBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  secondaryText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: Palette.onSurfaceVariant,
  },
});
