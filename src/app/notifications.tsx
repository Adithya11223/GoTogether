import { MaterialIcons } from '@expo/vector-icons';
import { formatDistanceToNow } from 'date-fns';
import { Href, router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorStateCard } from '@/components/ui/ErrorStateCard';
import { GoTogetherLoader, SkeletonCardList } from '@/components/ui/GoTogetherLoader';
import { IosScrollView } from '@/components/ui/IosScrollView';
import { PeekPreviewModal } from '@/components/ui/PeekPreviewModal';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import {
  clearAllNotifications,
  deleteNotification,
  markAllNotificationsRead,
  markNotificationRead,
  shouldShowNotification,
  subscribeToNotifications,
} from '@/services/notifications';
import type { AppNotification } from '@/types/models';
import { getFriendlyErrorMessage, logError } from '@/utils/errors';
import { hapticLight, hapticMedium } from '@/utils/haptics';

function formatCompactTime(ts: number): string {
  const diffMin = Math.floor((Date.now() - ts) / 60_000);
  if (diffMin < 1) return 'Now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  return formatDistanceToNow(new Date(ts), { addSuffix: false });
}

function getVisuals(type: string, category: AppNotification['category'], Palette: AppPalette) {
  if (type === 'ride_cancelled' || type === 'booking_cancelled' || type === 'booking_rejected') {
    return {
      icon: 'cancel' as const,
      bg: Palette.errorContainer,
      color: Palette.error,
    };
  }
  if (type === 'profile_verified') {
    return {
      icon: 'verified-user' as const,
      bg: Palette.successContainer,
      color: Palette.onSuccessContainer,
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
  if (type === 'missed_call') {
    return {
      icon: 'phone-missed' as const,
      bg: Palette.errorContainer,
      color: Palette.error,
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
  const { colors: Palette, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(Palette, isDark), [Palette, isDark]);
  const { user, profile } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);
  const [filter, setFilter] = useState<'all' | 'trips' | 'alerts'>('all');
  const [isLoading, setIsLoading] = useState(Boolean(user));
  const [markingAll, setMarkingAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [deletingIds, setDeletingIds] = useState<Record<string, boolean>>({});
  const [peekItem, setPeekItem] = useState<AppNotification | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToNotifications(
      user.uid,
      (list) => {
        setItems(list);
        setLoadError(null);
        setIsLoading(false);
      },
      (err) => {
        logError('Notifications.subscribe', err);
        setLoadError(err);
        setIsLoading(false);
      }
    );
    return unsub;
  }, [user, retryTick]);

  const allowedItems = items.filter((n) => shouldShowNotification(n, profile?.appSettings));
  const mutedCount = items.length - allowedItems.length;
  const unreadCount = allowedItems.filter((n) => !n.isRead).length;

  const handleMarkAllRead = async () => {
    if (!user || unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead(user.uid);
    } catch (err) {
      Alert.alert('Error', getFriendlyErrorMessage(err, 'Unable to mark notifications read.'));
    } finally {
      setMarkingAll(false);
    }
  };

  const handleDeleteNotification = async (item: AppNotification) => {
    if (deletingIds[item.id]) return;
    hapticLight();
    setDeletingIds((prev) => ({ ...prev, [item.id]: true }));
    setItems((prev) => prev.filter((n) => n.id !== item.id));
    try {
      await deleteNotification(item.id);
    } catch (err) {
      // Restore item if Firestore delete fails
      setItems((prev) => [item, ...prev].sort((a, b) => b.createdAt - a.createdAt));
      Alert.alert(
        'Could not delete',
        getFriendlyErrorMessage(err, 'Unable to delete this notification.')
      );
    } finally {
      setDeletingIds((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
    }
  };

  const handleClearAll = () => {
    if (!user || items.length === 0 || clearingAll) return;
    Alert.alert(
      'Clear all notifications?',
      'This permanently deletes all alerts from your database inbox. Your rides, bookings, and chats will not be affected.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear All',
          style: 'destructive',
          onPress: async () => {
            setClearingAll(true);
            try {
              await clearAllNotifications(user.uid);
              setItems([]);
            } catch (err) {
              Alert.alert(
                'Could not clear',
                getFriendlyErrorMessage(err, 'Unable to clear notifications. Please try again.')
              );
            } finally {
              setClearingAll(false);
            }
          },
        },
      ]
    );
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
      ? allowedItems
      : filter === 'trips'
        ? allowedItems.filter((item) => item.category === 'trips' || item.category === 'reviews')
        : allowedItems.filter((item) => item.category === 'alerts' || item.category === 'chat');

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
          <SegmentedControl<'all' | 'trips' | 'alerts'>
            value={filter}
            onChange={setFilter}
            compact
            options={[
              { id: 'all', label: 'All' },
              { id: 'trips', label: 'Trips' },
              { id: 'alerts', label: 'Alerts' },
            ]}
          />
          {items.length > 0 ? (
            <View style={styles.actionBar}>
              <Text style={styles.actionHint}>Hold any alert to preview • Delete is inbox-only</Text>
              <Pressable
                disabled={clearingAll}
                onPress={handleClearAll}
                style={styles.clearAllBtn}>
                <MaterialIcons name="delete-sweep" size={14} color={Palette.error} />
                <Text style={styles.clearAllText}>
                  {clearingAll ? 'Clearing...' : 'Clear all'}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      <IosScrollView contentContainerStyle={styles.scrollContent}>
        {user && mutedCount > 0 ? (
          <Pressable
            onPress={() => router.push('/settings')}
            style={styles.mutedBanner}>
            <MaterialIcons name="notifications-off" size={16} color={Palette.onSurfaceVariant} />
            <Text style={styles.mutedText}>
              {mutedCount} {mutedCount === 1 ? 'alert' : 'alerts'} hidden by your Settings
            </Text>
            <Text style={styles.mutedLink}>Manage</Text>
          </Pressable>
        ) : null}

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
          <View style={{ gap: Spacing.md }}>
            <GoTogetherLoader
              variant="inline"
              icon="route"
              label="Checking updates..."
            />
            <SkeletonCardList count={4} />
          </View>
        ) : loadError ? (
          <ErrorStateCard
            error={loadError}
            onRetry={() => {
              setIsLoading(true);
              setLoadError(null);
              setRetryTick((t) => t + 1);
            }}
          />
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
            const visual = getVisuals(item.type, item.category, Palette);
            return (
              <Pressable
                key={item.id}
                onPress={() => handleOpenNotification(item)}
                delayLongPress={300}
                onLongPress={() => {
                  hapticMedium();
                  setPeekItem(item);
                }}
                style={[styles.itemCard, !item.isRead ? styles.itemCardUnread : Shadow.card]}>
                <View style={[styles.itemIcon, { backgroundColor: visual.bg }]}>
                  <MaterialIcons name={visual.icon} size={20} color={visual.color} />
                </View>
                <View style={styles.itemBody}>
                  <View style={styles.rowBetween}>
                    <Text
                      style={[styles.itemTitle, !item.isRead && styles.itemTitleUnread]}
                      numberOfLines={2}>
                      {item.title}
                    </Text>
                    <View style={styles.timeMeta}>
                      <Text style={styles.timeText}>{formatCompactTime(item.createdAt)}</Text>
                      {!item.isRead ? <View style={styles.unreadDot} /> : null}
                    </View>
                  </View>
                  <View style={styles.bodyBottomRow}>
                    <Text style={[styles.itemDesc, styles.descFlex]} numberOfLines={2}>
                      {item.body}
                    </Text>
                    <Pressable
                      hitSlop={8}
                      accessibilityLabel="Delete notification"
                      onPress={(e) => {
                        e.stopPropagation();
                        handleDeleteNotification(item);
                      }}
                      style={styles.deleteIconBtn}>
                      <MaterialIcons
                        name="delete-outline"
                        size={18}
                        color={Palette.onSurfaceVariant}
                      />
                    </Pressable>
                  </View>
                </View>
              </Pressable>
            );
          })
        )}
      </IosScrollView>

      <PeekPreviewModal
        visible={Boolean(peekItem)}
        onClose={() => setPeekItem(null)}
        actions={
          peekItem
            ? [
                ...(peekItem.targetRoute
                  ? [
                      {
                        label: 'Open Details',
                        icon: 'open-in-new' as const,
                        onPress: () => handleOpenNotification(peekItem),
                      },
                    ]
                  : []),
                ...(!peekItem.isRead
                  ? [
                      {
                        label: 'Mark as Read',
                        icon: 'done-all' as const,
                        onPress: () => {
                          markNotificationRead(peekItem.id).catch(() => {});
                        },
                      },
                    ]
                  : []),
                {
                  label: 'Delete Notification',
                  icon: 'delete-outline' as const,
                  destructive: true,
                  onPress: () => handleDeleteNotification(peekItem),
                },
              ]
            : []
        }>
        {peekItem ? (
          <View style={styles.peekBody}>
            <Text style={styles.peekTitle}>{peekItem.title}</Text>
            <Text style={styles.peekDesc}>{peekItem.body}</Text>
            <Text style={styles.timeText}>{formatCompactTime(peekItem.createdAt)} ago</Text>
          </View>
        ) : null}
      </PeekPreviewModal>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette, isDark: boolean) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  markAllBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  markAllText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  tabsWrap: { paddingHorizontal: Spacing.pageX, paddingTop: Spacing.md, gap: Spacing.xs },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    gap: Spacing.sm,
  },
  actionHint: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Palette.onSurfaceVariant,
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.errorContainer,
  },
  clearAllText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.error,
  },
  bodyBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  descFlex: { flex: 1 },
  deleteIconBtn: {
    padding: 4,
    borderRadius: Radius.full,
  },
  peekBody: { gap: Spacing.xs },
  peekTitle: { fontFamily: FontFamily.bold, fontSize: 16, color: Palette.onSurface },
  peekDesc: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20, color: Palette.onSurfaceVariant },
  mutedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  mutedText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  mutedLink: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.primary,
  },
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
    alignItems: 'flex-start',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
    overflow: 'hidden',
  },
  itemCardUnread: {
    backgroundColor: isDark ? '#141D1B' : '#F2F7F6',
    borderColor: Palette.outlineVariant,
    borderLeftWidth: 4,
    borderLeftColor: Palette.primary,
    elevation: 0,
  },
  itemIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  itemBody: { flex: 1, gap: 4, minWidth: 0 },
  rowBetween: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: Spacing.sm },
  timeMeta: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0, paddingTop: 2 },
  unreadDot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: Palette.primary },
  itemTitle: { flex: 1, minWidth: 0, fontFamily: FontFamily.semiBold, fontSize: 14, lineHeight: 19, color: Palette.onSurface },
  itemTitleUnread: { fontFamily: FontFamily.bold },
  timeText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSurfaceVariant },
  itemDesc: { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 17, color: Palette.onSurfaceVariant },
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
