import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { FontFamily, Radius } from '@/constants/theme';
import type { CallParticipant } from '@/types/models';

export type CallAudioTone = 'idle' | 'live' | 'error';

export interface HeldCallSummary {
  peerName: string;
  peerId?: string;
  durationLabel: string;
}

export interface WaitingCallSummary {
  callerName: string;
  callerId?: string;
  routeLabel?: string;
}

interface CallScreenLayoutProps {
  /** Peer avatar lookup id & display name */
  peerId?: string;
  peerName: string;
  /** Optional Private ID string like GT-AB12CD */
  peerPrivateId?: string | null;
  /** Primary status or live timer shown under caller name */
  statusText: string;
  statusTone?: 'default' | 'live' | 'error' | 'hold';
  /** Optional short route pill (shown only when present) */
  routeLabel?: string;
  vehicleType?: 'car' | 'bike';
  /** Pulsing emerald rings while calling / ringing */
  pulse?: boolean;
  /** Optional actionable notice ONLY for issues/reconnecting (never noisy debug text) */
  noticeText?: string | null;
  noticeTone?: CallAudioTone;
  /** Merged group call participants (shows stacked avatars when >= 2) */
  mergedParticipants?: CallParticipant[] | null;
  /** Held second call shown as a compact top strip with Swap & Merge */
  heldCall?: HeldCallSummary | null;
  onSwapCalls?: () => void;
  onMergeCalls?: () => void;
  /** Incoming 2nd call waiting card shown while already in a call */
  waitingCall?: WaitingCallSummary | null;
  onDeclineWaiting?: () => void;
  onHoldAndAcceptWaiting?: () => void;
  onEndAndAcceptWaiting?: () => void;
  /** Optional top bar actions (shown on /voice-call) */
  onBack?: () => void;
  onSafety?: () => void;
  /** Control mode */
  mode: 'incoming' | 'active' | 'ended';
  /** Incoming actions */
  onAnswer?: () => void;
  onDecline?: () => void;
  /** Active call controls */
  isMuted?: boolean;
  isSpeaker?: boolean;
  isHeld?: boolean;
  canHold?: boolean;
  onToggleMute?: () => void;
  onToggleSpeaker?: () => void;
  onToggleHold?: () => void;
  onMessage?: () => void;
  onEnd?: () => void;
  onClose?: () => void;
}

/**
 * Production-grade, WhatsApp-clean obsidian call layout shared across
 * `IncomingCallBanner` and `/voice-call`.
 * - Responsive to narrow (320dp+) and short (640dp+) devices so zero buttons overflow.
 * - Shows only essential call information (no noisy technical status banners).
 */
