import { MaterialIcons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';

interface GoTogetherLoaderProps {
  /** Short friendly message such as "Finding rides near you..." */
  label?: string;
  /** Optional secondary line */
  sublabel?: string;
  /** `full` centers in the screen; `inline` fits compactly inside a card */
  variant?: 'full' | 'inline';
  /** Match the context of the screen */
  icon?: 'car' | 'bike' | 'route';
  style?: StyleProp<ViewStyle>;
}

/**
 * Signature GoTogether animated route loader:
 * A tiny car/bike glides smoothly along a highway track between Origin and Destination pins
 * with a pulsing pickup halo — replacing generic spinning circles across the app.
 */
export function GoTogetherLoader({
  label = 'Loading...',
  sublabel,
  variant = 'full',
  icon = 'car',
  style,
}: GoTogetherLoaderProps) {
  const [travel] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const glideLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(travel, {
          toValue: 1,
          duration: 1450,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(travel, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 950,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 500,
          useNativeDriver: true,
        }),
      ])
    );

    glideLoop.start();
    pulseLoop.start();

    return () => {
      glideLoop.stop();
      pulseLoop.stop();
    };
  }, [travel, pulse]);

  const trackWidth = variant === 'inline' ? 116 : 168;
  const vehicleX = travel.interpolate({
    inputRange: [0, 1],
    outputRange: [0, trackWidth - 26],
  });
  const vehicleScale = travel.interpolate({
    inputRange: [0, 0.12, 0.88, 1],
    outputRange: [0.82, 1.05, 1.05, 0.82],
  });
  const haloScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.9],
  });
  const haloOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 0],
  });

  const iconName =
    icon === 'bike'
      ? 'two-wheeler'
      : icon === 'route'
        ? 'navigation'
        : 'directions-car';
  const accent = icon === 'bike' ? Palette.amberBike : Palette.primary;
  const accentBg = icon === 'bike' ? Palette.amberContainer : Palette.primaryContainer;

  return (
    <View
      style={[
        variant === 'full' ? styles.fullWrap : styles.inlineWrap,
        style,
      ]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}>
      <View style={variant === 'full' ? [styles.fullCard, Shadow.card] : styles.inlineInner}>
        {/* Animated Origin → Vehicle → Destination Track */}
        <View style={[styles.track, { width: trackWidth }]}>
          <View style={styles.roadLine} />
          <View style={[styles.dashOverlay, { width: trackWidth - 24 }]}>
            {Array.from({ length: variant === 'inline' ? 5 : 7 }).map((_, idx) => (
              <View key={idx} style={styles.dash} />
            ))}
          </View>

          {/* Origin pin with pulsing halo */}
          <View style={styles.originPinWrap}>
            <Animated.View
              style={[
                styles.pulseHalo,
                {
                  backgroundColor: accent,
                  transform: [{ scale: haloScale }],
                  opacity: haloOpacity,
                },
              ]}
            />
            <View style={[styles.originDot, { backgroundColor: accent }]} />
          </View>

          {/* Moving vehicle badge */}
          <Animated.View
            style={[
              styles.vehiclePill,
              {
                backgroundColor: accentBg,
                borderColor: accent,
                transform: [{ translateX: vehicleX }, { scale: vehicleScale }],
              },
            ]}>
            <MaterialIcons
              name={iconName}
              size={variant === 'inline' ? 12 : 14}
              color={icon === 'bike' ? Palette.onAmberContainer : Palette.primary}
            />
          </Animated.View>

          {/* Destination pin */}
          <View style={styles.destPin}>
            <MaterialIcons name="location-on" size={variant === 'inline' ? 14 : 16} color={Palette.mintHighlight} />
          </View>
        </View>

        <Text style={variant === 'inline' ? styles.inlineLabel : styles.fullLabel}>
          {label}
        </Text>
        {variant === 'full' && sublabel ? (
          <Text style={styles.sublabel}>{sublabel}</Text>
        ) : null}
      </View>
    </View>
  );
}

interface SkeletonCardsProps {
  count?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Soft pulsing skeleton placeholder cards for list tabs (Trips, Chat, Search Results, Notifications).
 */
export function SkeletonCardList({ count = 3, style }: SkeletonCardsProps) {
  const [opacity] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.95,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <View style={[styles.skelList, style]}>
      {Array.from({ length: count }).map((_, idx) => (
        <Animated.View key={idx} style={[styles.skelCard, Shadow.card, { opacity }]}>
          <View style={styles.skelTopRow}>
            <View style={styles.skelAvatar} />
            <View style={styles.skelLines}>
              <View style={[styles.skelBar, { width: idx % 2 === 0 ? '68%' : '56%' }]} />
              <View style={[styles.skelBarSm, { width: '42%' }]} />
            </View>
            <View style={styles.skelPill} />
          </View>
          <View style={[styles.skelBarSm, { width: '88%' }]} />
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fullWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.pageX,
  },
  fullCard: {
    alignItems: 'center',
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.xl,
    gap: Spacing.sm,
    minWidth: 232,
  },
  inlineWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
  },
  inlineInner: {
    alignItems: 'center',
    gap: 6,
  },
  track: {
    height: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    position: 'relative',
    marginBottom: 2,
  },
  roadLine: {
    position: 'absolute',
    left: 10,
    right: 12,
    height: 2,
    backgroundColor: Palette.outlineVariant,
    borderRadius: 1,
  },
  dashOverlay: {
    position: 'absolute',
    left: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dash: {
    width: 6,
    height: 2,
    borderRadius: 1,
    backgroundColor: Palette.outline,
  },
  originPinWrap: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  pulseHalo: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  originDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: Palette.surfaceCard,
  },
  vehiclePill: {
    position: 'absolute',
    left: 0,
    width: 26,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  destPin: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  fullLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: Palette.onSurface,
    textAlign: 'center',
  },
  inlineLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  sublabel: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  skelList: {
    gap: Spacing.md,
  },
  skelCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  skelTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  skelAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Palette.surfaceMuted,
  },
  skelLines: {
    flex: 1,
    gap: 6,
  },
  skelBar: {
    height: 12,
    borderRadius: 6,
    backgroundColor: Palette.surfaceMuted,
  },
  skelBarSm: {
    height: 9,
    borderRadius: 5,
    backgroundColor: Palette.surfaceMuted,
  },
  skelPill: {
    width: 48,
    height: 20,
    borderRadius: 10,
    backgroundColor: Palette.surfaceMuted,
  },
});
