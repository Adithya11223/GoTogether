import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { BrandText } from '@/components/ui/BrandWordmark';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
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
  /** Current status label shown under caller name */
  statusText: string;
  statusTone?: 'default' | 'live' | 'error' | 'hold';
  /** Optional route summary pill */
  routeLabel?: string;
  vehicleType?: 'car' | 'bike';
  /** Pulsing emerald rings when calling / ringing / connecting */
  pulse?: boolean;
  /** Optional subtle audio connection pill shown during active call */
  audioStatusText?: string | null;
  audioStatusTone?: CallAudioTone;
  /** Optional own Private ID footer hint */
  yourPrivateId?: string | null;
  /** Merged group call participants (shows stacked avatars & chips when >= 2) */
  mergedParticipants?: CallParticipant[] | null;
  /** Held second call shown as a top strip with Swap & Merge buttons */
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
 * Single shared obsidian full-screen call layout used by both:
 * - `IncomingCallBanner` (live in-app incoming call overlay)
 * - `/voice-call` (calling, ringing, connected, hold, call-waiting, merge/conference, ended)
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
  audioStatusText,
  audioStatusTone = 'idle',
  yourPrivateId,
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
  const [ring1] = useState(() => new Animated.Value(0));
  const [ring2] = useState(() => new Animated.Value(0));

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

  const ring1Scale = ring1.interpolate({ inputRange: [0, 1], outputRange: [1, 1.85] });
  const ring1Opacity = ring1.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.45, 0.32, 0] });
  const ring2Scale = ring2.interpolate({ inputRange: [0, 1], outputRange: [1, 1.85] });
  const ring2Opacity = ring2.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.45, 0.32, 0] });
  const isBike = vehicleType === 'bike';
  const isGroupCall = Boolean(mergedParticipants && mergedParticipants.length >= 2);

  return (
    <LinearGradient
      colors={['#0A0A0C', '#16161A', '#070709']}
      start={{ x: 0.2, y: 0 }}
      end={{ x: 0.8, y: 1 }}
      style={[
        styles.screen,
        {
          paddingTop: Math.max(insets.top, 20) + 12,
          paddingBottom: Math.max(insets.bottom, 24) + 22,
        },
      ]}>
      <StatusBar style="light" />

      {/* Top privacy bar + optional held call strip */}
      <View style={styles.topSection}>
        <View style={styles.topBar}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Minimize call to popup"
              style={({ pressed }) => [styles.topCircleBtn, pressed && styles.btnPressed]}>
              <MaterialIcons
                name={mode === 'active' ? 'keyboard-arrow-down' : 'arrow-back'}
                size={mode === 'active' ? 24 : 20}
                color="#E4E4E7"
              />
            </Pressable>
          ) : (
            <View style={styles.topCircleSpacer} />
          )}

          <View style={styles.privacyPill}>
            <MaterialIcons
              name={isGroupCall ? 'groups' : 'lock'}
              size={13}
              color="#99F6E4"
            />
            <Text style={styles.privacyText} numberOfLines={1}>
              {isGroupCall
                ? `Merged Call · ${mergedParticipants!.length} People`
                : 'Private ID Call · Mobile Hidden'}
            </Text>
          </View>

          {onSafety ? (
            <Pressable
              onPress={onSafety}
              accessibilityRole="button"
              accessibilityLabel="Open Safety Center"
              style={({ pressed }) => [styles.topCircleBtn, pressed && styles.btnPressed]}>
              <MaterialIcons name="shield" size={19} color="#E4E4E7" />
            </Pressable>
          ) : (
            <View style={styles.topCircleSpacer} />
          )}
        </View>

        <BrandText tone="dark" style={styles.appTag}>
          GoTogether Voice Call
        </BrandText>

        {/* Held call switcher bar (WhatsApp / phone style) */}
        {heldCall ? (
          <View style={styles.heldBanner}>
            <View style={styles.heldInfo}>
              <Avatar uid={heldCall.peerId} name={heldCall.peerName} size={32} />
              <View style={styles.heldTextCol}>
                <Text style={styles.heldTitle} numberOfLines={1}>
                  {heldCall.peerName}
                </Text>
                <Text style={styles.heldSub}>On Hold · {heldCall.durationLabel}</Text>
              </View>
            </View>
            <View style={styles.heldActions}>
              {onSwapCalls ? (
                <Pressable
                  onPress={onSwapCalls}
                  style={({ pressed }) => [styles.heldChip, pressed && styles.btnPressed]}>
                  <MaterialIcons name="swap-horiz" size={15} color="#FFFFFF" />
                  <Text style={styles.heldChipText}>Swap</Text>
                </Pressable>
              ) : null}
              {onMergeCalls ? (
                <Pressable
                  onPress={onMergeCalls}
                  style={({ pressed }) => [
                    styles.heldChip,
                    styles.mergeChip,
                    pressed && styles.btnPressed,
                  ]}>
                  <MaterialIcons name="call-merge" size={15} color="#0A0A0C" />
                  <Text style={[styles.heldChipText, styles.mergeChipText]}>Merge</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      {/* Center caller showcase with pulsing sonar rings */}
      <View style={styles.centerSection}>
        {isGroupCall ? (
          <View style={styles.groupAvatarsRow}>
            {mergedParticipants!.slice(0, 3).map((p, idx) => (
              <View
                key={p.uid}
                style={[styles.groupAvatarWrap, idx > 0 && { marginLeft: -22 }]}>
                <Avatar uid={p.uid} name={p.name} size={84} />
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.avatarStage}>
            <Animated.View
              style={[
                styles.pulseRing,
                { transform: [{ scale: ring1Scale }], opacity: ring1Opacity },
              ]}
            />
            <Animated.View
              style={[
                styles.pulseRing,
                { transform: [{ scale: ring2Scale }], opacity: ring2Opacity },
              ]}
            />
            <View style={[styles.avatarHalo, isHeld && styles.avatarHaloHold]}>
              <Avatar uid={peerId} name={peerName} size={124} />
            </View>
          </View>
        )}

        <Text style={styles.callerName} numberOfLines={2}>
          {isGroupCall
            ? mergedParticipants!.map((p) => p.name.split(/\s+/)[0]).join(', ')
            : peerName}
        </Text>

        {isGroupCall ? (
          <View style={styles.participantChips}>
            {mergedParticipants!.map((p) => (
              <View key={p.uid} style={styles.participantChip}>
                <MaterialIcons name="person" size={12} color="#5EEAD4" />
                <Text style={styles.participantChipText} numberOfLines={1}>
                  {p.name}
                </Text>
              </View>
            ))}
          </View>
        ) : peerPrivateId ? (
          <View style={styles.idPill}>
            <MaterialIcons name="badge" size={13} color="#5EEAD4" />
            <Text style={styles.idText}>ID: {peerPrivateId}</Text>
          </View>
        ) : null}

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

        {audioStatusText ? (
          <View
            style={[
              styles.audioPill,
              audioStatusTone === 'live' && styles.audioPillLive,
              audioStatusTone === 'error' && styles.audioPillError,
            ]}>
            <MaterialIcons
              name={
                audioStatusTone === 'live'
                  ? 'graphic-eq'
                  : audioStatusTone === 'error'
                    ? 'error-outline'
                    : isHeld
                      ? 'pause-circle-outline'
                      : 'mic'
              }
              size={14}
              color={
                audioStatusTone === 'live'
                  ? '#5EEAD4'
                  : audioStatusTone === 'error'
                    ? '#FCA5A5'
                    : '#FCD34D'
              }
            />
            <Text
              style={[
                styles.audioPillText,
                audioStatusTone === 'live' && styles.audioPillTextLive,
                audioStatusTone === 'error' && styles.audioPillTextError,
              ]}
              numberOfLines={2}>
              {audioStatusText}
            </Text>
          </View>
        ) : null}

        {routeLabel ? (
          <View style={styles.routePill}>
            <MaterialIcons
              name={isBike ? 'two-wheeler' : 'directions-car'}
              size={15}
              color="#99F6E4"
            />
            <Text style={styles.routeText} numberOfLines={1}>
              {routeLabel}
            </Text>
          </View>
        ) : null}

        {yourPrivateId ? (
          <Text style={styles.yourId}>
            Your ID: <Text style={styles.yourIdMono}>{yourPrivateId}</Text>
          </Text>
        ) : null}
      </View>

      {/* Call Waiting popup card (when a 2nd call arrives while talking) */}
      {waitingCall ? (
        <View style={styles.waitingCard}>
          <View style={styles.waitingTop}>
            <Avatar uid={waitingCall.callerId} name={waitingCall.callerName} size={42} />
            <View style={styles.waitingTextCol}>
              <Text style={styles.waitingBadge}>INCOMING CALL</Text>
              <Text style={styles.waitingName} numberOfLines={1}>
                {waitingCall.callerName}
              </Text>
              {waitingCall.routeLabel ? (
                <Text style={styles.waitingRoute} numberOfLines={1}>
                  {waitingCall.routeLabel}
                </Text>
              ) : null}
            </View>
          </View>
          <View style={styles.waitingActions}>
            <Pressable
              onPress={onDeclineWaiting}
              style={({ pressed }) => [styles.waitBtn, styles.waitDecline, pressed && styles.btnPressed]}>
              <MaterialIcons name="call-end" size={16} color="#FFFFFF" />
              <Text style={styles.waitBtnText}>Decline</Text>
            </Pressable>
            <Pressable
              onPress={onHoldAndAcceptWaiting}
              style={({ pressed }) => [styles.waitBtn, styles.waitHoldAccept, pressed && styles.btnPressed]}>
              <MaterialIcons name="pause-circle-filled" size={16} color="#0A0A0C" />
              <Text style={[styles.waitBtnText, { color: '#0A0A0C' }]}>Hold &amp; Accept</Text>
            </Pressable>
            <Pressable
              onPress={onEndAndAcceptWaiting}
              style={({ pressed }) => [styles.waitBtn, styles.waitEndAccept, pressed && styles.btnPressed]}>
              <MaterialIcons name="call" size={16} color="#FFFFFF" />
              <Text style={styles.waitBtnText}>End &amp; Accept</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Bottom controls */}
      <View style={styles.bottomSection}>
        {mode === 'incoming' ? (
          <View style={styles.actionsRow}>
            <View style={styles.actionItem}>
              <Pressable
                onPress={onDecline}
                accessibilityRole="button"
                accessibilityLabel="Decline call"
                style={({ pressed }) => [
                  styles.circleBtn,
                  styles.declineBtn,
                  pressed && styles.btnPressed,
                ]}>
                <MaterialIcons name="call-end" size={32} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.actionLabel}>Decline</Text>
            </View>

            <View style={styles.actionItem}>
              <Pressable
                onPress={onAnswer}
                accessibilityRole="button"
                accessibilityLabel="Answer call"
                style={({ pressed }) => [
                  styles.circleBtn,
                  styles.acceptBtn,
                  pressed && styles.btnPressed,
                ]}>
                <MaterialIcons name="call" size={32} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.actionLabel}>Answer</Text>
            </View>
          </View>
        ) : mode === 'active' ? (
          <View style={styles.activeControlsWrap}>
            <View style={styles.utilityRow}>
              <Pressable
                onPress={onToggleMute}
                accessibilityRole="button"
                accessibilityLabel={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                style={styles.utilityItem}>
                <View style={[styles.utilityCircle, isMuted && styles.utilityCircleActive]}>
                  <MaterialIcons
                    name={isMuted ? 'mic-off' : 'mic'}
                    size={22}
                    color={isMuted ? '#0A0A0C' : '#FFFFFF'}
                  />
                </View>
                <Text style={styles.utilityLabel}>{isMuted ? 'Muted' : 'Mute'}</Text>
              </Pressable>

              <Pressable
                onPress={onToggleSpeaker}
                accessibilityRole="button"
                accessibilityLabel={isSpeaker ? 'Turn speaker off' : 'Turn speaker on'}
                style={styles.utilityItem}>
                <View style={[styles.utilityCircle, isSpeaker && styles.utilityCircleActive]}>
                  <MaterialIcons
                    name="volume-up"
                    size={22}
                    color={isSpeaker ? '#0A0A0C' : '#FFFFFF'}
                  />
                </View>
                <Text style={styles.utilityLabel}>Speaker</Text>
              </Pressable>

              {heldCall && onMergeCalls ? (
                <Pressable
                  onPress={onMergeCalls}
                  accessibilityRole="button"
                  accessibilityLabel="Merge calls"
                  style={styles.utilityItem}>
                  <View style={[styles.utilityCircle, styles.utilityCircleMerge]}>
                    <MaterialIcons name="call-merge" size={23} color="#0A0A0C" />
                  </View>
                  <Text style={styles.utilityLabel}>Merge</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={onToggleHold}
                  disabled={!canHold}
                  accessibilityRole="button"
                  accessibilityLabel={isHeld ? 'Resume call' : 'Hold call'}
                  style={[styles.utilityItem, !canHold && { opacity: 0.45 }]}>
                  <View style={[styles.utilityCircle, isHeld && styles.utilityCircleHold]}>
                    <MaterialIcons
                      name={isHeld ? 'play-arrow' : 'pause'}
                      size={23}
                      color={isHeld ? '#0A0A0C' : '#FFFFFF'}
                    />
                  </View>
                  <Text style={styles.utilityLabel}>{isHeld ? 'Resume' : 'Hold'}</Text>
                </Pressable>
              )}

              <Pressable
                onPress={onMessage}
                accessibilityRole="button"
                accessibilityLabel="Open chat message"
                style={styles.utilityItem}>
                <View style={styles.utilityCircle}>
                  <MaterialIcons name="chat" size={21} color="#FFFFFF" />
                </View>
                <Text style={styles.utilityLabel}>Chat</Text>
              </Pressable>
            </View>

            <View style={styles.actionItem}>
              <Pressable
                onPress={onEnd}
                accessibilityRole="button"
                accessibilityLabel="End call"
                style={({ pressed }) => [
                  styles.circleBtn,
                  styles.declineBtn,
                  pressed && styles.btnPressed,
                ]}>
                <MaterialIcons name="call-end" size={32} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.actionLabel}>End Call</Text>
            </View>
          </View>
        ) : (
          <View style={styles.actionItem}>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close call screen"
              style={({ pressed }) => [
                styles.circleBtn,
                styles.closeBtn,
                pressed && styles.btnPressed,
              ]}>
              <MaterialIcons name="close" size={30} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.actionLabel}>Close</Text>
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
    paddingHorizontal: Spacing.pageX,
  },
  topSection: {
    width: '100%',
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
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  topCircleSpacer: {
    width: 40,
    height: 40,
  },
  privacyPill: {
    flex: 1,
    maxWidth: 260,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
  },
  privacyText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#E4E4E7',
  },
  appTag: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    letterSpacing: 0.3,
    color: 'rgba(255, 255, 255, 0.72)',
  },
  heldBanner: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: Radius.lg,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.32)',
    marginTop: 4,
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
    fontSize: 11,
    color: '#FDE68A',
  },
  heldActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heldChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  mergeChip: {
    backgroundColor: '#5EEAD4',
  },
  heldChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#FFFFFF',
  },
  mergeChipText: {
    color: '#0A0A0C',
  },
  centerSection: {
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: 8,
  },
  groupAvatarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  groupAvatarWrap: {
    padding: 3,
    borderRadius: 48,
    backgroundColor: '#0A0A0C',
    borderWidth: 2,
    borderColor: 'rgba(94, 234, 212, 0.6)',
  },
  avatarStage: {
    width: 180,
    height: 180,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  pulseRing: {
    position: 'absolute',
    width: 132,
    height: 132,
    borderRadius: 66,
    borderWidth: 1.5,
    borderColor: 'rgba(47, 184, 156, 0.55)',
    backgroundColor: 'rgba(47, 184, 156, 0.12)',
  },
  avatarHalo: {
    padding: 4,
    borderRadius: 68,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.24)',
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
    marginBottom: 8,
  },
  participantChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginBottom: 10,
  },
  participantChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(47, 184, 156, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(47, 184, 156, 0.3)',
  },
  participantChipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11.5,
    color: '#99F6E4',
  },
  idPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(47, 184, 156, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(47, 184, 156, 0.28)',
    marginBottom: 10,
  },
  idText: {
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 12,
    color: '#99F6E4',
  },
  callingStatus: {
    fontFamily: FontFamily.semiBold,
    fontSize: 16,
    color: '#A1A1AA',
    textAlign: 'center',
    marginBottom: 12,
  },
  callingStatusLive: {
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 15,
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
  audioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '90%',
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.28)',
    marginBottom: 10,
  },
  audioPillLive: {
    backgroundColor: 'rgba(47, 184, 156, 0.14)',
    borderColor: 'rgba(47, 184, 156, 0.32)',
  },
  audioPillError: {
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
    borderColor: 'rgba(248, 113, 113, 0.35)',
  },
  audioPillText: {
    flexShrink: 1,
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: '#FDE68A',
    textAlign: 'center',
  },
  audioPillTextLive: {
    color: '#99F6E4',
  },
  audioPillTextError: {
    color: '#FCA5A5',
  },
  routePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    maxWidth: '92%',
    marginBottom: 8,
  },
  routeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  yourId: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
    marginTop: 2,
  },
  yourIdMono: {
    fontFamily: FontFamily.monoSemiBold,
    color: 'rgba(255, 255, 255, 0.78)',
  },
  waitingCard: {
    width: '100%',
    borderRadius: Radius.xl,
    padding: 14,
    backgroundColor: 'rgba(24, 24, 28, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.38)',
    gap: 12,
    marginBottom: 10,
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
    letterSpacing: 0.8,
    color: '#5EEAD4',
  },
  waitingName: {
    fontFamily: FontFamily.bold,
    fontSize: 16,
    color: '#FFFFFF',
  },
  waitingRoute: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: '#A1A1AA',
  },
  waitingActions: {
    flexDirection: 'row',
    gap: 8,
  },
  waitBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 6,
    borderRadius: Radius.full,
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
    fontSize: 11,
    color: '#FFFFFF',
  },
  bottomSection: {
    width: '100%',
    alignItems: 'center',
  },
  activeControlsWrap: {
    width: '100%',
    alignItems: 'center',
    gap: 24,
  },
  utilityRow: {
    width: '100%',
    maxWidth: 360,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  utilityItem: {
    alignItems: 'center',
    gap: 8,
  },
  utilityCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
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
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.82)',
  },
  actionsRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 12,
  },
  actionItem: {
    alignItems: 'center',
    gap: 10,
  },
  circleBtn: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineBtn: {
    backgroundColor: '#DC2626',
  },
  acceptBtn: {
    backgroundColor: '#16A34A',
  },
  closeBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  btnPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.94 }],
  },
  actionLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.9)',
  },
});
