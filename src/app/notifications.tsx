import { MaterialIcons } from '@expo/vector-icons';
import { formatDistanceToNow } from 'date-fns';
import { Href, router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import {
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToNotifications,
} from '@/services/notifications';
import type { AppNotification } from '@/types/models';

function getVisuals(type: string, category: AppNotification['category']) {
  if (type === 'ride_cancelled' || type === 'booking_cancelled' || type === 'booking_rejected') {
    return {
      icon: 'cancel' as const,
      bg: Palette.errorContainer,
      color: Palette.error,
    };
  }
  if (type === 'otp_verified' || type === 'booking_confirmed' || type === 'ride_completed') {
    return {
      icon: 'check-circle' as const,
      bg: Palette.successContainer,
      color: Palette.onSuccessContainer,
    };
  }
  if (category === 'reviews') {
    return {
      icon: 'star' as const,
      bg: Palette.amberContainer,
      color: Palette.onAmberContainer,
    };
  }
  if (type === 'incoming_call') {
    return {
      icon: 'call' as const,
      bg: Palette.successContainer,
      color: Palette.onSuccessContainer,
    };
  }
  if (category === 'chat') {
    return {
      icon: 'chat-bubble' as const,
      bg: Palette.primaryContainer,
      color: Palette.onPrimaryContainer,
    };
  }
  return {
    icon: 'notifications' as const,
    bg: Palette.primaryContainer,
    color: Palette.onPrimaryContainer,
  };
}

export default function NotificationsScreen() {
  const { user } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [filter, setFilter] = useState<'all' | 'trips' | 'alerts'>('all');
  const [isLoading, setIsLoading] = useState(Boolean(user));
  const [markingAll, setMarkingAll] = useState(false);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToNotifications(
      user.uid,
      (list) => {
        setItems(list);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );
    return unsub;
  }, [user]);

  const unreadCount = items.filter((n) => !n.isRead).length;

  const handleMarkAllRead = async () => {
    if (!user || unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead(user.uid);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to mark notifications read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const handleOpenNotification = async (item: AppNotification) => {
    if (!item.isRead) {
      markNotificationRead(item.id).catch(() => {});
    }
    if (item.targetRoute) {
      router.push({
        pathname: item.targetRoute as Href['toString'] extends never ? never : string,
        params: item.targetParams,
      } as Href);
    }
  };

  const visibleItems =
    filter === 'all'
      ? items
      : filter === 'trips'
        ? items.filter((item) => item.category === 'trips' || item.category === 'reviews')
        : items.filter((item) => item.category === 'alerts' || item.category === 'chat');

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Notifications"
        subtitle={
          unreadCount > 0 ? `${unreadCount} unread updates` : 'Live booking & ride updates'
        }
        rightElement={
          user && unreadCount > 0 ? (
            <Pressable
              disabled={markingAll}
              onPress={handleMarkAllRead}
              style={styles.markAllBtn}>
              <Text style={styles.markAllText}>
                {markingAll ? 'Updating...' : 'Mark all read'}
              </Text>
            </Pressable>
          ) : undefined
        }
      />

      {user ? (
        <View style={styles.tabsWrap}>
          <View style={styles.tabsBar}>
            {(['all', 'trips', 'alerts'] as const).map((tab) => {
              const active = filter === tab;
              return (
                <Pressable
                  key={tab}
                  onPress={() => setFilter(tab)}
                  style={[styles.tabBtn, active && styles.tabBtnActive]}>
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {tab === 'all' ? 'All' : tab === 'trips' ? 'Trips' : 'Alerts'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {!user ? (
          <View style={[styles.emptyCard, Shadow.card]}>
            <View style={styles.emptyIcon}>
              <MaterialIcons name="notifications-none" size={26} color={Palette.primary} />
            </View>
            <Text style={styles.emptyTitle}>Sign in to see updates</Text>
            <Text style={styles.emptyDesc}>
              Booking confirmations, OTP alerts, and published ride activity appear here.
            </Text>
          </View>
        ) : isLoading ? (
          <View style={[styles.emptyCard, Shadow.card]}>
            <ActivityIndicator size="large" color={Palette.primary} />
          </View>
        ) : visibleItems.length === 0 ? (
          <View style={[styles.emptyCard, Shadow.card]}>
            <View style={styles.emptyIcon}>
              <MaterialIcons name="notifications-none" size={26} color={Palette.primary} />
            </View>
            <Text style={styles.emptyTitle}>You&apos;re all caught up</Text>
            <Text style={styles.emptyDesc}>
              When you book a seat, verify an OTP, or publish a ride, live updates appear here.
            </Text>
          </View>
        ) : (
          visibleItems.map((item) => {
            const visual = getVisuals(item.type, item.category);
            return (
              <Pressable
                key={item.id}
                onPress={() => handleOpenNotification(item)}
                style={[styles.itemCard, Shadow.card, !item.isRead && styles.itemCardUnread]}>
                <View style={[styles.itemIcon, { backgroundColor: visual.bg }]}>
                  <MaterialIcons name={visual.icon} size={20} color={visual.color} />
                </View>
                <View style={styles.itemBody}>
                  <View style={styles.rowBetween}>
                    <View style={styles.titleRow}>
                      {!item.isRead ? <View style={styles.unreadDot} /> : null}
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                    </View>
                    <Text style={styles.timeText}>
                      {formatDistanceToNow(new Date(item.createdAt), { addSuffix: true })}
                    </Text>
                  </View>
                  <Text style={styles.itemDesc}>{item.body}</Text>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  markAllBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  markAllText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  tabsWrap: { paddingHorizontal: Spacing.pageX, paddingTop: Spacing.md },
  tabsBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: Radius.full },
  tabBtnActive: { backgroundColor: Palette.surfaceCard },
  tabText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  tabTextActive: { color: Palette.onSurface },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.lg, gap: Spacing.md },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  itemCardUnread: {
    borderColor: Palette.primary,
    backgroundColor: Palette.primaryContainer + '33',
  },
  itemIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  itemBody: { flex: 1, gap: 2, minWidth: 0 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.xs },
  titleRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: Palette.primary },
  itemTitle: { flexShrink: 1, fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  timeText: { fontFamily: FontFamily.regular, fontSize: 11, color: Palette.onSurfaceVariant },
  itemDesc: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  emptyCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontFamily: FontFamily.bold, fontSize: 16, color: Palette.onSurface },
  emptyDesc: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant, textAlign: 'center' },
});
