import { MaterialIcons } from '@expo/vector-icons';
import { formatDistanceToNow } from 'date-fns';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { subscribeToConversations } from '@/services/chat';
import { Conversation } from '@/types/models';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GT';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function ChatTabScreen() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(user));

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToConversations(
      user.uid,
      (list) => {
        setConversations(list);
        setIsLoading(false);
      },
      () => {
        setIsLoading(false);
      }
    );
    return unsub;
  }, [user]);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Messages</Text>
        <Text style={styles.subtitle}>Private GoTogether ID chats with your poolers</Text>
      </View>

      {!user ? (
        <View style={styles.body}>
          <View style={[styles.emptyCard, Shadow.card]}>
            <View style={styles.iconWrap}>
              <MaterialIcons name="chat-bubble-outline" size={26} color={Palette.primary} />
            </View>
            <Text style={styles.emptyTitle}>Sign in to chat</Text>
            <Text style={styles.emptyDesc}>
              Coordinate pickup gates and share live pins privately without exposing your phone
              number.
            </Text>
            <PrimaryButton
              label="Sign In"
              onPress={() => router.push('/login')}
              style={styles.fullWidth}
            />
          </View>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {isLoading ? (
            <View style={[styles.emptyCard, Shadow.card]}>
              <ActivityIndicator size="large" color={Palette.primary} />
              <Text style={styles.emptyDesc}>Loading conversations...</Text>
            </View>
          ) : conversations.length === 0 ? (
            <View style={[styles.emptyCard, Shadow.card]}>
              <View style={styles.iconWrap}>
                <MaterialIcons name="chat-bubble-outline" size={26} color={Palette.primary} />
              </View>
              <Text style={styles.emptyTitle}>No messages yet</Text>
              <Text style={styles.emptyDesc}>
                Once you book a ride or approve a passenger, tap Message to start a live chat here.
              </Text>
              <PrimaryButton
                label="Explore Rides"
                onPress={() => router.push('/search-results')}
                style={styles.fullWidth}
              />
            </View>
          ) : (
            conversations.map((conv) => {
              const otherId = conv.participantIds.find((id) => id !== user.uid) ?? user.uid;
              const other = conv.participants?.[otherId];
              const peerName = other?.fullName || 'GoTogether Member';
              const isBike = conv.rideSummary?.vehicleType === 'bike';
              const unreadCount = conv.unreadBy?.[user.uid] ?? 0;

              return (
                <Pressable
                  key={conv.id}
                  onPress={() =>
                    router.push({
                      pathname: '/direct-messaging',
                      params: { conversationId: conv.id },
                    })
                  }
                  style={[styles.threadCard, Shadow.card]}>
                  {other?.photoURL ? (
                    <Image source={{ uri: other.photoURL }} style={styles.avatar} />
                  ) : (
                    <View style={[styles.avatar, styles.avatarFallback]}>
                      <Text style={styles.avatarText}>{getInitials(peerName)}</Text>
                    </View>
                  )}

                  <View style={styles.threadBody}>
                    <View style={styles.rowBetween}>
                      <View style={styles.nameRow}>
                        <Text style={styles.peerName} numberOfLines={1}>
                          {peerName}
                        </Text>
                        {other?.isVerified ? (
                          <MaterialIcons name="verified-user" size={14} color={Palette.primary} />
                        ) : null}
                      </View>
                      {conv.lastMessageAt ? (
                        <Text style={styles.timeText}>
                          {formatDistanceToNow(new Date(conv.lastMessageAt), { addSuffix: true })}
                        </Text>
                      ) : null}
                    </View>

                    {conv.rideSummary ? (
                      <View style={styles.routeTagRow}>
                        <MaterialIcons
                          name={isBike ? 'two-wheeler' : 'directions-car'}
                          size={12}
                          color={isBike ? Palette.amberBike : Palette.primary}
                        />
                        <Text style={styles.routeTag} numberOfLines={1}>
                          {conv.rideSummary.originCity} → {conv.rideSummary.destinationCity}
                        </Text>
                      </View>
                    ) : null}

                    <View style={styles.previewRow}>
                      <Text
                        style={[styles.previewText, unreadCount > 0 && styles.previewTextUnread]}
                        numberOfLines={1}>
                        {conv.isClosed
                          ? 'Trip ended • Chat closed'
                          : conv.lastMessageText || 'Say hello to coordinate your pickup'}
                      </Text>
                      {conv.isClosed ? (
                        <View style={styles.closedBadge}>
                          <Text style={styles.closedText}>Closed</Text>
                        </View>
                      ) : unreadCount > 0 ? (
                        <View style={styles.unreadBadge}>
                          <Text style={styles.unreadText}>
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  header: { paddingHorizontal: Spacing.pageX, paddingTop: Spacing.lg, paddingBottom: Spacing.md, gap: 2 },
  title: { fontFamily: FontFamily.bold, fontSize: 24, color: Palette.onSurface },
  subtitle: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant },
  body: { flex: 1, paddingHorizontal: Spacing.pageX, paddingTop: Spacing.lg },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingBottom: Spacing.navClearance,
    gap: Spacing.md,
  },
  threadCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  avatar: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: Palette.outlineVariant },
  avatarFallback: { backgroundColor: Palette.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: FontFamily.semiBold, fontSize: 16, color: Palette.onPrimaryContainer },
  threadBody: { flex: 1, gap: 3, minWidth: 0 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.xs },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 },
  peerName: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface, flexShrink: 1 },
  timeText: { fontFamily: FontFamily.regular, fontSize: 11, color: Palette.onSurfaceVariant },
  routeTagRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  routeTag: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.primary },
  previewRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  previewText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant },
  previewTextUnread: { fontFamily: FontFamily.semiBold, color: Palette.onSurface },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: { fontFamily: FontFamily.bold, fontSize: 11, color: Palette.onPrimary },
  closedBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
  },
  closedText: { fontFamily: FontFamily.semiBold, fontSize: 10, color: Palette.onSurfaceVariant },
  emptyCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface, textAlign: 'center' },
  emptyDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 19,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  fullWidth: { alignSelf: 'stretch' },
});
