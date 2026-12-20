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

import { Palette } from '@/constants/theme';

interface IosScrollViewProps extends ScrollViewProps {
  /** Background color that the soft top & bottom scroll-edge fades blend into. */
  edgeColor?: string;
  /** Height of top soft fade gradient (default 26px). Set 0 to disable. */
  topFadeHeight?: number;
  /** Height of bottom soft fade gradient (default 40px). Set 0 to disable. */
  bottomFadeHeight?: number;
  /** Optional container style around the scroll viewport + edge fades. */
  containerStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

/**
 * Drop-in ScrollView delivering iOS-style top & bottom scroll animation across iOS & Android:
 * - Native rubber-band bounce (`bounces` + `alwaysBounceVertical` + `overScrollMode="always"`).
 * - UI-thread soft translucent top & bottom scroll-edge fades that appear smoothly as you scroll.
 * - Elastic overscroll edge cushion when pulling past the top or bottom boundary (zero JS renders).
 */
export function IosScrollView({
  edgeColor = Palette.surface,
  topFadeHeight = 26,
  bottomFadeHeight = 40,
  containerStyle,
  children,
  ...rest
}: IosScrollViewProps) {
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

  const topFadeStyle = useAnimatedStyle(() => {
    const y = scrollY.get();
    const opacity = clamp(interpolate(y, [2, 24], [0, 1]), 0, 1);
    const stretch = y < 0 ? clamp(1 + Math.abs(y) / 90, 1, 1.55) : 1;
    return {
      opacity,
      transform: [{ scaleY: stretch }],
    };
  });

  const topCushionStyle = useAnimatedStyle(() => {
    const pull = scrollY.get() < 0 ? Math.abs(scrollY.get()) : 0;
    const opacity = clamp(interpolate(pull, [0, 70], [0, 0.35]), 0, 0.35);
    const scaleY = clamp(interpolate(pull, [0, 90], [0.4, 1.35]), 0.4, 1.35);
    return { opacity, transform: [{ scaleY }] };
  });

  const bottomFadeStyle = useAnimatedStyle(() => {
    const maxOffset = Math.max(0, contentHeight.get() - layoutHeight.get());
    if (maxOffset <= 6) {
      return { opacity: 0 };
    }
    const remaining = maxOffset - scrollY.get();
    const opacity = clamp(interpolate(remaining, [2, 26], [0, 1]), 0, 1);
    const over = remaining < 0 ? Math.abs(remaining) : 0;
    const stretch = over > 0 ? clamp(1 + over / 90, 1, 1.55) : 1;
    return {
      opacity,
      transform: [{ scaleY: stretch }],
    };
  });

  const bottomCushionStyle = useAnimatedStyle(() => {
    const maxOffset = Math.max(0, contentHeight.get() - layoutHeight.get());
    const pull = maxOffset > 0 && scrollY.get() > maxOffset ? scrollY.get() - maxOffset : 0;
    const opacity = clamp(interpolate(pull, [0, 70], [0, 0.35]), 0, 0.35);
    const scaleY = clamp(interpolate(pull, [0, 90], [0.4, 1.35]), 0.4, 1.35);
    return { opacity, transform: [{ scaleY }] };
  });

  const transparent = `${edgeColor}00`;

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
        <>
          <Animated.View
            pointerEvents="none"
            style={[styles.topEdge, { height: topFadeHeight }, topFadeStyle]}>
            <LinearGradient
              colors={[edgeColor, transparent]}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.topCushion, topCushionStyle]}>
            <LinearGradient
              colors={[Palette.primary, `${Palette.primary}00`]}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </>
      ) : null}

      {bottomFadeHeight > 0 ? (
        <>
          <Animated.View
            pointerEvents="none"
            style={[styles.bottomEdge, { height: bottomFadeHeight }, bottomFadeStyle]}>
            <LinearGradient
              colors={[transparent, edgeColor]}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.bottomCushion, bottomCushionStyle]}>
            <LinearGradient
              colors={[`${Palette.primary}00`, Palette.primary]}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        </>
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
    transformOrigin: 'top',
    zIndex: 10,
  },
  topCushion: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 18,
    transformOrigin: 'top',
    zIndex: 11,
  },
  bottomEdge: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    transformOrigin: 'bottom',
    zIndex: 10,
  },
  bottomCushion: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 18,
    transformOrigin: 'bottom',
    zIndex: 11,
  },
});
