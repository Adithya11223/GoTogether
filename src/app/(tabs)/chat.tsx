import { MaterialIcons } from '@expo/vector-icons';
import { format, formatDistanceToNow } from 'date-fns';
import { router } from 'expo-router';
import { openVoiceCall } from '@/utils/navigation';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { BrandText } from '@/components/ui/BrandWordmark';
import { ErrorStateCard } from '@/components/ui/ErrorStateCard';
import { GoTogetherLoader, SkeletonCardList } from '@/components/ui/GoTogetherLoader';
import { IosScrollView } from '@/components/ui/IosScrollView';
import { PeekPreviewModal } from '@/components/ui/PeekPreviewModal';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SeatPositionBadge } from '@/components/ui/SeatPositionBadge';
import { ThemeToggleButton } from '@/components/ui/ThemeToggleButton';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useActiveCall } from '@/providers/ActiveCallProvider';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import {
  getRecentMessages,
  markConversationRead,
  subscribeToConversations,
} from '@/services/chat';
import { getRideSeatLookup, RideSeatLookup } from '@/services/rides';
import { ChatMessage, Conversation } from '@/types/models';
import { logError } from '@/utils/errors';
import { hapticMedium } from '@/utils/haptics';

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

interface RideChatGroup {
  key: string;
  rideId?: string;
  routeTitle: string;
  departureLabel: string;
  vehicleType: 'car' | 'bike';
  isAllClosed: boolean;
  totalUnread: number;
  latestMessageAt: number;
  conversations: Conversation[];
}

