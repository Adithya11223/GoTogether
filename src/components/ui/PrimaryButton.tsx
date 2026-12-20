import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { FontFamily, Radius, Shadow } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { hapticLight } from '@/utils/haptics';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export function PrimaryButton({
  label,
  onPress,
  leftIcon,
  rightIcon,
  disabled = false,
  loading = false,
  style,
  accessibilityLabel,
}: PrimaryButtonProps) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
    opacity: opacity.get(),
  }));

  return (
    <Animated.View style={[style, animatedStyle]}>
      <Pressable
        onPress={onPress}
        disabled={isDisabled}
        onPressIn={() => {
          if (isDisabled) return;
          hapticLight();
          scale.set(
            withTiming(0.965, {
              duration: 110,
              easing: EASE_OUT,
              reduceMotion: ReduceMotion.System,
            })
          );
          opacity.set(withTiming(0.92, { duration: 110, easing: EASE_OUT }));
        }}
        onPressOut={() => {
          scale.set(
            withSpring(1, {
              duration: 240,
              dampingRatio: 0.78,
              reduceMotion: ReduceMotion.System,
            })
          );
          opacity.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
        }}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        style={[
          styles.button,
          Shadow.cta,
          { backgroundColor: colors.primary },
          isDisabled && styles.disabled,
        ]}>
        {loading ? (
          <ActivityIndicator color={colors.onPrimary} size="small" />
        ) : (
          <>
            {leftIcon}
            <Text style={[styles.label, { color: colors.onPrimary }]}>{label}</Text>
            {rightIcon}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: Radius.full,
  },
  label: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    lineHeight: 20,
  },
  disabled: {
    opacity: 0.55,
  },
});
