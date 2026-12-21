import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { router, usePathname } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { BrandText } from '@/components/ui/BrandWordmark';
import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import {
  answerCallSession,
  declineCallSession,
  subscribeToIncomingCalls,
} from '@/services/calls';
import type { CallSession } from '@/types/models';
import { startIncomingRingtone } from '@/utils/ringtone';

function stopNativeVibration() {
  if (Platform.OS === 'web') return;
  try {
    Vibration.cancel();
  } catch {
    // Ignore on platforms without vibration support
  }
}

/**
 * Full-screen WhatsApp-style incoming Private ID call modal mounted globally in RootLayout.
 * Renders over every screen with concentric pulsing rings, looping ringtone, and
 * large Answer / Decline controls.
 */
export function IncomingCallBanner() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);
  const [ring1] = useState(() => new Animated.Value(0));
  const [ring2] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!uid) return;
    const unsub = subscribeToIncomingCalls(uid, (call) => {
      setIncomingCall(call);
    });
    return () => {
      unsub();
      setIncomingCall(null);
    };
  }, [uid]);

  const activeIncoming = incomingCall && incomingCall.calleeId === uid ? incomingCall : null;
  const showFullScreen = Boolean(uid && activeIncoming && pathname !== '/voice-call');

  // Looping concentric ripple animation
  useEffect(() => {
    if (!showFullScreen) {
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
  }, [showFullScreen, ring1, ring2]);

  // Looping ringtone + vibration + haptic pulse
  useEffect(() => {
    if (!showFullScreen) {
      stopNativeVibration();
      return;
    }

    const stopTone = startIncomingRingtone();
    let pulse: ReturnType<typeof setInterval> | null = null;

    if (Platform.OS !== 'web') {
      try {
        Vibration.vibrate([0, 750, 550], true);
      } catch {
        // Ignore if device blocks vibration
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      pulse = setInterval(() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      }, 1800);
    }

    return () => {
      stopTone();
      if (pulse) clearInterval(pulse);
      stopNativeVibration();
    };
  }, [showFullScreen]);

  if (!showFullScreen || !activeIncoming) {
    return null;
  }

  const handleDecline = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    stopNativeVibration();
    const id = activeIncoming.id;
    setIncomingCall(null);
    declineCallSession(id).catch(() => {});
  };

  const handleAccept = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    stopNativeVibration();
    const call = activeIncoming;
    setIncomingCall(null);
    await answerCallSession(call.id).catch(() => {});
    router.push({
      pathname: '/voice-call',
      params: {
        callId: call.id,
        role: 'callee',
        peerName: call.callerName,
        peerId: call.callerId,
        routeLabel: call.routeLabel || '',
        vehicleType: call.vehicleType || 'car',
      },
    });
  };

  const ring1Scale = ring1.interpolate({ inputRange: [0, 1], outputRange: [1, 1.85] });
  const ring1Opacity = ring1.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.45, 0.32, 0] });
  const ring2Scale = ring2.interpolate({ inputRange: [0, 1], outputRange: [1, 1.85] });
  const ring2Opacity = ring2.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0.45, 0.32, 0] });
  const isBike = activeIncoming.vehicleType === 'bike';

  return (
    <Modal
      visible={showFullScreen}
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleDecline}>
      <LinearGradient
        colors={['#0A0A0C', '#16161A', '#070709']}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={[
          styles.screen,
          {
            paddingTop: Math.max(insets.top, 24) + 18,
            paddingBottom: Math.max(insets.bottom, 24) + 28,
          },
        ]}>
        {/* Top encrypted label */}
        <View style={styles.topSection}>
          <View style={styles.privacyPill}>
            <MaterialIcons name="lock" size={13} color="#D4D4D8" />
            <Text style={styles.privacyText}>Private ID Call · No phone number shared</Text>
          </View>
          <BrandText tone="dark" style={styles.appTag}>GoTogether Voice Call</BrandText>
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
              <Avatar
                uid={activeIncoming.callerId}
                name={activeIncoming.callerName}
                size={124}
              />
            </View>
          </View>

          <Text style={styles.callerName} numberOfLines={2}>
            {activeIncoming.callerName}
          </Text>
          <Text style={styles.callingStatus}>Incoming voice call...</Text>

          {activeIncoming.routeLabel ? (
            <View style={styles.routePill}>
              <MaterialIcons
                name={isBike ? 'two-wheeler' : 'directions-car'}
                size={15}
                color="#99F6E4"
              />
              <Text style={styles.routeText} numberOfLines={1}>
                {activeIncoming.routeLabel}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Bottom WhatsApp-style circular Decline & Answer buttons */}
        <View style={styles.actionsRow}>
          <View style={styles.actionItem}>
            <Pressable
              onPress={handleDecline}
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
              onPress={handleAccept}
              accessibilityRole="button"
              accessibilityLabel="Accept call"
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
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.pageX + 8,
  },
  topSection: {
    alignItems: 'center',
    gap: 10,
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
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
    fontSize: 12,
    color: '#E4E4E7',
  },
  appTag: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    letterSpacing: 0.4,
    color: 'rgba(255, 255, 255, 0.72)',
  },
  centerSection: {
    alignItems: 'center',
    width: '100%',
  },
  avatarStage: {
    width: 180,
    height: 180,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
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
    fontSize: 30,
    lineHeight: 36,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 6,
  },
  callingStatus: {
    fontFamily: FontFamily.semiBold,
    fontSize: 16,
    color: '#A1A1AA',
    marginBottom: 14,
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
  },
  routeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.9)',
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
