import { MaterialIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { subscribeToConversations } from '@/services/chat';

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

export function BottomTabBar({ state, emitter, navigateToTab, insets }: TabBarProps) {
  const { user } = useAuth();
  const [unreadChatCount, setUnreadChatCount] = useState(0);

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

  return (
    <View style={[styles.outer, { bottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
      <View style={[styles.bar, Shadow.nav]}>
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
              navigateToTab(route.key);
            }
          };

          if (isPublish) {
            return (
              <Pressable
                key={route.key}
                onPress={onPress}
                accessibilityRole="button"
                accessibilityLabel="Publish a ride"
                style={styles.publishSlot}>
                <View style={[styles.publishButton, Shadow.cta]}>
                  <MaterialIcons name="add" size={24} color={Palette.onPrimary} />
                </View>
              </Pressable>
            );
          }

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={config.label}
              style={[styles.tabItem, isFocused && styles.tabItemActive]}>
              <View style={styles.iconWrap}>
                <MaterialIcons
                  name={config.icon}
                  size={20}
                  color={isFocused ? Palette.onPrimaryContainer : Palette.onSurfaceVariant}
                />
                {route.name === 'chat' && user && unreadChatCount > 0 ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {unreadChatCount > 9 ? '9+' : unreadChatCount}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                style={[styles.tabLabel, isFocused && styles.tabLabelActive]}
                numberOfLines={1}>
                {config.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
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
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: Radius.full,
  },
  tabItemActive: {
    backgroundColor: Palette.primaryContainer,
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
    backgroundColor: Palette.error,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: Palette.surfaceCard,
  },
  badgeText: {
    fontFamily: FontFamily.bold,
    fontSize: 9,
    lineHeight: 11,
    color: Palette.onError,
  },
  tabLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    lineHeight: 14,
    color: Palette.onSurfaceVariant,
  },
  tabLabelActive: {
    color: Palette.onPrimaryContainer,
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
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
