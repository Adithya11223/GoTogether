import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, Vibration } from 'react-native';

import { CallScreenLayout, type CallAudioTone } from '@/components/ui/CallScreenLayout';
import { useAuth } from '@/providers/AuthProvider';
import {
  answerCallSession,
  declineCallSession,
  endCallSession,
  requestLiveKitCallToken,
  startCallSession,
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
import type { CallSession, VehicleType } from '@/types/models';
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

export default function VoiceCallScreen() {
  const {
    callId: initialCallId,
    role,
    conversationId,
    peerName,
    peerId,
    peerPrivateId: initialPeerPrivateId,
    routeLabel,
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
  const [audioStatus, setAudioStatus] = useState<VoiceEngineState>('idle');
  const [audioDetail, setAudioDetail] = useState<string>('');
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(Platform.OS === 'android');
  const [seconds, setSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micReady, setMicReady] = useState<boolean | null>(null);
  const [peerPrivateId, setPeerPrivateId] = useState<string | null>(initialPeerPrivateId || null);
  const startedRef = useRef(false);
  const voiceEngineRef = useRef<VoiceEngineController | null>(null);

  const isCallee = role === 'callee';
  const mode: VehicleType = vehicleType === 'bike' ? 'bike' : 'car';

  // Dismiss any lingering incoming-call OS banner once the user opens this call screen
  useEffect(() => {
    if (activeCallId && session?.status && session.status !== 'ringing') {
      dismissCallNotification(activeCallId).catch(() => {});
    }
  }, [activeCallId, session?.status]);

  // Fetch the peer's real GoTogether Private ID (GT-XXXXXX) so both sides always match
  useEffect(() => {
    if (!peerId) return;
    let active = true;
    getUserProfile(peerId)
      .then((p) => {
        if (active && p?.privateId) setPeerPrivateId(p.privateId);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [peerId]);

  // Caller: create live ringing call session in Firestore
  useEffect(() => {
    if (isCallee || initialCallId || !user || !peerId || startedRef.current) return;
    startedRef.current = true;
    startCallSession({
      callerId: user.uid,
      callerName: profile?.fullName || user.displayName || 'GoTogether Member',
      callerPrivateId: profile?.privateId,
      calleeId: peerId,
      calleeName: peerName || 'GoTogether Member',
      conversationId,
      routeLabel,
      vehicleType: mode,
    })
      .then((created) => {
        setSession(created);
        setActiveCallId(created.id);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to start call.');
      });
  }, [isCallee, initialCallId, user, peerId, peerName, profile, conversationId, routeLabel, mode]);

  // Subscribe to real-time call status updates (ringing -> accepted -> ended/declined)
  useEffect(() => {
    if (!activeCallId) return;
    const unsub = subscribeToCallSession(activeCallId, (next) => {
      setSession(next);
    });
    return unsub;
  }, [activeCallId]);

  // Request private room token and connect real two-way audio once call is accepted
  useEffect(() => {
    if (session?.status !== 'accepted') return;
    let active = true;
    const engine = createVoiceEngine({
      onStateChange: (state, detail) => {
        if (!active) return;
        setAudioStatus(state);
        setAudioDetail(detail || '');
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
      setAudioDetail('Connecting secure voice audio...');
      const tokRes = await requestLiveKitCallToken(session.roomName);
      if (!active) return;
      if (!tokRes.data) {
        setAudioStatus('error');
        setAudioDetail(tokRes.error || 'Unable to connect voice audio right now. Please try again.');
        return;
      }
      await engine.connect(tokRes.data.serverUrl, tokRes.data.token);
    };

    startAudio();

    return () => {
      active = false;
      engine.disconnect().catch(() => {});
      if (voiceEngineRef.current === engine) {
        voiceEngineRef.current = null;
      }
    };
  }, [session?.status, session?.roomName]);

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

  // Only tick call timer while call is accepted
  useEffect(() => {
    if (session?.status !== 'accepted') return;
    const timer = setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [session?.status]);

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
    safeBack('/(tabs)/chat');
  };

  const displayPeer =
    peerName || (isCallee ? session?.callerName : session?.calleeName) || 'GoTogether Member';
  const resolvedPeerId = peerId || (isCallee ? session?.callerId : session?.calleeId) || undefined;
  const resolvedPrivateId =
    peerPrivateId ||
    (isCallee ? session?.callerPrivateId : session?.calleePrivateId) ||
    formatCallId(resolvedPeerId);

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  const statusLabel = errorMsg
    ? errorMsg
    : !session
      ? 'Connecting...'
      : session.status === 'ringing'
        ? isCallee
          ? 'Incoming voice call...'
          : 'Ringing...'
        : session.status === 'accepted'
          ? `${mm}:${ss} • Connected`
          : session.status === 'declined'
            ? 'Call declined'
            : session.status === 'missed'
              ? 'No answer'
              : 'Call ended';

  const statusTone = errorMsg
    ? 'error'
    : session?.status === 'accepted'
      ? 'live'
      : 'default';

  const audioStatusTone: CallAudioTone =
    audioStatus === 'peer_joined' || audioStatus === 'connected'
      ? 'live'
      : audioStatus === 'error'
        ? 'error'
        : 'idle';

  const audioStatusText =
    session?.status === 'accepted'
      ? audioDetail ||
        (Platform.OS === 'web' && micReady === false
          ? 'Microphone blocked in browser — allow Mic to enable voice.'
          : 'Connecting voice audio...')
      : null;

  const showCalleeAnswer = isCallee && session?.status === 'ringing';
  const callClosed =
    session?.status === 'ended' || session?.status === 'declined' || session?.status === 'missed';

  const layoutMode = showCalleeAnswer ? 'incoming' : callClosed ? 'ended' : 'active';
  const shouldPulse = !session || session.status === 'ringing';

  return (
    <CallScreenLayout
      peerId={resolvedPeerId}
      peerName={displayPeer}
      peerPrivateId={resolvedPrivateId}
      statusText={statusLabel}
      statusTone={statusTone}
      routeLabel={routeLabel || session?.routeLabel}
      vehicleType={mode}
      pulse={shouldPulse}
      audioStatusText={audioStatusText}
      audioStatusTone={audioStatusTone}
      yourPrivateId={profile?.privateId || formatCallId(user?.uid)}
      onBack={() => safeBack('/(tabs)/chat')}
      onSafety={() => router.push('/safety-sos')}
      mode={layoutMode}
      onAnswer={handleAccept}
      onDecline={handleDecline}
      isMuted={isMuted}
      isSpeaker={isSpeaker}
      onToggleMute={handleToggleMute}
      onToggleSpeaker={handleToggleSpeaker}
      onMessage={() => safeBack('/(tabs)/chat')}
      onEnd={handleEnd}
      onClose={() => safeBack('/(tabs)/chat')}
    />
  );
}
