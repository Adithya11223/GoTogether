import { MaterialIcons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { FontFamily, Radius } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { hapticSelection } from '@/utils/haptics';

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
  icon?: React.ComponentProps<typeof MaterialIcons>['name'];
  iconColor?: string;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}

/**
 * Flicker-free iOS-style sliding segmented control:
 * - Clamped Reanimated UI-thread pill spring (`dampingRatio: 1, overshootClamping: true`).
 * - Crisp `hapticSelection()` on every change.
 * - Full Light & Dark Mode support via `useTheme()`.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  style,
  compact = false,
}: SegmentedControlProps<T>) {
  const { colors } = useTheme();
  const [containerWidth, setContainerWidth] = useState(0);

  const padding = 4;
  const activeIndex = Math.max(
    0,
    options.findIndex((opt) => opt.id === value)
  );
  const slotWidth =
    containerWidth > 0 ? (containerWidth - padding * 2) / Math.max(1, options.length) : 0;

  const pillX = useSharedValue(0);
  const pillOpacity = useSharedValue(0);

  useEffect(() => {
    if (slotWidth <= 0) return;
    const targetX = padding + activeIndex * slotWidth;
    if (pillOpacity.get() === 0) {
      // First paint: snap cleanly without sweeping from x = 0
      pillX.set(targetX);
      pillOpacity.set(withTiming(1, { duration: 120 }));
    } else {
      pillX.set(
        withSpring(targetX, {
          duration: 240,
          dampingRatio: 1,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        })
      );
    }
  }, [activeIndex, slotWidth, pillX, pillOpacity]);

  const pillStyle = useAnimatedStyle(() => ({
    opacity: pillOpacity.get(),
    width: slotWidth,
    transform: [{ translateX: pillX.get() }],
  }));

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (Math.abs(w - containerWidth) > 0.5) {
      setContainerWidth(w);
    }
  };

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.track,
        {
          backgroundColor: colors.surfaceMuted,
          borderColor: colors.outlineVariant,
          padding,
        },
        style,
      ]}>
      {slotWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.activePill,
            {
              backgroundColor: colors.surfaceCard,
              borderColor: colors.outlineVariant,
            },
            pillStyle,
          ]}
        />
      ) : null}

      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <Pressable
            key={opt.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (opt.id === value) return;
              hapticSelection();
              onChange(opt.id);
            }}
            style={[styles.tab, compact && styles.tabCompact]}>
            {opt.icon ? (
              <MaterialIcons
                name={opt.icon}
                size={compact ? 15 : 16}
                color={
                  opt.iconColor ?? (active ? colors.onSurface : colors.onSurfaceVariant)
                }
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                compact && styles.labelCompact,
                { color: active ? colors.onSurface : colors.onSurfaceVariant },
              ]}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.full,
    borderWidth: 1,
    position: 'relative',
  },
  activePill: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 0,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: Radius.full,
    zIndex: 1,
  },
  tabCompact: {
    paddingVertical: 8,
  },
  label: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
  },
  labelCompact: {
    fontSize: 12,
  },
});