export function CallScreenLayout({
  peerId,
  peerName,
  peerPrivateId,
  statusText,
  statusTone = 'default',
  routeLabel,
  vehicleType = 'car',
  pulse = false,
  noticeText,
  noticeTone = 'idle',
  mergedParticipants,
  heldCall,
  onSwapCalls,
  onMergeCalls,
  waitingCall,
  onDeclineWaiting,
  onHoldAndAcceptWaiting,
  onEndAndAcceptWaiting,
  onBack,
  onSafety,
  mode,
  onAnswer,
  onDecline,
  isMuted = false,
  isSpeaker = false,
  isHeld = false,
  canHold = true,
  onToggleMute,
  onToggleSpeaker,
  onToggleHold,
  onMessage,
  onEnd,
  onClose,
}: CallScreenLayoutProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [ring1] = useState(() => new Animated.Value(0));
  const [ring2] = useState(() => new Animated.Value(0));

  const isNarrow = width < 360;
  const isCompactHeight = height < 720 || Boolean(waitingCall && heldCall);
  const avatarSize = waitingCall
    ? 86
    : isCompactHeight
      ? 96
      : 118;
  const stageSize = avatarSize + (waitingCall ? 38 : 54);
  const pulseBase = avatarSize + 10;
  const utilitySize = isNarrow ? 50 : 54;
  const primaryCircleSize = isNarrow ? 64 : 68;
  const horizontalPad = isNarrow ? 14 : 20;

  useEffect(() => {
    if (!pulse) {
      ring1.setValue(0);
      ring2.setValue(0);
      return;
    }

    const createWave = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {
            toValue: 1,
            duration: 2100,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(val, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ])
      );

    const a1 = createWave(ring1, 0);
    const a2 = createWave(ring2, 950);
    a1.start();
    a2.start();
    return () => {
      a1.stop();
      a2.stop();
    };
  }, [pulse, ring1, ring2]);

  const ring1Scale = ring1.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] });
  const ring1Opacity = ring1.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.42, 0.28, 0] });
  const ring2Scale = ring2.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] });
  const ring2Opacity = ring2.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.42, 0.28, 0] });

  const isBike = vehicleType === 'bike';
  const isGroupCall = Boolean(mergedParticipants && mergedParticipants.length >= 2);
  const groupAvatarSize = waitingCall ? 60 : isCompactHeight ? 68 : 78;

  const displayName = isGroupCall
    ? mergedParticipants!.map((p) => p.name.trim().split(/\s+/)[0]).join(', ')
    : peerName;

  return (
    <LinearGradient
      colors={['#0A0A0D', '#131418', '#08080A']}
      start={{ x: 0.2, y: 0 }}
      end={{ x: 0.8, y: 1 }}
      style={[
        styles.screen,
        {
          paddingTop: Math.max(insets.top, 16) + 10,
          paddingBottom: Math.max(insets.bottom, 18) + 14,
          paddingHorizontal: horizontalPad,
        },
      ]}>
      <StatusBar style="light" />

      {/* Top Bar — Clean, single-line, strictly within screen boundaries */}
      <View style={styles.topSection}>
        <View style={styles.topBar}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={mode === 'active' ? 'Minimize call' : 'Back'}
              style={({ pressed }) => [styles.topCircleBtn, pressed && styles.btnPressed]}>
              <MaterialIcons
                name={mode === 'active' ? 'keyboard-arrow-down' : 'arrow-back'}
                size={mode === 'active' ? 24 : 20}
                color="#F4F4F5"
              />
            </Pressable>
          ) : (
            <View style={styles.topCircleSpacer} />
          )}

          <View style={styles.privacyPill}>
            <MaterialIcons
              name={isGroupCall ? 'groups' : 'lock'}
              size={12}
              color="#5EEAD4"
            />
            <Text style={styles.privacyText} numberOfLines={1}>
              {isGroupCall
                ? `Merged · ${mergedParticipants!.length} People`
                : 'Private ID Call'}
            </Text>
          </View>

          {onSafety ? (
            <Pressable
              onPress={onSafety}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Safety Center"
              style={({ pressed }) => [styles.topCircleBtn, pressed && styles.btnPressed]}>
              <MaterialIcons name="shield" size={18} color="#F4F4F5" />
            </Pressable>
          ) : (
            <View style={styles.topCircleSpacer} />
          )}
        </View>

        {/* Held call bar — appears ONLY when another call is on hold */}
        {heldCall ? (
          <View style={styles.heldBanner}>
            <View style={styles.heldInfo}>
              <Avatar uid={heldCall.peerId} name={heldCall.peerName} size={30} />
              <View style={styles.heldTextCol}>
                <Text style={styles.heldTitle} numberOfLines={1}>
                  {heldCall.peerName}
                </Text>
                <Text style={styles.heldSub} numberOfLines={1}>
                  On hold · {heldCall.durationLabel}
                </Text>
              </View>
            </View>
            <View style={styles.heldActions}>
              {onSwapCalls ? (
                <Pressable
                  onPress={onSwapCalls}
                  accessibilityRole="button"
                  accessibilityLabel="Swap calls"
                  style={({ pressed }) => [styles.heldChip, pressed && styles.btnPressed]}>
                  <MaterialIcons name="swap-horiz" size={14} color="#FFFFFF" />
                  <Text style={styles.heldChipText} numberOfLines={1}>
                    Swap
                  </Text>
                </Pressable>
              ) : null}
              {onMergeCalls ? (
                <Pressable
                  onPress={onMergeCalls}
                  accessibilityRole="button"
                  accessibilityLabel="Merge calls"
                  style={({ pressed }) => [
                    styles.heldChip,
                    styles.mergeChip,
                    pressed && styles.btnPressed,
                  ]}>
                  <MaterialIcons name="call-merge" size={14} color="#09090B" />
                  <Text style={[styles.heldChipText, styles.mergeChipText]} numberOfLines={1}>
                    Merge
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      {/* Center Caller Stage — Essential info only */}
      <View style={styles.centerSection}>
        {isGroupCall ? (
          <View style={[styles.groupAvatarsRow, { marginBottom: isCompactHeight ? 14 : 20 }]}>
            {mergedParticipants!.slice(0, 3).map((p, idx) => (
              <View
                key={p.uid}
                style={[
                  styles.groupAvatarWrap,
                  { borderRadius: groupAvatarSize / 2 + 5 },
                  idx > 0 && { marginLeft: -18 },
                ]}>
                <Avatar uid={p.uid} name={p.name} size={groupAvatarSize} />
              </View>
            ))}
          </View>
        ) : (
          <View
            style={[
              styles.avatarStage,
              {
                width: stageSize,
                height: stageSize,
                marginBottom: isCompactHeight ? 12 : 18,
              },
            ]}>
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  width: pulseBase,
                  height: pulseBase,
                  borderRadius: pulseBase / 2,
                  transform: [{ scale: ring1Scale }],
                  opacity: ring1Opacity,
                },
              ]}
            />
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  width: pulseBase,
                  height: pulseBase,
                  borderRadius: pulseBase / 2,
                  transform: [{ scale: ring2Scale }],
                  opacity: ring2Opacity,
                },
              ]}
            />
            <View
              style={[
                styles.avatarHalo,
                { borderRadius: avatarSize / 2 + 6 },
                isHeld && styles.avatarHaloHold,
              ]}>
              <Avatar uid={peerId} name={peerName} size={avatarSize} />
            </View>
          </View>
        )}

        <Text
          style={[
            styles.callerName,
            isNarrow && { fontSize: 24, lineHeight: 30 },
            waitingCall && { fontSize: 22, lineHeight: 28, marginBottom: 4 },
          ]}
          numberOfLines={2}>
          {displayName}
        </Text>

        <Text
          style={[
            styles.callingStatus,
            statusTone === 'live' && styles.callingStatusLive,
            statusTone === 'error' && styles.callingStatusError,
            statusTone === 'hold' && styles.callingStatusHold,
          ]}
          numberOfLines={2}>
          {statusText}
        </Text>

        {/* Secondary metadata row: only Private ID and/or Route when clean */}
        {!waitingCall && (peerPrivateId && !isGroupCall ? true : Boolean(routeLabel)) ? (
          <View style={styles.metaRow}>
            {!isGroupCall && peerPrivateId ? (
              <View style={styles.metaPill}>
                <Text style={styles.metaIdText} numberOfLines={1}>
                  {peerPrivateId}
                </Text>
              </View>
            ) : null}

            {routeLabel ? (
              <View style={styles.metaPill}>
                <MaterialIcons
                  name={isBike ? 'two-wheeler' : 'directions-car'}
                  size={13}
                  color="#99F6E4"
                />
                <Text style={styles.metaRouteText} numberOfLines={1}>
                  {routeLabel}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Actionable notice ONLY (reconnecting / error / muted / held) */}
        {noticeText ? (
          <View
            style={[
              styles.noticePill,
              noticeTone === 'error' && styles.noticePillError,
              noticeTone === 'live' && styles.noticePillLive,
            ]}>
            <MaterialIcons
              name={
                noticeTone === 'error'
                  ? 'error-outline'
                  : noticeTone === 'live'
                    ? 'wifi'
                    : 'info-outline'
              }
              size={13}
              color={
                noticeTone === 'error'
                  ? '#FCA5A5'
                  : noticeTone === 'live'
                    ? '#5EEAD4'
                    : '#FCD34D'
              }
            />
            <Text
              style={[
                styles.noticeText,
                noticeTone === 'error' && styles.noticeTextError,
                noticeTone === 'live' && styles.noticeTextLive,
              ]}
              numberOfLines={2}>
              {noticeText}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Bottom Zone: Optional Call Waiting Card + Strictly Bounded Control Dock */}
      <View style={styles.bottomZone}>
        {waitingCall ? (
          <View style={styles.waitingCard}>
            <View style={styles.waitingTop}>
              <Avatar uid={waitingCall.callerId} name={waitingCall.callerName} size={38} />
              <View style={styles.waitingTextCol}>
                <Text style={styles.waitingBadge} numberOfLines={1}>
                  CALL WAITING
                </Text>
                <Text style={styles.waitingName} numberOfLines={1}>
                  {waitingCall.callerName}
                </Text>
              </View>
            </View>
            <View style={styles.waitingActions}>
              <Pressable
                onPress={onDeclineWaiting}
                accessibilityRole="button"
                accessibilityLabel="Decline incoming call"
                style={({ pressed }) => [
                  styles.waitBtn,
                  styles.waitDecline,
                  pressed && styles.btnPressed,
                ]}>
                <MaterialIcons name="call-end" size={14} color="#FFFFFF" />
                <Text style={styles.waitBtnText} numberOfLines={1} adjustsFontSizeToFit>
                  Decline
                </Text>
              </Pressable>

              <Pressable
                onPress={onHoldAndAcceptWaiting}
                accessibilityRole="button"
                accessibilityLabel="Hold current call and accept"
                style={({ pressed }) => [
                  styles.waitBtn,
                  styles.waitHoldAccept,
                  pressed && styles.btnPressed,
                ]}>
                <MaterialIcons name="pause" size={14} color="#09090B" />
                <Text
                  style={[styles.waitBtnText, styles.waitBtnTextDark]}
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  Hold
                </Text>
              </Pressable>

              <Pressable
                onPress={onEndAndAcceptWaiting}
                accessibilityRole="button"
                accessibilityLabel="End current call and accept"
                style={({ pressed }) => [
                  styles.waitBtn,
                  styles.waitEndAccept,
                  pressed && styles.btnPressed,
                ]}>
                <MaterialIcons name="call" size={14} color="#FFFFFF" />
                <Text style={styles.waitBtnText} numberOfLines={1} adjustsFontSizeToFit>
                  Switch
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {mode === 'incoming' ? (
          <View style={styles.incomingDock}>
            <View style={styles.incomingRow}>
              <View style={styles.actionItem}>
                <Pressable
                  onPress={onDecline}
                  accessibilityRole="button"
                  accessibilityLabel="Decline call"
                  style={({ pressed }) => [
                    styles.circleBtn,
                    styles.declineBtn,
                    { width: primaryCircleSize, height: primaryCircleSize, borderRadius: primaryCircleSize / 2 },
                    pressed && styles.btnPressed,
                  ]}>
                  <MaterialIcons name="call-end" size={isNarrow ? 28 : 30} color="#FFFFFF" />
                </Pressable>
                <Text style={styles.actionLabel} numberOfLines={1}>
                  Decline
                </Text>
              </View>

              <View style={styles.actionItem}>
                <Pressable
                  onPress={onAnswer}
                  accessibilityRole="button"
                  accessibilityLabel="Answer call"
                  style={({ pressed }) => [
                    styles.circleBtn,
                    styles.acceptBtn,
                    { width: primaryCircleSize, height: primaryCircleSize, borderRadius: primaryCircleSize / 2 },
                    pressed && styles.btnPressed,
                  ]}>
                  <MaterialIcons name="call" size={isNarrow ? 28 : 30} color="#FFFFFF" />
                </Pressable>
                <Text style={styles.actionLabel} numberOfLines={1}>
                  Answer
                </Text>
              </View>
            </View>
          </View>
        ) : mode === 'active' ? (
          <View style={[styles.controlDock, isCompactHeight && { paddingVertical: 14, gap: 14 }]}>
            <View style={styles.utilityRow}>
              <Pressable
                onPress={onToggleMute}
                accessibilityRole="button"
                accessibilityLabel={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                style={styles.utilityItem}>
                <View
                  style={[
                    styles.utilityCircle,
                    {
                      width: utilitySize,
                      height: utilitySize,
                      borderRadius: utilitySize / 2,
                    },
                    isMuted && styles.utilityCircleActive,
                  ]}>
                  <MaterialIcons
                    name={isMuted ? 'mic-off' : 'mic'}
                    size={isNarrow ? 20 : 22}
                    color={isMuted ? '#09090B' : '#FFFFFF'}
                  />
                </View>
                <Text style={styles.utilityLabel} numberOfLines={1}>
                  {isMuted ? 'Muted' : 'Mute'}
                </Text>
              </Pressable>

              <Pressable
                onPress={onToggleSpeaker}
                accessibilityRole="button"
                accessibilityLabel={isSpeaker ? 'Turn speaker off' : 'Turn speaker on'}
                style={styles.utilityItem}>
                <View
                  style={[
                    styles.utilityCircle,
                    {
                      width: utilitySize,
                      height: utilitySize,
                      borderRadius: utilitySize / 2,
                    },
                    isSpeaker && styles.utilityCircleActive,
                  ]}>
                  <MaterialIcons
                    name="volume-up"
                    size={isNarrow ? 20 : 22}
                    color={isSpeaker ? '#09090B' : '#FFFFFF'}
                  />
                </View>
                <Text style={styles.utilityLabel} numberOfLines={1}>
                  Speaker
                </Text>
              </Pressable>

              {heldCall && onMergeCalls ? (
                <Pressable
                  onPress={onMergeCalls}
                  accessibilityRole="button"
                  accessibilityLabel="Merge calls"
                  style={styles.utilityItem}>
                  <View
                    style={[
                      styles.utilityCircle,
                      {
                        width: utilitySize,
                        height: utilitySize,
                        borderRadius: utilitySize / 2,
                      },
                      styles.utilityCircleMerge,
                    ]}>
                    <MaterialIcons
                      name="call-merge"
                      size={isNarrow ? 21 : 23}
                      color="#09090B"
                    />
                  </View>
                  <Text style={styles.utilityLabel} numberOfLines={1}>
                    Merge
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={onToggleHold}
                  disabled={!canHold}
                  accessibilityRole="button"
                  accessibilityLabel={isHeld ? 'Resume call' : 'Hold call'}
                  style={[styles.utilityItem, !canHold && styles.utilityDisabled]}>
                  <View
                    style={[
                      styles.utilityCircle,
                      {
                        width: utilitySize,
                        height: utilitySize,
                        borderRadius: utilitySize / 2,
                      },
                      isHeld && styles.utilityCircleHold,
                    ]}>
                    <MaterialIcons
                      name={isHeld ? 'play-arrow' : 'pause'}
                      size={isNarrow ? 21 : 23}
                      color={isHeld ? '#09090B' : '#FFFFFF'}
                    />
                  </View>
                  <Text style={styles.utilityLabel} numberOfLines={1}>
                    {isHeld ? 'Resume' : 'Hold'}
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={onMessage}
                accessibilityRole="button"
                accessibilityLabel="Open chat"
                style={styles.utilityItem}>
                <View
                  style={[
                    styles.utilityCircle,
                    {
                      width: utilitySize,
                      height: utilitySize,
                      borderRadius: utilitySize / 2,
                    },
                  ]}>
                  <MaterialIcons name="chat-bubble-outline" size={isNarrow ? 19 : 21} color="#FFFFFF" />
                </View>
                <Text style={styles.utilityLabel} numberOfLines={1}>
                  Chat
                </Text>
              </Pressable>
            </View>

            <View style={styles.endBtnWrap}>
              <Pressable
                onPress={onEnd}
                accessibilityRole="button"
                accessibilityLabel="End call"
                style={({ pressed }) => [
                  styles.circleBtn,
                  styles.declineBtn,
                  {
                    width: primaryCircleSize,
                    height: primaryCircleSize,
                    borderRadius: primaryCircleSize / 2,
                  },
                  pressed && styles.btnPressed,
                ]}>
                <MaterialIcons name="call-end" size={isNarrow ? 28 : 30} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={styles.endedWrap}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close call screen"
              style={({ pressed }) => [
                styles.circleBtn,
                styles.closeBtn,
                {
                  width: primaryCircleSize,
                  height: primaryCircleSize,
                  borderRadius: primaryCircleSize / 2,
                },
                pressed && styles.btnPressed,
              ]}>
              <MaterialIcons name="close" size={28} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.actionLabel} numberOfLines={1}>
              Close
            </Text>
          </View>
        )}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  topSection: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: 10,
  },
  topBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  topCircleSpacer: {
    width: 40,
    height: 40,
    flexShrink: 0,
  },
  privacyPill: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  privacyText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#E4E4E7',
    flexShrink: 1,
  },
  heldBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: Radius.lg,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.30)',
  },
  heldInfo: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  heldTextCol: {
    flex: 1,
    minWidth: 0,
  },
  heldTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  heldSub: {
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 10.5,
    color: '#FDE68A',
  },
  heldActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  heldChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  mergeChip: {
    backgroundColor: '#5EEAD4',
    borderColor: '#5EEAD4',
  },
  heldChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  mergeChipText: {
    color: '#09090B',
  },
  centerSection: {
    width: '100%',
    maxWidth: 380,
    flexShrink: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  groupAvatarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupAvatarWrap: {
    padding: 3,
    backgroundColor: '#0A0A0D',
    borderWidth: 2,
    borderColor: 'rgba(94, 234, 212, 0.55)',
  },
  avatarStage: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseRing: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: 'rgba(47, 184, 156, 0.55)',
    backgroundColor: 'rgba(47, 184, 156, 0.11)',
  },
  avatarHalo: {
    padding: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  avatarHaloHold: {
    borderColor: 'rgba(251, 191, 36, 0.65)',
  },
  callerName: {
    fontFamily: FontFamily.bold,
    fontSize: 28,
    lineHeight: 34,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 6,
  },
  callingStatus: {
    fontFamily: FontFamily.semiBold,
    fontSize: 16,
    lineHeight: 22,
    color: '#A1A1AA',
    textAlign: 'center',
    marginBottom: 12,
  },
  callingStatusLive: {
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 17,
    color: '#5EEAD4',
  },
  callingStatusHold: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: '#FCD34D',
  },
  callingStatusError: {
    color: '#FCA5A5',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    maxWidth: '100%',
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  metaIdText: {
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 11.5,
    color: '#99F6E4',
  },
  metaRouteText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.88)',
    flexShrink: 1,
  },
  noticePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '94%',
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.lg,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.28)',
  },
  noticePillLive: {
    backgroundColor: 'rgba(47, 184, 156, 0.14)',
    borderColor: 'rgba(47, 184, 156, 0.30)',
  },
  noticePillError: {
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
    borderColor: 'rgba(248, 113, 113, 0.35)',
  },
  noticeText: {
    flexShrink: 1,
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#FDE68A',
    textAlign: 'center',
  },
  noticeTextLive: {
    color: '#99F6E4',
  },
  noticeTextError: {
    color: '#FCA5A5',
  },
  bottomZone: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: 12,
  },
  waitingCard: {
    width: '100%',
    borderRadius: Radius.xl,
    padding: 12,
    backgroundColor: 'rgba(20, 21, 26, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.34)',
    gap: 10,
  },
  waitingTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  waitingTextCol: {
    flex: 1,
    minWidth: 0,
  },
  waitingBadge: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    letterSpacing: 0.7,
    color: '#5EEAD4',
  },
  waitingName: {
    fontFamily: FontFamily.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  waitingActions: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
  },
  waitBtn: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: Radius.full,
    overflow: 'hidden',
  },
  waitDecline: {
    backgroundColor: '#DC2626',
  },
  waitHoldAccept: {
    backgroundColor: '#FCD34D',
  },
  waitEndAccept: {
    backgroundColor: '#16A34A',
  },
  waitBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#FFFFFF',
    flexShrink: 1,
  },
  waitBtnTextDark: {
    color: '#09090B',
  },
  controlDock: {
    width: '100%',
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 12,
    borderRadius: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    gap: 18,
  },
  utilityRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  utilityItem: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  utilityDisabled: {
    opacity: 0.4,
  },
  utilityCircle: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  utilityCircleActive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#FFFFFF',
  },
  utilityCircleHold: {
    backgroundColor: '#FCD34D',
    borderColor: '#FCD34D',
  },
  utilityCircleMerge: {
    backgroundColor: '#5EEAD4',
    borderColor: '#5EEAD4',
  },
  utilityLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  endBtnWrap: {
    alignItems: 'center',
  },
  incomingDock: {
    width: '100%',
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  incomingRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  endedWrap: {
    alignItems: 'center',
    gap: 10,
    paddingBottom: 6,
  },
  actionItem: {
    alignItems: 'center',
    gap: 8,
    minWidth: 88,
  },
  circleBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineBtn: {
    backgroundColor: '#DC2626',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  acceptBtn: {
    backgroundColor: '#16A34A',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  closeBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  btnPressed: {
    opacity: 0.84,
    transform: [{ scale: 0.94 }],
  },
  actionLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13.5,
    color: 'rgba(255, 255, 255, 0.9)',
  },
});
