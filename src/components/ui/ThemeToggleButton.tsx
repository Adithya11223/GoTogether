import { MaterialIcons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Radius, Shadow } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

interface ThemeToggleButtonProps {
  size?: number;
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * 1-tap Moon/Sun quick toggle for Dark Mode placed right in top headers
 * (Explore & Profile) so users never have to dig into Settings.
 */
export function ThemeToggleButton({ size = 40 }: ThemeToggleButtonProps) {
  const { isDark, colors, toggleTheme } = useTheme();
  const rotate = useSharedValue(isDark ? 180 : 0);
  const scale = useSharedValue(1);

  useEffect(() => {
    rotate.set(
      withSpring(isDark ? 180 : 0, {
        duration: 360,
        dampingRatio: 0.78,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [isDark, rotate]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotate.get()}deg` }, { scale: scale.get() }],
  }));

  return (
    <Pressable
      onPress={() => {
        hapticSelection();
        toggleTheme();
      }}
      onPressIn={() => {
        scale.set(
          withTiming(0.86, { duration: 100, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
        );
      }}
      onPressOut={() => {
        scale.set(
          withSpring(1, { duration: 240, dampingRatio: 0.78, reduceMotion: ReduceMotion.System })
        );
      }}
      accessibilityRole="button"
      accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      style={[
        styles.button,
        Shadow.card,
        {
          width: size,
          height: size,
          backgroundColor: colors.surfaceCard,
          borderColor: colors.outlineVariant,
        },
      ]}>
      <Animated.View style={iconStyle}>
        <MaterialIcons
          name={isDark ? 'light-mode' : 'dark-mode'}
          size={20}
          color={isDark ? colors.amberBike : colors.onSurface}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
