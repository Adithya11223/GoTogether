import { MaterialIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { subscribeToConversations } from '@/services/chat';
import { hapticLight, hapticSelection } from '@/utils/haptics';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

const TAB_CONFIG: Record<
  string,
  { label: string; icon: React.ComponentProps<typeof MaterialIcons>['name'] }
> = {
  index: { label: 'Explore', icon: 'explore' },
  trips: { label: 'Trips', icon: 'route' },
  publish: { label: 'Publish', icon: 'add' },
  chat: { label: 'Chat', icon: 'chat-bubble-outline' },
  profile: { label: 'Profile', icon: 'person-outline' },
};

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

interface TabItemLayout {
  x: number;
  width: number;
}

export function BottomTabBar({ state, emitter, navigateToTab, insets }: TabBarProps) {
  const { user } = useAuth();
  const { colors } = useTheme();
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [layouts, setLayouts] = useState<Record<string, TabItemLayout>>({});

  // Sliding pill position & width (UI-thread Reanimated spring)
  const pillX = useSharedValue(0);
  const pillW = useSharedValue(0);
  const pillVisible = useSharedValue(0);
  const publishScale = useSharedValue(1);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToConversations(
      user.uid,
      (list) => {
        const total = list.reduce((sum, conv) => sum + (conv.unreadBy?.[user.uid] ?? 0), 0);
        setUnreadChatCount(total);
      },
      () => {}
    );
    return unsub;
  }, [user]);

  const activeRoute = state.routes[state.index];
  const activeLayout = activeRoute ? layouts[activeRoute.key] : undefined;

  useEffect(() => {
    if (!activeLayout || activeRoute?.name === 'publish') {
      pillVisible.set(withTiming(0, { duration: 120, easing: EASE_OUT }));
      return;
    }
    if (pillVisible.get() === 0) {
      // First paint: snap silently without sweeping from x=0
      pillX.set(activeLayout.x);
      pillW.set(activeLayout.width);
      pillVisible.set(withTiming(1, { duration: 140, easing: EASE_OUT }));
    } else {
      pillX.set(
        withSpring(activeLayout.x, {
          duration: 260,
          dampingRatio: 1,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        })
      );
      pillW.set(
        withSpring(activeLayout.width, {
          duration: 260,
          dampingRatio: 1,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        })
      );
    }
  }, [activeLayout, activeRoute?.name, pillX, pillW, pillVisible]);

  const pillAnimatedStyle = useAnimatedStyle(() => ({
    opacity: pillVisible.get(),
    width: pillW.get(),
    transform: [{ translateX: pillX.get() }],
  }));

  const publishAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: publishScale.get() }],
  }));

  const recordLayout = (routeKey: string) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    setLayouts((prev) => {
      const existing = prev[routeKey];
      if (existing && Math.abs(existing.x - x) < 0.5 && Math.abs(existing.width - width) < 0.5) {
        return prev;
      }
      return { ...prev, [routeKey]: { x, width } };
    });
  };

  return (
    <View style={[styles.outer, { bottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
      <View
        style={[
          styles.bar,
          Shadow.nav,
          { backgroundColor: colors.surfaceCard, borderColor: colors.outlineVariant },
        ]}>
        {/* Sliding spring pill indicator behind the active tab */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.slidingPill,
            { backgroundColor: colors.primaryContainer },
            pillAnimatedStyle,
          ]}
        />

        {state.routes.map((route, index) => {
          const isFocused = state.index === index;
          const config = TAB_CONFIG[route.name] ?? { label: route.name, icon: 'circle' as const };
          const isPublish = route.name === 'publish';

          const onPress = () => {
            const event = emitter.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              if (isPublish) {
                hapticLight();
              } else {
                hapticSelection();
              }
              navigateToTab(route.key);
            }
          };

          if (isPublish) {
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                onPressIn={() => {
                  publishScale.set(
                    withTiming(0.88, {
                      duration: 110,
                      easing: EASE_OUT,
                      reduceMotion: ReduceMotion.System,
                    })
                  );
                }}
                onPressOut={() => {
                  publishScale.set(
                    withSpring(1, {
                      duration: 220,
                      dampingRatio: 0.9,
                      overshootClamping: true,
                      reduceMotion: ReduceMotion.System,
                    })
                  );
                }}
                accessibilityRole="button"
                accessibilityLabel="Publish a ride"
                style={styles.publishSlot}>
                <Animated.View
                  style={[
                    styles.publishButton,
                    Shadow.cta,
                    { backgroundColor: colors.primary },
                    publishAnimatedStyle,
                  ]}>
                  <MaterialIcons name="add" size={24} color={colors.onPrimary} />
                </Animated.View>
              </Pressable>
            );
          }

          return (
            <TabButton
              key={route.key}
              isFocused={isFocused}
              label={config.label}
              icon={config.icon}
              badgeCount={route.name === 'chat' && user ? unreadChatCount : 0}
              onLayout={recordLayout(route.key)}
              onPress={onPress}
            />
          );
        })}
      </View>
    </View>
  );
}

