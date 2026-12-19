import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, ViewStyle } from 'react-native';

import { FontFamily, Palette, Radius } from '@/constants/theme';

interface SecondaryButtonProps {
  label: string;
  onPress: () => void;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  disabled?: boolean;
  muted?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

export function SecondaryButton({
  label,
  onPress,
  leftIcon,
  rightIcon,
  disabled = false,
  muted = false,
  style,
  accessibilityLabel,
}: SecondaryButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        styles.button,
        muted ? styles.muted : styles.card,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        style,
      ]}>
      {leftIcon}
      <Text style={styles.label}>{label}</Text>
      {rightIcon}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  card: {
    backgroundColor: Palette.surfaceCard,
  },
  muted: {
    backgroundColor: Palette.surfaceMuted,
  },
  label: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    lineHeight: 20,
    color: Palette.onSurface,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  disabled: {
    opacity: 0.5,
  },
});
