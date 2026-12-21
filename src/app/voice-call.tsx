import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect } from 'react';
import { Platform } from 'react-native';

import {
  CallScreenLayout,
  type CallAudioTone,
  type HeldCallSummary,
} from '@/components/ui/CallScreenLayout';
import { formatCallTimer, useActiveCall } from '@/providers/ActiveCallProvider';
import { useAuth } from '@/providers/AuthProvider';
import { safeBack, setVoiceCallRouteActive } from '@/utils/navigation';

function formatCallId(uid?: string): string {
  if (!uid) return 'GT-PRIVATE';
  return `GT-${uid.slice(0, 6).toUpperCase()}`;
}

/**
 * Full-screen obsidian voice call UI backed by the global `ActiveCallProvider`.
 * Leaving this screen (Back / Chat / Safety / switching apps) NEVER cuts the call —
 * audio continues with the floating popup pill and persistent mobile notification bar.
 */
export default function VoiceCallScreen() {
  const {
    callId: paramCallId,
    role: paramRole,
    conversationId,
    peerName: paramPeerName,
    peerId: paramPeerId,
    peerPrivateId: paramPeerPrivateId,
    routeLabel: paramRouteLabel,
    vehicleType: paramVehicleType,
    resume,
  } = useLocalSearchParams<{
    callId?: string;
    role?: 'caller' | 'callee';
    conversationId?: string;
    peerName?: string;
    peerId?: string;
    peerPrivateId?: string;
    routeLabel?: string;
    vehicleType?: string;
    resume?: string;
  }>();
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const call = useActiveCall();

  // Mark `/voice-call` as the single mounted instance so duplicates update in-place.
  useEffect(() => {
    setVoiceCallRouteActive(true);
    return () => {
      setVoiceCallRouteActive(false);
    };
  }, []);

  // Start outgoing, attach incoming, OR reattach seamlessly after Activity recreation!
  // Includes `uid` so cold-start taps on the notification retry once Auth finishes hydrating.
  useEffect(() => {
    if (resume === '1' && paramCallId) {
      if (!uid) return;
      call.reattachCall(paramCallId).catch(() => {});
      return;
    }
    if (resume === '1') return;
    if (paramRole === 'callee' && paramCallId) {
      call.openIncomingCall({
        callId: paramCallId,
        peerId: paramPeerId,
        peerName: paramPeerName,
        peerPrivateId: paramPeerPrivateId,
        routeLabel: paramRouteLabel,
        vehicleType: paramVehicleType === 'bike' ? 'bike' : 'car',
      });
    } else if (paramPeerId && !paramCallId) {
      call.startOutgoingCall({
        peerId: paramPeerId,
        peerName: paramPeerName,
        peerPrivateId: paramPeerPrivateId,
        conversationId,
        routeLabel: paramRouteLabel,
        vehicleType: paramVehicleType === 'bike' ? 'bike' : 'car',
      });
    }
    // Intentionally attach once per route entry / auth hydration; NEVER disconnect on unmount!
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramCallId, paramRole, paramPeerId, resume, uid]);

  const { session, activeRole, heldCall, waitingCall } = call;
  const isCallee = activeRole === 'callee';
  const isMerged = Boolean(session?.mergedIntoRoom && session?.participants?.length);
  const timerLabel = formatCallTimer(call.seconds);
  const isRestoringCall = Boolean(resume === '1' && !session && !call.errorMsg);

  const statusLabel = call.errorMsg
    ? call.errorMsg
    : isRestoringCall || call.isReattaching
      ? 'Reconnecting call...'
      : !session
        ? 'Calling...'
      : session.status === 'ringing'
        ? isCallee
          ? 'Incoming voice call...'
          : session.calleeRingingAt
            ? 'Ringing...'
            : 'Calling...'
        : session.status === 'accepted'
          ? call.isLocalHold
            ? `On Hold · ${timerLabel}`
            : call.isRemoteHold
              ? `${call.peerName.split(/\s+/)[0]} put you on hold`
              : isMerged
                ? `${timerLabel} · ${Math.max(call.participantCount, session.participants?.length ?? 2)} on call`
                : timerLabel
          : session.status === 'declined'
            ? 'Call declined'
            : session.status === 'busy'
              ? 'User busy'
              : session.status === 'missed'
                ? 'No answer'
                : 'Call ended';

  const statusTone = call.errorMsg
    ? 'error'
    : call.effectiveHold
      ? 'hold'
      : session?.status === 'accepted'
        ? 'live'
        : 'default';

  const detailLower = (call.audioDetail || '').toLowerCase();
  const isReconnectingOrWeak =
    detailLower.includes('reconnect') || detailLower.includes('weak');

  let noticeText: string | null = null;
  let noticeTone: CallAudioTone = 'idle';

  if (session?.status === 'accepted' && !call.effectiveHold) {
    if (call.audioStatus === 'error' && call.audioDetail) {
      noticeText = call.audioDetail;
      noticeTone = 'error';
    } else if (Platform.OS === 'web' && call.micReady === false) {
      noticeText = 'Allow microphone access to speak';
      noticeTone = 'error';
    } else if (call.audioStatus === 'dev_build_needed' && call.audioDetail) {
      noticeText = call.audioDetail;
      noticeTone = 'idle';
    } else if (isReconnectingOrWeak && call.audioDetail) {
      noticeText = call.audioDetail;
      noticeTone = 'live';
    }
  }

  const showCalleeAnswer = isCallee && session?.status === 'ringing';
  const layoutMode = showCalleeAnswer ? 'incoming' : call.isCallClosed ? 'ended' : 'active';
  const shouldPulse = !session || session.status === 'ringing';

  const heldSummary: HeldCallSummary | null = heldCall
    ? {
        peerName: heldCall.peerName,
        peerId: heldCall.peerId,
        durationLabel: formatCallTimer(heldCall.seconds),
      }
    : null;

  const handleMinimize = () => {
    if (call.isCallClosed) {
      call.clearClosedCall();
    }
    safeBack('/(tabs)/chat');
  };

  const handleDecline = async () => {
    await call.declineActiveCall();
    safeBack('/(tabs)/chat');
  };

  const handleEnd = async () => {
    const resumedFromHold = await call.endActiveCall();
    if (!resumedFromHold) {
      safeBack('/(tabs)/chat');
    }
  };

  const handleClose = () => {
    call.clearClosedCall();
    safeBack('/(tabs)/chat');
  };

  return (
    <CallScreenLayout
      peerId={call.peerId}
      peerName={isRestoringCall && !call.peerId ? 'Active Call' : call.peerName}
      peerPrivateId={
        isRestoringCall && !call.peerId
          ? null
          : call.peerPrivateId || formatCallId(call.peerId)
      }
      statusText={statusLabel}
      statusTone={statusTone}
      routeLabel={call.routeLabel}
      vehicleType={call.vehicleType}
      pulse={shouldPulse}
      noticeText={noticeText}
      noticeTone={noticeTone}
      mergedParticipants={isMerged ? session?.participants ?? null : null}
      heldCall={heldSummary}
      onSwapCalls={call.swapCalls}
      onMergeCalls={call.mergeCalls}
      waitingCall={
        waitingCall
          ? {
              callerName: waitingCall.callerName,
              callerId: waitingCall.callerId,
              routeLabel: waitingCall.routeLabel,
            }
          : null
      }
      onDeclineWaiting={call.declineWaitingCall}
      onHoldAndAcceptWaiting={call.holdAndAcceptWaiting}
      onEndAndAcceptWaiting={call.endAndAcceptWaiting}
      onBack={handleMinimize}
      onSafety={() => router.push('/safety-sos')}
      mode={layoutMode}
      onAnswer={call.acceptActiveCall}
      onDecline={handleDecline}
      isMuted={call.isMuted}
      isSpeaker={call.isSpeaker}
      isHeld={call.isLocalHold}
      canHold={session?.status === 'accepted'}
      onToggleMute={call.toggleMute}
      onToggleSpeaker={call.toggleSpeaker}
      onToggleHold={call.toggleHold}
      onMessage={handleMinimize}
      onEnd={handleEnd}
      onClose={handleClose}
    />
  );
}
