import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { BrandText } from '@/components/ui/BrandWordmark';
import { ErrorStateCard } from '@/components/ui/ErrorStateCard';
import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { SeatPositionBadge } from '@/components/ui/SeatPositionBadge';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import {
  getConversationById,
  markConversationRead,
  sendChatMessage,
  subscribeToMessages,
} from '@/services/chat';
import { useActiveCall } from '@/providers/ActiveCallProvider';
import { getRideSeatLookup, RideSeatLookup } from '@/services/rides';
import { ChatMessage, Conversation } from '@/types/models';
import { getFriendlyErrorMessage, logError } from '@/utils/errors';
import { openVoiceCall, safeBack } from '@/utils/navigation';

export default function DirectMessagingScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { conversationId } = useLocalSearchParams<{ conversationId?: string }>();
  const { user } = useAuth();
  const call = useActiveCall();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [seatLookup, setSeatLookup] = useState<RideSeatLookup | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [isLoading, setIsLoading] = useState(Boolean(conversationId));
  const [loadError, setLoadError] = useState<unknown>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (!conversationId) return;
    let mounted = true;
    getConversationById(conversationId)
      .then((conv) => {
        if (mounted) {
          setConversation(conv);
          setLoadError(null);
        }
      })
      .catch((err) => {
        logError('DirectMessaging.load', err);
        if (mounted) setLoadError(err);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    if (user) {
      markConversationRead(conversationId, user.uid).catch(() => {});
    }

    const unsub = subscribeToMessages(
      conversationId,
      (list) => {
        if (mounted) {
          setMessages(list);
          if (user) markConversationRead(conversationId, user.uid).catch(() => {});
          setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
        }
      },
      (err) => {
        logError('DirectMessaging.subscribe', err);
      }
    );

    return () => {
      mounted = false;
      unsub();
    };
  }, [conversationId, user, retryTick]);

  useEffect(() => {
    const rid = conversation?.rideId;
    if (!rid || !user?.uid) return;
    let mounted = true;
    getRideSeatLookup(rid, user.uid)
      .then((lookup) => {
        if (mounted) setSeatLookup(lookup);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [conversation?.rideId, user?.uid]);

  const otherId = conversation?.participantIds.find((id) => id !== user?.uid);
  const peer = otherId ? conversation?.participants?.[otherId] : undefined;
  const peerName = peer?.fullName || 'GoTogether Member';
  const isBike = conversation?.rideSummary?.vehicleType === 'bike';
  const isHostViewer = Boolean(seatLookup && user?.uid && seatLookup.driverId === user.uid);
  const badgeSeatLabels = seatLookup
    ? isHostViewer
      ? otherId
        ? seatLookup.seatsByPassenger[otherId]
        : undefined
      : user?.uid
        ? seatLookup.seatsByPassenger[user.uid]
        : undefined
    : undefined;

  const handleSend = async () => {
    if (!conversationId || !user || !draft.trim() || isSending) return;
    const text = draft.trim();
    setDraft('');
    setIsSending(true);
    try {
      await sendChatMessage({
        conversationId,
        senderId: user.uid,
        text,
        type: 'text',
      });
    } catch (err) {
      setDraft(text);
      Alert.alert(
        'Message not sent',
        getFriendlyErrorMessage(err, 'Please try again.')
      );
    } finally {
      setIsSending(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <GoTogetherLoader
          label="Opening conversation..."
          icon="route"
        />
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={{ padding: Spacing.pageX, flex: 1, justifyContent: 'center' }}>
          <ErrorStateCard
            error={loadError}
            onRetry={() => {
              setIsLoading(true);
              setLoadError(null);
              setRetryTick((t) => t + 1);
            }}
            secondaryLabel="Back to Messages"
            onSecondaryPress={() => safeBack('/(tabs)/chat')}
          />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Header + Pinned Route Banner */}
      <View style={styles.headerWrap}>
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <Pressable
              onPress={() => safeBack('/(tabs)/chat')}
              accessibilityLabel="Back to messages"
              style={styles.backBtn}>
              <MaterialIcons name="arrow-back" size={20} color={Palette.onSurface} />
            </Pressable>

            <Pressable
              disabled={!otherId}
              onPress={() =>
                otherId && router.push({ pathname: '/pooler-profile', params: { uid: otherId } })
              }
              style={styles.peerHeaderBtn}>
              <Avatar uid={otherId} uri={peer?.photoURL} name={peerName} size={38} />

              <View style={styles.flex}>
                <View style={styles.nameRow}>
                  <Text style={styles.peerName} numberOfLines={1}>
                    {peerName}
                  </Text>
                  {peer?.isVerified ? (
                    <MaterialIcons name="verified-user" size={15} color={Palette.primary} />
                  ) : null}
                </View>
                <BrandText style={styles.statusSub}>Private GoTogether ID</BrandText>
              </View>
            </Pressable>
          </View>

          <Pressable
            onPress={() => {
              if (
                otherId &&
                ((call.isCallLive && call.peerId === otherId) ||
                  call.heldCall?.peerId === otherId)
              ) {
                call.openCallScreen();
                return;
              }
              openVoiceCall({
                conversationId: conversationId || '',
                role: 'caller',
                peerName,
                peerId: otherId || '',
                routeLabel: conversation?.rideSummary
                  ? `${conversation.rideSummary.originCity} → ${conversation.rideSummary.destinationCity}`
                  : '',
                vehicleType: conversation?.rideSummary?.vehicleType || 'car',
              });
            }}
            accessibilityLabel={
              otherId && call.isCallLive && call.peerId === otherId
                ? 'Return to active call'
                : 'Voice call via private ID'
            }
            style={[
              styles.callBtn,
              otherId &&
                ((call.isCallLive && call.peerId === otherId) ||
                  call.heldCall?.peerId === otherId) && {
                  backgroundColor: '#16A34A',
                },
            ]}>
            <MaterialIcons
              name={
                otherId &&
                ((call.isCallLive && call.peerId === otherId) ||
                  call.heldCall?.peerId === otherId)
                  ? 'phone-in-talk'
                  : 'call'
              }
              size={18}
              color={
                otherId &&
                ((call.isCallLive && call.peerId === otherId) ||
                  call.heldCall?.peerId === otherId)
                  ? '#FFFFFF'
                  : Palette.onPrimaryContainer
              }
            />
          </Pressable>
        </View>

        {conversation?.rideSummary ? (
          <View style={styles.routeBanner}>
            <View style={styles.routeLeft}>
              <View
                style={[
                  styles.routeIcon,
                  { backgroundColor: isBike ? Palette.amberContainer : Palette.primaryContainer },
                ]}>
                <MaterialIcons
                  name={isBike ? 'two-wheeler' : 'directions-car'}
                  size={16}
                  color={isBike ? Palette.onAmberContainer : Palette.onPrimaryContainer}
                />
              </View>
              <View style={styles.flex}>
                <Text style={styles.routeTitle} numberOfLines={1}>
                  {conversation.rideSummary.originCity} →{' '}
                  {conversation.rideSummary.destinationCity}
                </Text>
                <Text style={styles.statusSub}>
                  {format(new Date(conversation.rideSummary.departureTime), 'EEE, dd MMM • hh:mm a')}
                </Text>
              </View>
            </View>
            {badgeSeatLabels?.length && seatLookup ? (
              <View style={styles.seatBannerRow}>
                <SeatPositionBadge
                  seatLabels={badgeSeatLabels}
                  vehicleType={seatLookup.vehicleType}
                  totalSeatingCapacity={seatLookup.totalSeatingCapacity}
                  seatStyle={seatLookup.seatStyle}
                  drivingSide={seatLookup.drivingSide}
                  perspective={isHostViewer ? 'driver' : 'passenger'}
                  prefix={isHostViewer ? undefined : 'Your seat:'}
                />
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.messagesContent}
          showsVerticalScrollIndicator={false}>
          {messages.length === 0 ? (
            <View style={[styles.emptyHint, Shadow.card]}>
              <MaterialIcons name="lock" size={18} color={Palette.primary} />
              <Text style={styles.emptyHintText}>
                Messages stay private. Your mobile number is never shared here.
              </Text>
            </View>
          ) : (
            messages.map((msg) => {
              const isMine = msg.senderId === user?.uid;
              return (
                <View
                  key={msg.id}
                  style={[
                    styles.bubble,
                    isMine ? styles.bubbleMine : styles.bubbleOther,
                  ]}>
                  {msg.type === 'image' && msg.imageURL ? (
                    <Image source={{ uri: msg.imageURL }} style={styles.msgImage} resizeMode="cover" />
                  ) : null}

                  {msg.type === 'location' && msg.location ? (
                    <Pressable
                      onPress={() => {
                        const lat = msg.location!.latitude;
                        const lng = msg.location!.longitude;
                        Linking.openURL(
                          `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`
                        ).catch(() => {});
                      }}
                      style={styles.locBubble}>
                      <MaterialIcons
                        name="location-on"
                        size={18}
                        color={isMine ? Palette.onPrimary : Palette.primary}
                      />
                      <View style={styles.flex}>
                        <Text style={[styles.msgText, isMine && styles.msgTextMine]}>
                          {msg.location.label}
                        </Text>
                        <Text style={[styles.locCoords, isMine && styles.timeMine]}>
                          Tap to open map • {msg.location.latitude.toFixed(4)},{' '}
                          {msg.location.longitude.toFixed(4)}
                        </Text>
                      </View>
                    </Pressable>
                  ) : msg.text ? (
                    <Text style={[styles.msgText, isMine && styles.msgTextMine]}>{msg.text}</Text>
                  ) : null}

                  <Text style={[styles.timeText, isMine && styles.timeMine]}>
                    {format(new Date(msg.createdAt), 'hh:mm a')}
                  </Text>
                </View>
              );
            })
          )}
        </ScrollView>

        {/* Bottom Input Bar */}
        {conversation?.isClosed ? (
          <View style={styles.closedBar}>
            <MaterialIcons name="lock-outline" size={16} color={Palette.onSurfaceVariant} />
            <Text style={styles.closedBarText}>
              This chat is closed because the trip has ended.
            </Text>
          </View>
        ) : (
        <View style={styles.inputBar}>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/chat-share-location',
                params: { conversationId: conversationId || '', tab: 'attach', peerName },
              })
            }
            accessibilityLabel="Attach photo"
            style={styles.iconAction}>
            <MaterialIcons name="attach-file" size={20} color={Palette.onSurfaceVariant} />
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/chat-share-location',
                params: { conversationId: conversationId || '', tab: 'location', peerName },
              })
            }
            accessibilityLabel="Share pickup location"
            style={styles.iconAction}>
            <MaterialIcons name="location-on" size={20} color={Palette.onSurfaceVariant} />
          </Pressable>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Type a message..."
            placeholderTextColor={Palette.onSurfaceVariant}
            style={styles.input}
            returnKeyType="send"
            onSubmitEditing={handleSend}
          />
          <Pressable
            onPress={handleSend}
            disabled={!draft.trim() || isSending}
            accessibilityLabel="Send message"
            style={[styles.sendBtn, (!draft.trim() || isSending) && styles.sendDisabled]}>
            <MaterialIcons name="send" size={18} color={Palette.onPrimary} />
          </Pressable>
        </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  headerWrap: {
    backgroundColor: Palette.surfaceCard,
    borderBottomWidth: 1,
    borderBottomColor: Palette.outlineVariant,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  headerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minWidth: 0 },
  peerHeaderBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minWidth: 0 },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  avatarFallback: { backgroundColor: Palette.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onPrimaryContainer },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  peerName: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface, flexShrink: 1 },
  statusSub: { fontFamily: FontFamily.regular, fontSize: 11, color: Palette.onSurfaceVariant },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeBanner: {
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.xs,
    backgroundColor: Palette.surface,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    gap: 6,
  },
  seatBannerRow: {
    paddingLeft: 38,
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  routeLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  routeIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  routeTitle: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurface },
  messagesContent: {
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
    flexGrow: 1,
  },
  emptyHint: {
    marginTop: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  emptyHintText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant },
  bubble: {
    maxWidth: '82%',
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: 4,
  },
  bubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: Palette.primary,
    borderBottomRightRadius: 4,
  },
  bubbleOther: {
    alignSelf: 'flex-start',
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    borderBottomLeftRadius: 4,
  },
  msgText: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20, color: Palette.onSurface },
  msgTextMine: { color: Palette.onPrimary },
  msgImage: { width: 200, height: 150, borderRadius: Radius.sm },
  locBubble: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  locCoords: { fontFamily: FontFamily.monoSemiBold, fontSize: 10, color: Palette.onSurfaceVariant },
  timeText: { fontFamily: FontFamily.regular, fontSize: 10, color: Palette.onSurfaceVariant, alignSelf: 'flex-end' },
  timeMine: { color: Palette.onPrimary, opacity: 0.85 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.sm,
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
  },
  iconAction: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
    maxHeight: 96,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.45 },
  closedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
    backgroundColor: Palette.surfaceMuted,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
  },
  closedBarText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.onSurfaceVariant,
  },
});
