import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { BrandText } from '@/components/ui/BrandWordmark';
import { FontFamily, Radius, Spacing } from '@/constants/theme';

export type CallAudioTone = 'idle' | 'live' | 'error';

interface CallScreenLayoutProps {
  /** Peer avatar lookup id & display name */
  peerId?: string;
  peerName: string;
  /** Optional Private ID string like GT-AB12CD */
  peerPrivateId?: string | null;
  /** Current status label shown under caller name */
  statusText: string;
  statusTone?: 'default' | 'live' | 'error';
  /** Optional route summary pill */
  routeLabel?: string;
  vehicleType?: 'car' | 'bike';
  /** Pulsing emerald rings when ringing / connecting */
  pulse?: boolean;
  /** Optional subtle audio connection pill shown during active call */
  audioStatusText?: string | null;
  audioStatusTone?: CallAudioTone;
  /** Optional own Private ID footer hint */
  yourPrivateId?: string | null;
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
  onToggleMute?: () => void;
  onToggleSpeaker?: () => void;
  onMessage?: () => void;
  onEnd?: () => void;
  onClose?: () => void;
}

/**
 * Single shared obsidian full-screen call layout used by both:
 * - `IncomingCallBanner` (live in-app incoming call overlay)
 * - `/voice-call` (outgoing, answered, notification-launched, and ended calls)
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
  onBack,
  onSafety,
  mode,
  onAnswer,
  onDecline,
  isMuted = false,
  isSpeaker = false,
  onToggleMute,
  onToggleSpeaker,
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

      {/* Top privacy bar */}
      <View style={styles.topSection}>
        <View style={styles.topBar}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back to chat"
              style={({ pressed }) => [styles.topCircleBtn, pressed && styles.btnPressed]}>
              <MaterialIcons name="arrow-back" size={20} color="#E4E4E7" />
            </Pressable>
          ) : (
            <View style={styles.topCircleSpacer} />
          )}

          <View style={styles.privacyPill}>
            <MaterialIcons name="lock" size={13} color="#99F6E4" />
            <Text style={styles.privacyText} numberOfLines={1}>
              Private ID Call · Mobile Hidden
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
      </View>

      {/* Center caller showcase with pulsing sonar rings */}
      <View style={styles.centerSection}>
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
          <View style={styles.avatarHalo}>
            <Avatar uid={peerId} name={peerName} size={124} />
          </View>
        </View>

        <Text style={styles.callerName} numberOfLines={2}>
          {peerName}
        </Text>

        {peerPrivateId ? (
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
                    size={24}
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
                    size={24}
                    color={isSpeaker ? '#0A0A0C' : '#FFFFFF'}
                  />
                </View>
                <Text style={styles.utilityLabel}>Speaker</Text>
              </Pressable>

              <Pressable
                onPress={onMessage}
                accessibilityRole="button"
                accessibilityLabel="Open chat message"
                style={styles.utilityItem}>
                <View style={styles.utilityCircle}>
                  <MaterialIcons name="chat" size={22} color="#FFFFFF" />
                </View>
                <Text style={styles.utilityLabel}>Message</Text>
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
  centerSection: {
    alignItems: 'center',
    width: '100%',
    paddingHorizontal: 8,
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
  callerName: {
    fontFamily: FontFamily.bold,
    fontSize: 29,
    lineHeight: 35,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 8,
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
  bottomSection: {
    width: '100%',
    alignItems: 'center',
  },
  activeControlsWrap: {
    width: '100%',
    alignItems: 'center',
    gap: 28,
  },
  utilityRow: {
    width: '100%',
    maxWidth: 320,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  utilityItem: {
    alignItems: 'center',
    gap: 8,
  },
  utilityCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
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
