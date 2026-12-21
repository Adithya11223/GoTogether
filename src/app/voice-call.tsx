import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Vibration } from 'react-native';

import {
  CallScreenLayout,
  type CallAudioTone,
  type HeldCallSummary,
} from '@/components/ui/CallScreenLayout';
import { useAuth } from '@/providers/AuthProvider';
import {
  answerCallSession,
  declineCallSession,
  endCallSession,
  markCallRinging,
  mergeCallsIntoConference,
  requestLiveKitCallToken,
  setCallHold,
  startCallSession,
  subscribeToAllIncomingCalls,
  subscribeToCallSession,
} from '@/services/calls';
import { ensurePermission } from '@/services/permissions';
import { dismissCallNotification } from '@/services/push-notifications';
import { getUserProfile } from '@/services/users';
import {
  createVoiceEngine,
  type VoiceEngineController,
  type VoiceEngineState,
} from '@/services/voice-engine';
import type { CallParticipant, CallSession, VehicleType } from '@/types/models';
import { safeBack } from '@/utils/navigation';
import { startIncomingRingtone, startWebRingtone } from '@/utils/ringtone';

function stopNativeVibration() {
  if (Platform.OS === 'web') return;
  try {
    Vibration.cancel();
  } catch {
    // Ignore on platforms without vibration support
  }
}

function formatCallId(uid?: string): string {
  if (!uid) return 'GT-PRIVATE';
  return `GT-${uid.slice(0, 6).toUpperCase()}`;
}

