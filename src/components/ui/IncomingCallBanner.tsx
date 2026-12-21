import * as Haptics from 'expo-haptics';
import { router, usePathname } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Modal, Platform, Vibration } from 'react-native';

import { CallScreenLayout } from '@/components/ui/CallScreenLayout';
import { useActiveCall } from '@/providers/ActiveCallProvider';
import { useAuth } from '@/providers/AuthProvider';
import {
  answerCallSession,
  declineCallSession,
  markCallRinging,
  subscribeToIncomingCalls,
} from '@/services/calls';
import { dismissCallNotification } from '@/services/push-notifications';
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
 * Full-screen incoming Private ID call modal mounted globally in RootLayout.
 * Shares the exact same `CallScreenLayout` as `/voice-call` so every call screen is identical.
 */
export function IncomingCallBanner() {
  const { user, profile } = useAuth();
  const { isCallLive } = useActiveCall();
  const uid = user?.uid ?? null;
  const pathname = usePathname();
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
  // When already in a live call (even minimized as popup), ActiveCallProvider handles Call Waiting!
  const showFullScreen = Boolean(
    uid && activeIncoming && pathname !== '/voice-call' && !isCallLive
  );

  // Acknowledge ringing so caller transitions from "Calling..." -> "Ringing..."
  const activeIncomingId = activeIncoming?.id;
  const activeAlreadyRinging = Boolean(activeIncoming?.calleeRingingAt);
  useEffect(() => {
    if (!showFullScreen || !activeIncomingId || activeAlreadyRinging) return;
    markCallRinging(activeIncomingId).catch(() => {});
  }, [showFullScreen, activeIncomingId, activeAlreadyRinging]);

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
    dismissCallNotification(id).catch(() => {});
    declineCallSession(id).catch(() => {});
  };

  const handleAccept = async () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    stopNativeVibration();
    const call = activeIncoming;
    setIncomingCall(null);
    dismissCallNotification(call.id).catch(() => {});
    await answerCallSession(call.id).catch(() => {});
    router.push({
      pathname: '/voice-call',
      params: {
        callId: call.id,
        role: 'callee',
        peerName: call.callerName,
        peerId: call.callerId,
        peerPrivateId: call.callerPrivateId || '',
        routeLabel: call.routeLabel || '',
        vehicleType: call.vehicleType || 'car',
      },
    });
  };

  return (
    <Modal
      visible={showFullScreen}
      transparent={false}
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleDecline}>
      <CallScreenLayout
        peerId={activeIncoming.callerId}
        peerName={activeIncoming.callerName}
        peerPrivateId={activeIncoming.callerPrivateId}
        statusText="Incoming voice call..."
        routeLabel={activeIncoming.routeLabel}
        vehicleType={activeIncoming.vehicleType === 'bike' ? 'bike' : 'car'}
        yourPrivateId={profile?.privateId}
        pulse
        mode="incoming"
        onDecline={handleDecline}
        onAnswer={handleAccept}
      />
    </Modal>
  );
}