export default function ChatTabScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user } = useAuth();
  const call = useActiveCall();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [rideSeats, setRideSeats] = useState<Record<string, RideSeatLookup>>({});
  const fetchedRideIdsRef = useRef<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(Boolean(user));
  const [loadError, setLoadError] = useState<unknown>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [peekTarget, setPeekTarget] = useState<{
    conv: Conversation;
    peerId: string;
    peerName: string;
    peerPhotoURL?: string;
    isVerified?: boolean;
    routeTitle: string;
    vehicleType: 'car' | 'bike';
    seatLabels?: string[];
    seatLookup?: RideSeatLookup;
    perspective: 'driver' | 'passenger';
  } | null>(null);
  const [peekMessages, setPeekMessages] = useState<ChatMessage[]>([]);
  const [peekLoading, setPeekLoading] = useState(false);

  const openChatPeek = (target: NonNullable<typeof peekTarget>) => {
    hapticMedium();
    setPeekTarget(target);
    setPeekMessages([]);
    setPeekLoading(true);
    getRecentMessages(target.conv.id, 4)
      .then((msgs) => setPeekMessages(msgs))
      .finally(() => setPeekLoading(false));
  };

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToConversations(
      user.uid,
      (list) => {
        setConversations(list);
        setLoadError(null);
        setIsLoading(false);
        const rideIds = Array.from(
          new Set(
            list
              .map((c) => c.rideId)
              .filter((id): id is string => typeof id === 'string' && id.length > 0 && !fetchedRideIdsRef.current.has(id))
          )
        );
        if (rideIds.length > 0) {
          for (const rid of rideIds) fetchedRideIdsRef.current.add(rid);
          Promise.all(
            rideIds.map(async (rid) => {
              const lookup = await getRideSeatLookup(rid, user.uid).catch(() => null);
              return [rid, lookup] as const;
            })
          ).then((entries) => {
            setRideSeats((prev) => {
              const next = { ...prev };
              for (const [rid, lookup] of entries) {
                if (lookup) next[rid] = lookup;
              }
              return next;
            });
          });
        }
      },
      (err) => {
        logError('Chat.subscribeConversations', err);
        setLoadError(err);
        setIsLoading(false);
      }
    );
    return unsub;
  }, [user, retryTick]);

  const rideGroups = useMemo<RideChatGroup[]>(() => {
    if (!user) return [];
    const map = new Map<string, Conversation[]>();

    for (const conv of conversations) {
      const key = conv.rideId || `conv_${conv.id}`;
      const existing = map.get(key) ?? [];
      existing.push(conv);
      map.set(key, existing);
    }

    const groups: RideChatGroup[] = [];
    for (const [key, list] of map.entries()) {
      const sortedMembers = [...list].sort(
        (a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0)
      );
      const summary = sortedMembers.find((c) => c.rideSummary)?.rideSummary;
      const routeTitle = summary
        ? `${summary.originCity} → ${summary.destinationCity}`
        : 'Direct Ride Chat';
      const departureLabel = summary?.departureTime
        ? format(new Date(summary.departureTime), 'EEE, dd MMM • hh:mm a')
        : '';
      const vehicleType = summary?.vehicleType === 'bike' ? 'bike' : 'car';
      const isAllClosed = sortedMembers.every((c) => Boolean(c.isClosed));
      const totalUnread = sortedMembers.reduce(
        (sum, c) => sum + (c.unreadBy?.[user.uid] ?? 0),
        0
      );
      const latestMessageAt = Math.max(
        ...sortedMembers.map((c) => c.lastMessageAt || 0),
        0
      );

      groups.push({
        key,
        rideId: sortedMembers[0]?.rideId,
        routeTitle,
        departureLabel,
        vehicleType,
        isAllClosed,
        totalUnread,
        latestMessageAt,
        conversations: sortedMembers,
      });
    }

    // Active rides first, then most recently active ride
    return groups.sort((a, b) => {
      if (a.isAllClosed !== b.isAllClosed) return a.isAllClosed ? 1 : -1;
      return b.latestMessageAt - a.latestMessageAt;
    });
  }, [conversations, user]);

  const toggleGroup = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={[styles.header, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={styles.title}>Messages</Text>
          <BrandText style={styles.subtitle}>Private GoTogether ID chats by ride</BrandText>
        </View>
        <ThemeToggleButton size={38} />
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
        <IosScrollView contentContainerStyle={styles.scrollContent}>
          {isLoading ? (
            <View style={{ gap: Spacing.md }}>
              <GoTogetherLoader
                variant="inline"
                icon="route"
                label="Syncing your chats..."
              />
              <SkeletonCardList count={3} />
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
          ) : rideGroups.length === 0 ? (
            <View style={[styles.emptyCard, Shadow.card]}>
              <View style={styles.iconWrap}>
                <MaterialIcons name="chat-bubble-outline" size={26} color={Palette.primary} />
              </View>
              <Text style={styles.emptyTitle}>No messages yet</Text>
              <Text style={styles.emptyDesc}>
                Once you book a ride or approve a passenger, your ride card and confirmed chats
                will appear here.
              </Text>
              <PrimaryButton
                label="Explore Rides"
                onPress={() => router.push('/search-results')}
                style={styles.fullWidth}
              />
            </View>
          ) : (
            rideGroups.map((group) => {
              const isBike = group.vehicleType === 'bike';
              const isExpanded = Boolean(expandedKeys[group.key]);
              const count = group.conversations.length;
              const seatLookup = group.rideId ? rideSeats[group.rideId] : undefined;
              const driverId = seatLookup?.driverId;
              // Passenger sees only their pooler/host directly; host sees expandable Confirmed Members card
              const isPassengerView =
                count === 1 &&
                Boolean(driverId) &&
                driverId !== user.uid;

              if (isPassengerView) {
                const conv = group.conversations[0];
                const otherId = conv.participantIds.find((id) => id !== user.uid) ?? user.uid;
                const other = conv.participants?.[otherId];
                const peerName = other?.fullName || 'GoTogether Pooler';
                const unreadCount = conv.unreadBy?.[user.uid] ?? 0;
                const mySeats = seatLookup?.seatsByPassenger[user.uid];

                return (
                  <Pressable
                    key={group.key}
                    delayLongPress={300}
                    onLongPress={() =>
                      openChatPeek({
                        conv,
                        peerId: otherId,
                        peerName,
                        peerPhotoURL: other?.photoURL,
                        isVerified: other?.isVerified,
                        routeTitle: group.routeTitle,
                        vehicleType: group.vehicleType,
                        seatLabels: mySeats,
                        seatLookup,
                        perspective: 'passenger',
                      })
                    }
                    onPress={() =>
                      router.push({
                        pathname: '/direct-messaging',
                        params: { conversationId: conv.id },
                      })
                    }
                    style={({ pressed }) => [
                      styles.rideCard,
                      Shadow.card,
                      styles.passengerCard,
                      pressed && styles.pressed,
                    ]}>
                    {/* Top Route & Status Row */}
                    <View style={styles.passengerTopRow}>
                      <View
                        style={[
                          styles.routeChip,
                          isBike ? styles.bikeIconBg : styles.carIconBg,
                        ]}>
                        <MaterialIcons
                          name={isBike ? 'two-wheeler' : 'directions-car'}
                          size={13}
                          color={isBike ? Palette.onAmberContainer : Palette.onPrimaryContainer}
                        />
                        <Text
                          style={[
                            styles.routeChipText,
                            isBike && { color: Palette.onAmberContainer },
                          ]}
                          numberOfLines={1}>
                          {group.routeTitle}
                        </Text>
                      </View>
                      {unreadCount > 0 ? (
                        <View style={styles.unreadBadge}>
                          <Text style={styles.unreadText}>
                            {unreadCount > 99 ? '99+' : unreadCount}
                          </Text>
                        </View>
                      ) : conv.isClosed ? (
                        <View style={styles.closedBadge}>
                          <Text style={styles.closedText}>Closed</Text>
                        </View>
                      ) : (
                        <View style={styles.activeBadge}>
                          <Text style={styles.activeText}>Active</Text>
                        </View>
                      )}
                    </View>

                    {/* Pooler / Driver Row */}
                    <View style={styles.passengerBody}>
                      <Avatar uid={otherId} uri={other?.photoURL} name={peerName} size={46} />
                      <View style={styles.memberBody}>
                        <View style={styles.rowBetween}>
                          <View style={styles.nameRow}>
                            <Text style={styles.peerName} numberOfLines={1}>
                              {peerName}
                            </Text>
                            {other?.isVerified ? (
                              <MaterialIcons
                                name="verified-user"
                                size={14}
                                color={Palette.primary}
                              />
                            ) : null}
                            <View style={styles.roleBadge}>
                              <Text style={styles.roleBadgeText}>Pooler</Text>
                            </View>
                          </View>
                          {conv.lastMessageAt ? (
                            <Text style={styles.timeText}>
                              {formatCompactTime(conv.lastMessageAt)}
                            </Text>
                          ) : null}
                        </View>

                        {mySeats?.length ? (
                          <View style={styles.seatRow}>
                            <SeatPositionBadge
                              seatLabels={mySeats}
                              vehicleType={seatLookup?.vehicleType ?? group.vehicleType}
                              totalSeatingCapacity={seatLookup?.totalSeatingCapacity}
                              seatStyle={seatLookup?.seatStyle}
                              drivingSide={seatLookup?.drivingSide}
                              perspective="passenger"
                              prefix="Your seat:"
                            />
                          </View>
                        ) : null}

                        <View style={styles.previewRow}>
                          <Text
                            style={[
                              styles.previewText,
                              unreadCount > 0 && styles.previewTextUnread,
                            ]}
                            numberOfLines={1}>
                            {conv.isClosed
                              ? 'Trip ended • Chat closed'
                              : conv.lastMessageText || 'Message your pooler'}
                          </Text>
                          <MaterialIcons
                            name="chevron-right"
                            size={18}
                            color={Palette.onSurfaceVariant}
                          />
                        </View>
                      </View>
                    </View>
                  </Pressable>
                );
              }

              return (
                <View key={group.key} style={[styles.rideCard, Shadow.card]}>
                  {/* Ride Header Card (Tap to show/hide confirmed passengers) */}
                  <Pressable
                    onPress={() => toggleGroup(group.key)}
                    accessibilityRole="button"
                    accessibilityLabel={`${group.routeTitle}, ${count} confirmed`}
                    style={({ pressed }) => [styles.rideHeader, pressed && styles.pressed]}>
                    <View
                      style={[
                        styles.modeIconWrap,
                        isBike ? styles.bikeIconBg : styles.carIconBg,
                      ]}>
                      <MaterialIcons
                        name={isBike ? 'two-wheeler' : 'directions-car'}
                        size={20}
                        color={isBike ? Palette.onAmberContainer : Palette.onPrimaryContainer}
                      />
                    </View>

                    <View style={styles.rideMeta}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.routeTitle} numberOfLines={2}>
                          {group.routeTitle}
                        </Text>
                        {group.totalUnread > 0 ? (
                          <View style={styles.unreadBadge}>
                            <Text style={styles.unreadText}>
                              {group.totalUnread > 99 ? '99+' : group.totalUnread}
                            </Text>
                          </View>
                        ) : group.isAllClosed ? (
                          <View style={styles.closedBadge}>
                            <Text style={styles.closedText}>Closed</Text>
                          </View>
                        ) : (
                          <View style={styles.activeBadge}>
                            <Text style={styles.activeText}>Active</Text>
                          </View>
                        )}
                      </View>

                      {group.departureLabel ? (
                        <Text style={styles.departureText} numberOfLines={1}>
                          {group.departureLabel}
                        </Text>
                      ) : null}

                      <View style={styles.membersSummaryRow}>
                        <View style={styles.avatarStack}>
                          {group.conversations.slice(0, 3).map((conv, idx) => {
                            const otherId =
                              conv.participantIds.find((id) => id !== user.uid) ?? user.uid;
                            const other = conv.participants?.[otherId];
                            return (
                              <Avatar
                                key={conv.id}
                                uid={otherId}
                                uri={other?.photoURL}
                                name={other?.fullName || 'Member'}
                                size={24}
                                style={[
                                  styles.stackItem,
                                  idx > 0 && { marginLeft: -8 },
                                ]}
                              />
                            );
                          })}
                        </View>
                        <Text style={styles.countText}>
                          {count} confirmed {count === 1 ? 'passenger' : 'passengers'}
                        </Text>
                      </View>
                    </View>

                    <MaterialIcons
                      name={isExpanded ? 'keyboard-arrow-up' : 'keyboard-arrow-down'}
                      size={24}
                      color={Palette.onSurfaceVariant}
                    />
                  </Pressable>

                  {/* Expanded Confirmed Passengers List */}
                  {isExpanded ? (
                    <View style={styles.membersList}>
                      <View style={styles.sectionDivider} />
                      <Text style={styles.membersHeading}>Confirmed Passengers</Text>

                      {group.conversations.map((conv, idx) => {
                        const otherId =
                          conv.participantIds.find((id) => id !== user.uid) ?? user.uid;
                        const other = conv.participants?.[otherId];
                        const peerName = other?.fullName || 'GoTogether Member';
                        const unreadCount = conv.unreadBy?.[user.uid] ?? 0;
                        const passengerSeats = seatLookup?.seatsByPassenger[otherId];

                        return (
                          <Pressable
                            key={conv.id}
                            delayLongPress={300}
                            onLongPress={() =>
                              openChatPeek({
                                conv,
                                peerId: otherId,
                                peerName,
                                peerPhotoURL: other?.photoURL,
                                isVerified: other?.isVerified,
                                routeTitle: group.routeTitle,
                                vehicleType: group.vehicleType,
                                seatLabels: passengerSeats,
                                seatLookup,
                                perspective: 'driver',
                              })
                            }
                            onPress={() =>
                              router.push({
                                pathname: '/direct-messaging',
                                params: { conversationId: conv.id },
                              })
                            }
                            style={({ pressed }) => [
                              styles.memberRow,
                              idx > 0 && styles.memberRowBorder,
                              pressed && styles.pressed,
                            ]}>
                            <Avatar uid={otherId} uri={other?.photoURL} name={peerName} size={42} />

                            <View style={styles.memberBody}>
                              <View style={styles.rowBetween}>
                                <View style={styles.nameRow}>
                                  <Text style={styles.peerName} numberOfLines={1}>
                                    {peerName}
                                  </Text>
                                  {other?.isVerified ? (
                                    <MaterialIcons
                                      name="verified-user"
                                      size={14}
                                      color={Palette.primary}
                                    />
                                  ) : null}
                                </View>
                                {conv.lastMessageAt ? (
                                  <Text style={styles.timeText}>
                                    {formatCompactTime(conv.lastMessageAt)}
                                  </Text>
                                ) : null}
                              </View>

                              {passengerSeats?.length ? (
                                <View style={styles.seatRow}>
                                  <SeatPositionBadge
                                    seatLabels={passengerSeats}
                                    vehicleType={seatLookup?.vehicleType ?? group.vehicleType}
                                    totalSeatingCapacity={seatLookup?.totalSeatingCapacity}
                                    seatStyle={seatLookup?.seatStyle}
                                    drivingSide={seatLookup?.drivingSide}
                                    perspective="driver"
                                  />
                                </View>
                              ) : null}

                              <View style={styles.previewRow}>
                                <Text
                                  style={[
                                    styles.previewText,
                                    unreadCount > 0 && styles.previewTextUnread,
                                  ]}
                                  numberOfLines={1}>
                                  {conv.isClosed
                                    ? 'Trip ended • Chat closed'
                                    : conv.lastMessageText || 'Say hello to coordinate your pickup'}
                                </Text>
                                {unreadCount > 0 ? (
                                  <View style={styles.unreadBadge}>
                                    <Text style={styles.unreadText}>
                                      {unreadCount > 99 ? '99+' : unreadCount}
                                    </Text>
                                  </View>
                                ) : (
                                  <MaterialIcons
                                    name="chevron-right"
                                    size={18}
                                    color={Palette.onSurfaceVariant}
                                  />
                                )}
                              </View>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </IosScrollView>
      )}

      {/* WhatsApp / iPhone-style Long-Press Chat Preview */}
      <PeekPreviewModal
        visible={Boolean(peekTarget)}
        onClose={() => setPeekTarget(null)}
        actions={
          peekTarget
            ? [
                {
                  label: 'Open Chat',
                  icon: 'chat',
                  onPress: () =>
                    router.push({
                      pathname: '/direct-messaging',
                      params: { conversationId: peekTarget.conv.id },
                    }),
                },
                {
                  label:
                    (call.isCallLive && call.peerId === peekTarget.peerId) ||
                    call.heldCall?.peerId === peekTarget.peerId
                      ? 'Return to Active Call'
                      : 'Voice Call (Private ID)',
                  icon:
                    (call.isCallLive && call.peerId === peekTarget.peerId) ||
                    call.heldCall?.peerId === peekTarget.peerId
                      ? 'phone-in-talk'
                      : 'call',
                  onPress: () => {
                    if (
                      (call.isCallLive && call.peerId === peekTarget.peerId) ||
                      call.heldCall?.peerId === peekTarget.peerId
                    ) {
                      call.openCallScreen();
                      return;
                    }
                    openVoiceCall({
                      conversationId: peekTarget.conv.id,
                      role: 'caller',
                      peerName: peekTarget.peerName,
                      peerId: peekTarget.peerId,
                      routeLabel: peekTarget.routeTitle,
                      vehicleType: peekTarget.vehicleType,
                    });
                  },
                },
                {
                  label: 'View Profile',
                  icon: 'person-outline',
                  onPress: () =>
                    router.push({
                      pathname: '/pooler-profile',
                      params: { uid: peekTarget.peerId },
                    }),
                },
                ...(user && (peekTarget.conv.unreadBy?.[user.uid] ?? 0) > 0
                  ? [
                      {
                        label: 'Mark as Read',
                        icon: 'mark-chat-read' as const,
                        onPress: () => {
                          markConversationRead(peekTarget.conv.id, user.uid).catch(() => {});
                        },
                      },
                    ]
                  : []),
              ]
            : []
        }>
        {peekTarget ? (
          <View style={styles.peekBody}>
            <View style={styles.peekHeader}>
              <Avatar
                uid={peekTarget.peerId}
                uri={peekTarget.peerPhotoURL}
                name={peekTarget.peerName}
                size={42}
              />
              <View style={styles.memberBody}>
                <View style={styles.nameRow}>
                  <Text style={styles.peekName} numberOfLines={1}>
                    {peekTarget.peerName}
                  </Text>
                  {peekTarget.isVerified ? (
                    <MaterialIcons name="verified-user" size={14} color={Palette.primary} />
                  ) : null}
                </View>
                <Text style={styles.departureText} numberOfLines={1}>
                  {peekTarget.routeTitle}
                </Text>
              </View>
            </View>

            {peekTarget.seatLabels?.length ? (
              <SeatPositionBadge
                seatLabels={peekTarget.seatLabels}
                vehicleType={peekTarget.seatLookup?.vehicleType ?? peekTarget.vehicleType}
                totalSeatingCapacity={peekTarget.seatLookup?.totalSeatingCapacity}
                seatStyle={peekTarget.seatLookup?.seatStyle}
                drivingSide={peekTarget.seatLookup?.drivingSide}
                perspective={peekTarget.perspective}
                prefix={peekTarget.perspective === 'passenger' ? 'Your seat:' : undefined}
              />
            ) : null}

            <View style={styles.peekMessagesWrap}>
              {peekLoading ? (
                <Text style={styles.departureText}>Loading recent messages...</Text>
              ) : peekMessages.length === 0 ? (
                <Text style={styles.departureText}>
                  {peekTarget.conv.lastMessageText || 'No messages yet — open chat to say hello.'}
                </Text>
              ) : (
                peekMessages.map((msg) => {
                  const isMine = msg.senderId === user?.uid;
                  return (
                    <View
                      key={msg.id}
                      style={[
                        styles.peekBubble,
                        isMine ? styles.peekBubbleMine : styles.peekBubbleOther,
                      ]}>
                      <Text
                        style={[
                          styles.peekMsgText,
                          isMine && { color: Palette.onPrimary },
                        ]}
                        numberOfLines={2}>
                        {msg.type === 'location'
                          ? `Location: ${msg.location?.label || 'Shared pin'}`
                          : msg.type === 'image'
                            ? 'Photo attachment'
                            : msg.text || ''}
                      </Text>
                    </View>
                  );
                })
              )}
            </View>
          </View>
        ) : null}
      </PeekPreviewModal>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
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
  rideCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    overflow: 'hidden',
  },
  rideHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
  },
  pressed: { backgroundColor: Palette.surfaceMuted },
  modeIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  carIconBg: { backgroundColor: Palette.primaryContainer },
  bikeIconBg: { backgroundColor: Palette.amberContainer },
  rideMeta: { flex: 1, gap: 3, minWidth: 0 },
  routeTitle: {
    flex: 1,
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: Palette.onSurface,
  },
  departureText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  membersSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: 2,
  },
  avatarStack: { flexDirection: 'row', alignItems: 'center' },
  stackItem: { borderWidth: 1.5, borderColor: Palette.surfaceCard },
  countText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.primary,
  },
  membersList: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.sm,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: Palette.outlineVariant,
    marginBottom: Spacing.sm,
  },
  membersHeading: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 4,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: 4,
    borderRadius: Radius.md,
  },
  memberRowBorder: {
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
  },
  memberBody: { flex: 1, gap: 2, minWidth: 0 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.xs },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 },
  peerName: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface, flexShrink: 1 },
  timeText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSurfaceVariant, flexShrink: 0 },
  passengerCard: {
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  passengerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  routeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  routeChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.onPrimaryContainer,
    flexShrink: 1,
  },
  passengerBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  roleBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
    flexShrink: 0,
  },
  roleBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: Palette.onPrimaryContainer,
  },
  seatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginTop: 2,
    marginBottom: 1,
  },
  previewRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  previewText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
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
  activeBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
  },
  activeText: { fontFamily: FontFamily.semiBold, fontSize: 10, color: Palette.onSuccessContainer },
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
  peekBody: { gap: Spacing.sm },
  peekHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  peekName: { fontFamily: FontFamily.bold, fontSize: 16, color: Palette.onSurface, flexShrink: 1 },
  peekMessagesWrap: {
    backgroundColor: Palette.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.sm,
    gap: 6,
  },
  peekBubble: {
    maxWidth: '86%',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.md,
  },
  peekBubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: Palette.primary,
  },
  peekBubbleOther: {
    alignSelf: 'flex-start',
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  peekMsgText: {
    fontFamily: FontFamily.regular,
    fontSize: 12.5,
    color: Palette.onSurface,
  },
});