function TabButton({
  isFocused,
  label,
  icon,
  badgeCount,
  onLayout,
  onPress,
}: {
  isFocused: boolean;
  label: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  badgeCount: number;
  onLayout: (e: LayoutChangeEvent) => void;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const iconScale = useSharedValue(1);
  const pressScale = useSharedValue(1);

  useEffect(() => {
    if (isFocused) {
      iconScale.set(
        withSequence(
          withTiming(1.08, { duration: 95, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
          withSpring(1, {
            duration: 200,
            dampingRatio: 1,
            overshootClamping: true,
            reduceMotion: ReduceMotion.System,
          })
        )
      );
    }
  }, [isFocused, iconScale]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.get() }],
  }));

  const pressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.get() }],
  }));

  return (
    <Pressable
      onLayout={onLayout}
      onPress={onPress}
      onPressIn={() => {
        pressScale.set(
          withTiming(0.93, { duration: 95, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
        );
      }}
      onPressOut={() => {
        pressScale.set(
          withSpring(1, { duration: 240, dampingRatio: 0.85, reduceMotion: ReduceMotion.System })
        );
      }}
      accessibilityRole="tab"
      accessibilityState={isFocused ? { selected: true } : {}}
      accessibilityLabel={label}
      style={styles.tabItem}>
      <Animated.View style={[styles.tabInner, pressStyle]}>
        <Animated.View style={[styles.iconWrap, iconStyle]}>
          <MaterialIcons
            name={icon}
            size={20}
            color={isFocused ? colors.onPrimaryContainer : colors.onSurfaceVariant}
          />
          {badgeCount > 0 ? (
            <View
              style={[
                styles.badge,
                { backgroundColor: colors.error, borderColor: colors.surfaceCard },
              ]}>
              <Text style={[styles.badgeText, { color: colors.onError }]}>
                {badgeCount > 9 ? '9+' : badgeCount}
              </Text>
            </View>
          ) : null}
        </Animated.View>
        <Text
          style={[
            styles.tabLabel,
            { color: isFocused ? colors.onPrimaryContainer : colors.onSurfaceVariant },
          ]}
          numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: {
    position: 'absolute',
    left: Spacing.pageX,
    right: Spacing.pageX,
    alignItems: 'center',
  },
  bar: {
    width: '100%',
    maxWidth: 440,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
    padding: 6,
    borderRadius: Radius.full,
    borderWidth: 1,
    position: 'relative',
  },
  slidingPill: {
    position: 'absolute',
    top: 6,
    bottom: 6,
    left: 0,
    borderRadius: Radius.full,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: Radius.full,
  },
  tabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  iconWrap: {
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  badgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    lineHeight: 11,
  },
  tabLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    lineHeight: 14,
  },
  publishSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  publishButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
