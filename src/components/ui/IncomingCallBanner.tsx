import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';

import { useActiveCall } from '@/providers/ActiveCallProvider';
import { useAuth } from '@/providers/AuthProvider';
import {
  markCallRinging,
  subscribeToIncomingCalls,
} from '@/services/calls';
import { openVoiceCall } from '@/utils/navigation';

/**
 * Global zero-UI incoming call coordinator mounted in RootLayout.
 * Routes straight into the SINGLE `/voice-call` screen (NO separate `<Modal>`,
 * NO duplicate ringtone, NO flash/flicker when tapping Answer!).
 */
export function IncomingCallBanner() {
  const { user } = useAuth();
  const { activeCallId, isCallLive, openIncomingCall } = useActiveCall();
  const uid = user?.uid ?? null;
  const pathname = usePathname();
  const handledIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!uid) {
      handledIdsRef.current.clear();
      return;
    }
    const unsub = subscribeToIncomingCalls(uid, (call) => {
      if (!call || call.calleeId !== uid || call.status !== 'ringing') return;
      // When already in a live call, ActiveCallProvider shows Call Waiting in-place.
      if (isCallLive) return;
      // Never re-open a call we already presented (prevents bounce-back after Minimize/Decline).
      if (activeCallId === call.id || handledIdsRef.current.has(call.id)) return;

      handledIdsRef.current.add(call.id);
      if (!call.calleeRingingAt) {
        markCallRinging(call.id).catch(() => {});
      }

      // Populate ActiveCallProvider synchronously (0ms render) then open the single /voice-call screen
      openIncomingCall({
        callId: call.id,
        peerId: call.callerId,
        peerName: call.callerName,
        peerPrivateId: call.callerPrivateId,
        routeLabel: call.routeLabel,
        vehicleType: call.vehicleType === 'bike' ? 'bike' : 'car',
        initialSession: call,
      });

      if (pathname !== '/voice-call') {
        openVoiceCall({
          callId: call.id,
          role: 'callee',
          resume: '1',
        });
      }
    });
    return () => {
      unsub();
    };
  }, [uid, isCallLive, activeCallId, pathname, openIncomingCall]);

  return null;
}
