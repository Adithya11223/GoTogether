import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, ViewStyle } from 'react-native';

import { FontFamily, Radius } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';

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
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: muted ? colors.surfaceMuted : colors.surfaceCard,
          borderColor: colors.outlineVariant,
        },
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        style,
      ]}>
      {leftIcon}
      <Text style={[styles.label, { color: colors.onSurface }]}>{label}</Text>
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
  },
  label: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.985 }],
  },
  disabled: {
    opacity: 0.5,
  },
});
