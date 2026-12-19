import { MaterialIcons } from '@expo/vector-icons';
import { router, usePathname } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import {
  answerCallSession,
  declineCallSession,
  subscribeToIncomingCalls,
} from '@/services/calls';
import type { CallSession } from '@/types/models';

/**
 * Global live incoming Private ID call banner mounted in RootLayout.
 * Shows whenever another member calls the signed-in user (and user is not already in /voice-call).
 */
export function IncomingCallBanner() {
  const { user } = useAuth();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [incomingCall, setIncomingCall] = useState<CallSession | null>(null);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeToIncomingCalls(user.uid, (call) => {
      setIncomingCall(call);
    });
    return () => {
      unsub();
      setIncomingCall(null);
    };
  }, [user]);

  if (!user || !incomingCall || pathname === '/voice-call') {
    return null;
  }

  const handleDecline = async () => {
    const id = incomingCall.id;
    setIncomingCall(null);
    declineCallSession(id).catch(() => {});
  };

  const handleAccept = async () => {
    const call = incomingCall;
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
    <View style={[styles.wrap, { top: Math.max(insets.top, 12) }]} pointerEvents="box-none">
      <View style={[styles.card, Shadow.nav]}>
        <View style={styles.iconCircle}>
          <MaterialIcons name="ring-volume" size={22} color={Palette.onPrimary} />
        </View>
        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={1}>
            {incomingCall.callerName}
          </Text>
          <Text style={styles.sub} numberOfLines={1}>
            Private ID Call{incomingCall.routeLabel ? ` • ${incomingCall.routeLabel}` : ''}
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
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: Spacing.pageX,
    right: Spacing.pageX,
    zIndex: 999,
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
