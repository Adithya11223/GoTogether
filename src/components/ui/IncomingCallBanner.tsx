import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, usePathname } from 'expo-router';
import React, { useEffect, useState, useMemo } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import {
  answerCallSession,
  declineCallSession,
  subscribeToIncomingCalls,
} from '@/services/calls';
import type { CallSession } from '@/types/models';
import { startWebRingtone } from '@/utils/ringtone';

function stopNativeVibration() {
  if (Platform.OS === 'web') return;
  try {
    Vibration.cancel();
  } catch {
    // Ignore on platforms without vibration support
  }
}

/**
 * Global live incoming Private ID call modal banner mounted in RootLayout.
 * Uses a transparent Modal so it always renders above native Stack screens and modals.
 */
export function IncomingCallBanner() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);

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
  const showBanner = Boolean(uid && activeIncoming && pathname !== '/voice-call');

  // Ring vibration + haptic pulse on native, subtle Web Audio ringtone on web
  useEffect(() => {
    if (!showBanner) {
      stopNativeVibration();
      return;
    }

    const stopTone = startWebRingtone('incoming');
    let pulse: ReturnType<typeof setInterval> | null = null;

    if (Platform.OS !== 'web') {
      try {
        Vibration.vibrate([0, 700, 600], true);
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
  }, [showBanner]);

  if (!showBanner || !activeIncoming) {
    return null;
  }

  const handleDecline = () => {
    stopNativeVibration();
    const id = activeIncoming.id;
    setIncomingCall(null);
    declineCallSession(id).catch(() => {});
  };

  const handleAccept = async () => {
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

  return (
    <Modal
      visible={showBanner}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleDecline}>
      <View style={styles.overlay} pointerEvents="box-none">
        <View style={[styles.wrap, { top: Math.max(insets.top, 16) }]} pointerEvents="box-none">
          <View style={[styles.card, Shadow.nav]}>
            <Avatar
              uid={activeIncoming.callerId}
              name={activeIncoming.callerName}
              size={44}
            />
            <View style={styles.info}>
              <Text style={styles.title} numberOfLines={1}>
                {activeIncoming.callerName}
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                Incoming Private ID Call
                {activeIncoming.routeLabel ? ` • ${activeIncoming.routeLabel}` : ''}
              </Text>
            </View>
            <Pressable
              onPress={handleDecline}
              accessibilityLabel="Decline call"
              style={styles.declineBtn}>
              <MaterialIcons name="call-end" size={20} color={Palette.onError} />
            </Pressable>
            <Pressable
              onPress={handleAccept}
              accessibilityLabel="Accept call"
              style={styles.acceptBtn}>
              <MaterialIcons name="call" size={20} color={Palette.onPrimary} />
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  wrap: {
    position: 'absolute',
    left: Spacing.pageX,
    right: Spacing.pageX,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.xl,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1.5,
    borderColor: Palette.primary,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: { flex: 1, minWidth: 0 },
  title: { fontFamily: FontFamily.bold, fontSize: 15, color: Palette.onSurface },
  sub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  declineBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