function formatTimer(totalSec: number): string {
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

interface HeldCallState {
  call: CallSession;
  role: 'caller' | 'callee';
  peerName: string;
  peerId?: string;
  peerPrivateId?: string;
  seconds: number;
}

export default function VoiceCallScreen() {
  const {
    callId: initialCallId,
    role: initialRole,
    conversationId,
    peerName: initialPeerName,
    peerId: initialPeerId,
    peerPrivateId: initialPeerPrivateId,
    routeLabel: initialRouteLabel,
    vehicleType,
  } = useLocalSearchParams<{
    callId?: string;
    role?: 'caller' | 'callee';
    conversationId?: string;
    peerName?: string;
    peerId?: string;
    peerPrivateId?: string;
    routeLabel?: string;
    vehicleType?: string;
  }>();
  const { user, profile } = useAuth();

  const [session, setSession] = useState<CallSession | null>(null);
  const [activeCallId, setActiveCallId] = useState<string | null>(initialCallId || null);
  const [activeRole, setActiveRole] = useState<'caller' | 'callee'>(
    initialRole === 'callee' ? 'callee' : 'caller'
  );
  const [displayPeerOverride, setDisplayPeerOverride] = useState<{
    name?: string;
    id?: string;
    privateId?: string;
    routeLabel?: string;
  } | null>(null);

  const [heldCall, setHeldCall] = useState<HeldCallState | null>(null);
  const [waitingCall, setWaitingCall] = useState<CallSession | null>(null);

  const [audioStatus, setAudioStatus] = useState<VoiceEngineState>('idle');
  const [audioDetail, setAudioDetail] = useState<string>('');
  const [participantCount, setParticipantCount] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(Platform.OS === 'android');
  const [isLocalHold, setIsLocalHold] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micReady, setMicReady] = useState<boolean | null>(null);
  const [peerPrivateId, setPeerPrivateId] = useState<string | null>(initialPeerPrivateId || null);

  const startedRef = useRef(false);
  const voiceEngineRef = useRef<VoiceEngineController | null>(null);

  const isCallee = activeRole === 'callee';
  const mode: VehicleType = vehicleType === 'bike' ? 'bike' : 'car';
  const currentPeerId =
    displayPeerOverride?.id ||
    initialPeerId ||
    (isCallee ? session?.callerId : session?.calleeId) ||
    undefined;

  // Compute the active LiveKit room (auto-switches cleanly when merged into a conference room!)
  const targetRoomName = session?.mergedIntoRoom || session?.roomName || null;
  const isRemoteHeld = Boolean(
    session?.heldBy && user?.uid && session.heldBy.some((id) => id !== user.uid)
  );
  const effectiveHold = isLocalHold || isRemoteHeld;

  // Dismiss any lingering incoming-call OS banner once accepted/declined/ended
  useEffect(() => {
    if (activeCallId && session?.status && session.status !== 'ringing') {
      dismissCallNotification(activeCallId).catch(() => {});
    }
  }, [activeCallId, session?.status]);

  // Acknowledge ringing on callee side so caller switches from "Calling..." -> "Ringing..."
  useEffect(() => {
    if (!isCallee || !activeCallId || session?.status !== 'ringing' || session?.calleeRingingAt) {
      return;
    }
    markCallRinging(activeCallId).catch(() => {});
  }, [isCallee, activeCallId, session?.status, session?.calleeRingingAt]);

  // Fetch the peer's real GoTogether Private ID (GT-XXXXXX)
  useEffect(() => {
    if (!currentPeerId) return;
    let active = true;
    getUserProfile(currentPeerId)
      .then((p) => {
        if (active && p?.privateId) setPeerPrivateId(p.privateId);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentPeerId]);

  // Caller: create live ringing call session in Firestore
  useEffect(() => {
    if (initialRole === 'callee' || initialCallId || !user || !initialPeerId || startedRef.current) {
      return;
    }
    startedRef.current = true;
    startCallSession({
      callerId: user.uid,
      callerName: profile?.fullName || user.displayName || 'GoTogether Member',
      callerPrivateId: profile?.privateId,
      calleeId: initialPeerId,
      calleeName: initialPeerName || 'GoTogether Member',
      conversationId,
      routeLabel: initialRouteLabel,
      vehicleType: mode,
    })
      .then((created) => {
        setSession(created);
        setActiveCallId(created.id);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to start call.');
      });
  }, [
    initialRole,
    initialCallId,
    user,
    initialPeerId,
    initialPeerName,
    profile,
    conversationId,
    initialRouteLabel,
    mode,
  ]);

  // Subscribe to real-time call status updates (calling -> ringing -> accepted -> hold -> merged -> ended)
  useEffect(() => {
    if (!activeCallId) return;
    const unsub = subscribeToCallSession(activeCallId, (next) => {
      setSession(next);
    });
    return unsub;
  }, [activeCallId]);

  // Call Waiting: listen for any OTHER incoming call while already on /voice-call
  useEffect(() => {
    if (!user?.uid) return;
    const unsub = subscribeToAllIncomingCalls(user.uid, (calls) => {
      const other = calls.find(
        (c) => c.id !== activeCallId && c.id !== heldCall?.call.id
      );
      setWaitingCall(other ?? null);
      if (other && !other.calleeRingingAt) {
        markCallRinging(other.id).catch(() => {});
      }
    });
    return unsub;
  }, [user?.uid, activeCallId, heldCall?.call.id]);

  // Subtle vibration pulse for Call Waiting without blasting full ringtone
  useEffect(() => {
    if (!waitingCall || Platform.OS === 'web') return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    const iv = setInterval(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }, 3000);
    return () => clearInterval(iv);
  }, [waitingCall]);

  // Request LiveKit room token and connect two-way (or merged conference) audio.
  // Automatically reconnects into the new room when `mergedIntoRoom` changes!
  useEffect(() => {
    if (session?.status !== 'accepted' || !targetRoomName) return;
    let active = true;
    const engine = createVoiceEngine({
      onStateChange: (state, detail) => {
        if (!active) return;
        setAudioStatus(state);
        setAudioDetail(detail || '');
      },
      onParticipantCount: (count) => {
        if (active) setParticipantCount(count);
      },
    });
    voiceEngineRef.current = engine;

    const startAudio = async () => {
      if (Platform.OS === 'web' || Platform.OS === 'android') {
        const ok = await ensurePermission('microphone', { silent: true });
        if (!active) return;
        setMicReady(ok);
        if (Platform.OS === 'web' && !ok) {
          setAudioStatus('error');
          setAudioDetail('Microphone permission blocked in browser. Allow Mic and call again.');
          return;
        }
        if (Platform.OS === 'android' && !ok) {
          const nativeInfo = await import('expo-constants').then(
            (m) => m.default.executionEnvironment !== m.ExecutionEnvironment.StoreClient
          );
          if (nativeInfo) {
            setAudioStatus('error');
            setAudioDetail('Microphone permission required for voice calls. Enable it in Settings.');
            return;
          }
        }
      }

      setAudioStatus('connecting');
      setAudioDetail(
        session.mergedIntoRoom ? 'Joining merged call...' : 'Connecting secure voice audio...'
      );
      const tokRes = await requestLiveKitCallToken(targetRoomName);
      if (!active) return;
      if (!tokRes.data) {
        setAudioStatus('error');
        setAudioDetail(tokRes.error || 'Unable to connect voice audio right now. Please try again.');
        return;
      }
      await engine.connect(tokRes.data.serverUrl, tokRes.data.token);
      if (effectiveHold) {
        await engine.setHold(true).catch(() => {});
      }
    };

    startAudio();

    return () => {
      active = false;
      engine.disconnect().catch(() => {});
      if (voiceEngineRef.current === engine) {
        voiceEngineRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.status, targetRoomName]);

  // Keep engine hold state in sync whenever local OR remote hold changes
  useEffect(() => {
    voiceEngineRef.current?.setHold(effectiveHold).catch(() => {});
  }, [effectiveHold]);

  // Ringing ringtone/vibration pulse on native + Web Audio ringtone/ringback on web
  useEffect(() => {
    if (session?.status !== 'ringing') {
      stopNativeVibration();
      return;
    }

    const stopTone = isCallee ? startIncomingRingtone() : startWebRingtone('outgoing');
    let pulse: ReturnType<typeof setInterval> | null = null;

    if (Platform.OS !== 'web') {
      if (isCallee) {
        try {
          Vibration.vibrate([0, 750, 550], true);
        } catch {
          // Ignore if device blocks vibration
        }
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      pulse = setInterval(() => {
        Haptics.impactAsync(
          isCallee ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light
        ).catch(() => {});
      }, 1800);
    }

    return () => {
      stopTone();
      if (pulse) clearInterval(pulse);
      stopNativeVibration();
    };
  }, [session?.status, isCallee]);

  // Auto-mark unanswered call as missed after 60 seconds on caller side
  useEffect(() => {
    if (isCallee || !activeCallId || session?.status !== 'ringing') return;
    const timeout = setTimeout(() => {
      endCallSession(activeCallId, 'missed').catch(() => {});
    }, 60_000);
    return () => clearTimeout(timeout);
  }, [isCallee, activeCallId, session?.status]);

  // Tick call timer while accepted (and held call timer in background)
  useEffect(() => {
    if (session?.status !== 'accepted' && !heldCall) return;
    const timer = setInterval(() => {
      if (session?.status === 'accepted') setSeconds((s) => s + 1);
      setHeldCall((prev) => (prev ? { ...prev, seconds: prev.seconds + 1 } : null));
    }, 1000);
    return () => clearInterval(timer);
  }, [session?.status, heldCall]);

  const handleToggleMute = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsMuted((prev) => {
      const next = !prev;
      voiceEngineRef.current?.setMuted(next).catch(() => {});
      return next;
    });
  };

  const handleToggleSpeaker = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsSpeaker((prev) => {
      const next = !prev;
      voiceEngineRef.current?.setSpeaker(next).catch(() => {});
      return next;
    });
  };

  const handleToggleHold = async () => {
    if (!activeCallId || !user?.uid || session?.status !== 'accepted') return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const next = !isLocalHold;
    setIsLocalHold(next);
    await setCallHold(activeCallId, user.uid, next);
  };

  const handleAccept = async () => {
    if (!activeCallId) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    stopNativeVibration();
    dismissCallNotification(activeCallId).catch(() => {});
    await answerCallSession(activeCallId).catch(() => {});
  };

  const handleDecline = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    stopNativeVibration();
    voiceEngineRef.current?.disconnect().catch(() => {});
    if (activeCallId) {
      dismissCallNotification(activeCallId).catch(() => {});
      await declineCallSession(activeCallId).catch(() => {});
    }
    safeBack('/(tabs)/chat');
  };

  const handleEnd = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    stopNativeVibration();
    voiceEngineRef.current?.disconnect().catch(() => {});
    if (activeCallId && session && session.status !== 'ended' && session.status !== 'declined') {
      dismissCallNotification(activeCallId).catch(() => {});
      await endCallSession(activeCallId, session.status === 'ringing' ? 'missed' : 'ended').catch(
        () => {}
      );
    }
    // If there was a call on hold, automatically resume it just like WhatsApp/Phone!
    if (heldCall && user?.uid) {
      const resume = heldCall;
      setHeldCall(null);
      setIsLocalHold(false);
      await setCallHold(resume.call.id, user.uid, false);
      setSession(resume.call);
      setActiveCallId(resume.call.id);
      setActiveRole(resume.role);
      setSeconds(resume.seconds);
      setDisplayPeerOverride({
        name: resume.peerName,
        id: resume.peerId,
        privateId: resume.peerPrivateId,
        routeLabel: resume.call.routeLabel,
      });
      setPeerPrivateId(resume.peerPrivateId || null);
      return;
    }
    safeBack('/(tabs)/chat');
  };

  // Call Waiting actions
  const handleDeclineWaiting = async () => {
    if (!waitingCall) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const id = waitingCall.id;
    setWaitingCall(null);
    dismissCallNotification(id).catch(() => {});
    await declineCallSession(id, 'busy').catch(() => {});
  };

  const handleHoldAndAcceptWaiting = async () => {
    if (!waitingCall || !session || !user?.uid) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const incoming = waitingCall;
    setWaitingCall(null);

    // Put current call on hold in Firestore
    await setCallHold(session.id, user.uid, true);
    setHeldCall({
      call: session,
      role: activeRole,
      peerName:
        displayPeerOverride?.name ||
        initialPeerName ||
        (isCallee ? session.callerName : session.calleeName) ||
        'GoTogether Member',
      peerId: currentPeerId,
      peerPrivateId: peerPrivateId || undefined,
      seconds,
    });

    // Accept and switch to incoming call
    dismissCallNotification(incoming.id).catch(() => {});
    await answerCallSession(incoming.id).catch(() => {});
    setIsLocalHold(false);
    setSeconds(0);
    setSession(incoming);
    setActiveCallId(incoming.id);
    setActiveRole('callee');
    setDisplayPeerOverride({
      name: incoming.callerName,
      id: incoming.callerId,
      privateId: incoming.callerPrivateId,
      routeLabel: incoming.routeLabel,
    });
    setPeerPrivateId(incoming.callerPrivateId || null);
  };

  const handleEndAndAcceptWaiting = async () => {
    if (!waitingCall) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const incoming = waitingCall;
    setWaitingCall(null);

    if (activeCallId) {
      dismissCallNotification(activeCallId).catch(() => {});
      await endCallSession(activeCallId, 'ended').catch(() => {});
    }
    dismissCallNotification(incoming.id).catch(() => {});
    await answerCallSession(incoming.id).catch(() => {});
    setIsLocalHold(false);
    setSeconds(0);
    setSession(incoming);
    setActiveCallId(incoming.id);
    setActiveRole('callee');
    setDisplayPeerOverride({
      name: incoming.callerName,
      id: incoming.callerId,
      privateId: incoming.callerPrivateId,
      routeLabel: incoming.routeLabel,
    });
    setPeerPrivateId(incoming.callerPrivateId || null);
  };

  const handleSwapCalls = async () => {
    if (!heldCall || !session || !user?.uid) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const prevActive: HeldCallState = {
      call: session,
      role: activeRole,
      peerName:
        displayPeerOverride?.name ||
        initialPeerName ||
        (isCallee ? session.callerName : session.calleeName) ||
        'GoTogether Member',
      peerId: currentPeerId,
      peerPrivateId: peerPrivateId || undefined,
      seconds,
    };
    const nextActive = heldCall;

    await Promise.all([
      setCallHold(prevActive.call.id, user.uid, true),
      setCallHold(nextActive.call.id, user.uid, false),
    ]);

    setHeldCall(prevActive);
    setIsLocalHold(false);
    setSeconds(nextActive.seconds);
    setSession(nextActive.call);
    setActiveCallId(nextActive.call.id);
    setActiveRole(nextActive.role);
    setDisplayPeerOverride({
      name: nextActive.peerName,
      id: nextActive.peerId,
      privateId: nextActive.peerPrivateId,
      routeLabel: nextActive.call.routeLabel,
    });
    setPeerPrivateId(nextActive.peerPrivateId || null);
  };

  const handleMergeCalls = async () => {
    if (!heldCall || !session || !user?.uid) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    const activePeerName =
      displayPeerOverride?.name ||
      initialPeerName ||
      (isCallee ? session.callerName : session.calleeName) ||
      'GoTogether Member';

    const participantsMap = new Map<string, CallParticipant>();
    participantsMap.set(user.uid, {
      uid: user.uid,
      name: profile?.fullName || user.displayName || 'You',
      privateId: profile?.privateId,
    });
    if (currentPeerId) {
      participantsMap.set(currentPeerId, {
        uid: currentPeerId,
        name: activePeerName,
        privateId: peerPrivateId || undefined,
      });
    }
    if (heldCall.peerId) {
      participantsMap.set(heldCall.peerId, {
        uid: heldCall.peerId,
        name: heldCall.peerName,
        privateId: heldCall.peerPrivateId,
      });
    }

    const mergedRoomName = `gt_merge_${session.id.slice(0, 24)}`;
    const participants = Array.from(participantsMap.values());

    setHeldCall(null);
    setIsLocalHold(false);
    await mergeCallsIntoConference({
      primaryCallId: session.id,
      secondaryCallId: heldCall.call.id,
      mergedRoomName,
      participants,
    });
  };

  const displayPeer =
    displayPeerOverride?.name ||
    initialPeerName ||
    (isCallee ? session?.callerName : session?.calleeName) ||
    'GoTogether Member';
  const resolvedPrivateId =
    peerPrivateId ||
    displayPeerOverride?.privateId ||
    (isCallee ? session?.callerPrivateId : session?.calleePrivateId) ||
    formatCallId(currentPeerId);

  const isMerged = Boolean(session?.mergedIntoRoom && session?.participants?.length);
  const timerLabel = formatTimer(seconds);

  const statusLabel = errorMsg
    ? errorMsg
    : !session
      ? 'Calling...'
      : session.status === 'ringing'
        ? isCallee
          ? 'Incoming voice call...'
          : session.calleeRingingAt
            ? 'Ringing...'
            : 'Calling...'
        : session.status === 'accepted'
          ? isLocalHold
            ? `On Hold • ${timerLabel}`
            : isRemoteHeld
              ? `${displayPeer.split(/\s+/)[0]} put you on hold`
              : isMerged
                ? `${timerLabel} • ${Math.max(participantCount, session.participants?.length ?? 2)} people`
                : `${timerLabel} • Connected`
          : session.status === 'declined'
            ? 'Call declined'
            : session.status === 'busy'
              ? 'User busy on another call'
              : session.status === 'missed'
                ? 'No answer'
                : 'Call ended';

  const statusTone = errorMsg
    ? 'error'
    : effectiveHold
      ? 'hold'
      : session?.status === 'accepted'
        ? 'live'
        : 'default';

  const audioStatusTone: CallAudioTone = effectiveHold
    ? 'idle'
    : audioStatus === 'peer_joined' || audioStatus === 'connected'
      ? 'live'
      : audioStatus === 'error'
        ? 'error'
        : 'idle';

  const audioStatusText =
    session?.status === 'accepted'
      ? effectiveHold
        ? 'Call on hold • Mic & speaker paused'
        : audioDetail ||
          (Platform.OS === 'web' && micReady === false
            ? 'Microphone blocked in browser — allow Mic to enable voice.'
            : 'Connecting voice audio...')
      : null;

  const showCalleeAnswer = isCallee && session?.status === 'ringing';
  const callClosed =
    session?.status === 'ended' ||
    session?.status === 'declined' ||
    session?.status === 'missed' ||
    session?.status === 'busy';

  const layoutMode = showCalleeAnswer ? 'incoming' : callClosed ? 'ended' : 'active';
  const shouldPulse = !session || session.status === 'ringing';

  const heldSummary: HeldCallSummary | null = heldCall
    ? {
        peerName: heldCall.peerName,
        peerId: heldCall.peerId,
        durationLabel: formatTimer(heldCall.seconds),
      }
    : null;

  return (
    <CallScreenLayout
      peerId={currentPeerId}
      peerName={displayPeer}
      peerPrivateId={resolvedPrivateId}
      statusText={statusLabel}
      statusTone={statusTone}
      routeLabel={displayPeerOverride?.routeLabel || initialRouteLabel || session?.routeLabel}
      vehicleType={mode}
      pulse={shouldPulse}
      audioStatusText={audioStatusText}
      audioStatusTone={audioStatusTone}
      yourPrivateId={profile?.privateId || formatCallId(user?.uid)}
      mergedParticipants={isMerged ? session?.participants ?? null : null}
      heldCall={heldSummary}
      onSwapCalls={handleSwapCalls}
      onMergeCalls={handleMergeCalls}
      waitingCall={
        waitingCall
          ? {
              callerName: waitingCall.callerName,
              callerId: waitingCall.callerId,
              routeLabel: waitingCall.routeLabel,
            }
          : null
      }
      onDeclineWaiting={handleDeclineWaiting}
      onHoldAndAcceptWaiting={handleHoldAndAcceptWaiting}
      onEndAndAcceptWaiting={handleEndAndAcceptWaiting}
      onBack={() => safeBack('/(tabs)/chat')}
      onSafety={() => router.push('/safety-sos')}
      mode={layoutMode}
      onAnswer={handleAccept}
      onDecline={handleDecline}
      isMuted={isMuted}
      isSpeaker={isSpeaker}
      isHeld={isLocalHold}
      canHold={session?.status === 'accepted'}
      onToggleMute={handleToggleMute}
      onToggleSpeaker={handleToggleSpeaker}
      onToggleHold={handleToggleHold}
      onMessage={() => safeBack('/(tabs)/chat')}
      onEnd={handleEnd}
      onClose={() => safeBack('/(tabs)/chat')}
    />
  );
}
