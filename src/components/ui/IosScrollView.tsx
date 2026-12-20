import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import {
  StyleSheet,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  clamp,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';

import { useTheme } from '@/providers/ThemeProvider';

interface IosScrollViewProps extends ScrollViewProps {
  /** Background color that the soft top & bottom scroll-edge fades blend into. */
  edgeColor?: string;
  /** Height of top soft fade gradient (default 22px). Set 0 to disable. */
  topFadeHeight?: number;
  /** Height of bottom soft fade gradient (default 34px). Set 0 to disable. */
  bottomFadeHeight?: number;
  /** Optional container style around the scroll viewport + edge fades. */
  containerStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Flicker-free ScrollView with iOS-style rubber-band bounce & soft edge fades:
 * - Pure `opacity` transitions on fixed-height gradients (no `scaleY`/`transformOrigin`
 *   clipping or GPU glitches on Android).
 * - Driven strictly on the UI thread via `useAnimatedScrollHandler`.
 */
export function IosScrollView({
  edgeColor,
  topFadeHeight = 22,
  bottomFadeHeight = 34,
  containerStyle,
  children,
  ...rest
}: IosScrollViewProps) {
  const { colors } = useTheme();
  const resolvedEdgeColor = edgeColor ?? colors.surface;
  const scrollY = useSharedValue(0);
  const contentHeight = useSharedValue(0);
  const layoutHeight = useSharedValue(0);

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollY.set(event.contentOffset.y);
      contentHeight.set(event.contentSize.height);
      layoutHeight.set(event.layoutMeasurement.height);
    },
  });

  const topFadeStyle = useAnimatedStyle(() => ({
    opacity: clamp(interpolate(scrollY.get(), [4, 24], [0, 1]), 0, 1),
  }));

  const bottomFadeStyle = useAnimatedStyle(() => {
    const maxOffset = Math.max(0, contentHeight.get() - layoutHeight.get());
    if (maxOffset <= 8) {
      return { opacity: 0 };
    }
    const remaining = maxOffset - scrollY.get();
    return {
      opacity: clamp(interpolate(remaining, [4, 28], [0, 1]), 0, 1),
    };
  });

  const transparent = `${resolvedEdgeColor}00`;

  return (
    <View style={[styles.wrap, containerStyle]}>
      <Animated.ScrollView
        bounces
        alwaysBounceVertical
        overScrollMode="always"
        scrollEventThrottle={16}
        onScroll={scrollHandler}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={(_, h) => {
          contentHeight.set(h);
        }}
        onLayout={(e) => {
          layoutHeight.set(e.nativeEvent.layout.height);
        }}
        {...rest}>
        {children}
      </Animated.ScrollView>

      {topFadeHeight > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.topEdge, { height: topFadeHeight }, topFadeStyle]}>
          <LinearGradient
            colors={[resolvedEdgeColor, transparent]}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}

      {bottomFadeHeight > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.bottomEdge, { height: bottomFadeHeight }, bottomFadeStyle]}>
          <LinearGradient
            colors={[transparent, resolvedEdgeColor]}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    position: 'relative',
  },
  topEdge: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  bottomEdge: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
});
