import * as Haptics from 'expo-haptics';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AppState, Platform, Vibration } from 'react-native';

import { useAuth } from '@/providers/AuthProvider';
import {
  answerCallSession,
  declineCallSession,
  endCallSession,
  findActiveAcceptedCall,
  getCallSession,
  markCallRinging,
  mergeCallsIntoConference,
  requestLiveKitCallToken,
  setCallHold,
  startCallSession,
  subscribeToAllIncomingCalls,
  subscribeToCallSession,
} from '@/services/calls';
import { ensurePermission } from '@/services/permissions';
import {
  dismissCallNotification,
  dismissOngoingCallNotification,
  showOrUpdateOngoingCallNotification,
} from '@/services/push-notifications';
import { getUserProfile } from '@/services/users';
import {
  createVoiceEngine,
  type VoiceEngineController,
  type VoiceEngineState,
} from '@/services/voice-engine';
import type { CallParticipant, CallSession, VehicleType } from '@/types/models';
import {
  startIncomingRingtone,
  startOutgoingRingtone,
  startWebRingtone,
} from '@/utils/ringtone';
import { openVoiceCall } from '@/utils/navigation';
import {
  consumePendingEndCallId,
  getActiveServiceCallId,
  subscribeToNotificationEndCall,
} from '../../modules/ongoing-call-service';

function stopNativeVibration() {
  if (Platform.OS === 'web') return;
  try {
    Vibration.cancel();
  } catch {
    // Ignore on platforms without vibration support
  }
}

export function formatCallTimer(totalSec: number): string {
  const mm = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const ss = String(totalSec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export function computeElapsedSeconds(answeredAt?: number | null, fallbackSec = 0): number {
  if (typeof answeredAt === 'number' && answeredAt > 0) {
    return Math.max(0, Math.floor((Date.now() - answeredAt) / 1000));
  }
  return Math.max(0, fallbackSec);
}

export function isClosedCallStatus(status?: CallSession['status'] | null): boolean {
  return (
    status === 'ended' ||
    status === 'declined' ||
    status === 'missed' ||
    status === 'busy'
  );
}

export interface HeldCallState {
  call: CallSession;
  role: 'caller' | 'callee';
  peerName: string;
  peerId?: string;
  peerPrivateId?: string;
  seconds: number;
}

export interface StartOutgoingCallParams {
  peerId: string;
  peerName?: string;
  peerPrivateId?: string;
  conversationId?: string;
  routeLabel?: string;
  vehicleType?: VehicleType;
}

export interface OpenIncomingCallParams {
  callId: string;
  peerId?: string;
  peerName?: string;
  peerPrivateId?: string;
  routeLabel?: string;
  vehicleType?: VehicleType;
  /** Optional already-loaded Firestore session for 0ms flicker-free incoming call presentation */
  initialSession?: CallSession;
}

interface ActiveCallContextValue {
  session: CallSession | null;
  activeCallId: string | null;
  activeRole: 'caller' | 'callee';
  peerName: string;
  peerId?: string;
  peerPrivateId: string | null;
  routeLabel?: string;
  vehicleType: VehicleType;
  heldCall: HeldCallState | null;
  waitingCall: CallSession | null;
  audioStatus: VoiceEngineState;
  audioDetail: string;
  participantCount: number;
  isMuted: boolean;
  isSpeaker: boolean;
  isLocalHold: boolean;
  isRemoteHold: boolean;
  effectiveHold: boolean;
  seconds: number;
  errorMsg: string | null;
  micReady: boolean | null;
  /** True whenever a call is calling, ringing, or connected (keeps popup & notification active) */
  isCallLive: boolean;
  /** True while restoring an active call after reopening the app */
  isReattaching: boolean;
  /** True when the active call has reached ended/declined/missed/busy */
  isCallClosed: boolean;
  startOutgoingCall: (params: StartOutgoingCallParams) => void;
  openIncomingCall: (params: OpenIncomingCallParams) => void;
  reattachCall: (callId: string) => Promise<void>;
  toggleMute: () => void;
  toggleSpeaker: () => void;
  toggleHold: () => Promise<void>;
  acceptActiveCall: () => Promise<void>;
  declineActiveCall: () => Promise<void>;
  endActiveCall: (explicitCallId?: string) => Promise<boolean>;
  declineWaitingCall: () => Promise<void>;
  holdAndAcceptWaiting: () => Promise<void>;
  endAndAcceptWaiting: () => Promise<void>;
  swapCalls: () => Promise<void>;
  mergeCalls: () => Promise<void>;
  openCallScreen: () => void;
  clearClosedCall: () => void;
}

const ActiveCallContext = createContext<ActiveCallContextValue>({
  session: null,
  activeCallId: null,
  activeRole: 'caller',
  peerName: 'GoTogether Member',
  peerPrivateId: null,
  vehicleType: 'car',
  heldCall: null,
  waitingCall: null,
  audioStatus: 'idle',
  audioDetail: '',
  participantCount: 1,
  isMuted: false,
  isSpeaker: Platform.OS === 'android',
  isLocalHold: false,
  isRemoteHold: false,
  effectiveHold: false,
  seconds: 0,
  errorMsg: null,
  micReady: null,
  isCallLive: false,
  isReattaching: false,
  isCallClosed: false,
  startOutgoingCall: () => {},
  openIncomingCall: () => {},
  reattachCall: async () => {},
  toggleMute: () => {},
  toggleSpeaker: () => {},
  toggleHold: async () => {},
  acceptActiveCall: async () => {},
  declineActiveCall: async () => {},
  endActiveCall: async () => false,
  declineWaitingCall: async () => {},
  holdAndAcceptWaiting: async () => {},
  endAndAcceptWaiting: async () => {},
  swapCalls: async () => {},
  mergeCalls: async () => {},
  openCallScreen: () => {},
  clearClosedCall: () => {},
});

/**
 * Global voice-call manager mounted at RootLayout.
 * Handles:
 * - Calling -> Ringing -> Connected -> Hold/Resume -> Call Waiting -> Swap -> Merge (3-way)
 * - Auto-promoting the surviving call when one peer leaves a merged conference call
 * - Auto-clearing heldCall if the held peer hangs up while on hold
 * - Auto-holding active call when dialing a second peer directly from chat
 * - Persistent mobile notification bar + real Android Foreground Service (survives Recents swipe!)
 */
export function ActiveCallProvider({ children }: { children: React.ReactNode }) {
  const { user, profile } = useAuth();
  const uid = user?.uid ?? null;

  const [session, setSession] = useState<CallSession | null>(null);
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<'caller' | 'callee'>('caller');
  const [peerNameState, setPeerNameState] = useState<string>('GoTogether Member');
  const [peerIdState, setPeerIdState] = useState<string | undefined>(undefined);
  const [peerPrivateId, setPeerPrivateId] = useState<string | null>(null);
  const [routeLabelState, setRouteLabelState] = useState<string | undefined>(undefined);
  const [vehicleType, setVehicleType] = useState<VehicleType>('car');

  const [heldCall, setHeldCall] = useState<HeldCallState | null>(null);
  const [waitingCall, setWaitingCall] = useState<CallSession | null>(null);
  const [mergedSecondaryId, setMergedSecondaryId] = useState<string | null>(null);
  const [mergedSecondarySession, setMergedSecondarySession] = useState<CallSession | null>(null);

  const [audioStatus, setAudioStatus] = useState<VoiceEngineState>('idle');
  const [audioDetail, setAudioDetail] = useState<string>('');
  const [participantCount, setParticipantCount] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(Platform.OS === 'android');
  const [isLocalHold, setIsLocalHold] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micReady, setMicReady] = useState<boolean | null>(null);
  const [isReattaching, setIsReattaching] = useState(false);
  const [audioReconnectSeq, setAudioReconnectSeq] = useState(0);

  const voiceEngineRef = useRef<VoiceEngineController | null>(null);
  const startingCallRef = useRef(false);
  const effectiveHoldRef = useRef(false);
  const sessionRef = useRef<CallSession | null>(null);
  const autoReattachCheckedRef = useRef<string | null>(null);
  const hasHeldCall = Boolean(heldCall);

  const isCallee = activeRole === 'callee';
  const currentPeerId =
    peerIdState || (isCallee ? session?.callerId : session?.calleeId) || undefined;
  const peerName =
    peerNameState ||
    (isCallee ? session?.callerName : session?.calleeName) ||
    'GoTogether Member';
  const routeLabel = routeLabelState || session?.routeLabel;

  const targetRoomName = session?.mergedIntoRoom || session?.roomName || null;
  const isRemoteHold = Boolean(
    session?.heldBy && uid && session.heldBy.some((id) => id !== uid)
  );
  const effectiveHold = isLocalHold || isRemoteHold;

  useEffect(() => {
    effectiveHoldRef.current = effectiveHold;
  }, [effectiveHold]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const isCallClosed = isClosedCallStatus(session?.status);
  const isCallLive = Boolean(activeCallId && !isCallClosed);

  const teardownEngine = useCallback(() => {
    const engine = voiceEngineRef.current;
    voiceEngineRef.current = null;
    if (engine) {
      engine.disconnect().catch(() => {});
    }
  }, []);

  const clearClosedCall = useCallback(() => {
    stopNativeVibration();
    teardownEngine();
    dismissOngoingCallNotification().catch(() => {});
    setSession(null);
    setActiveCallId(null);
    setHeldCall(null);
    setWaitingCall(null);
    setMergedSecondaryId(null);
    setMergedSecondarySession(null);
    setAudioStatus('idle');
    setAudioDetail('');
    setParticipantCount(1);
    setIsMuted(false);
    setIsLocalHold(false);
    setSeconds(0);
    setErrorMsg(null);
    startingCallRef.current = false;
  }, [teardownEngine]);

  const swapCalls = useCallback(async () => {
    if (!heldCall || !session || !uid) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const prevActive: HeldCallState = {
      call: session,
      role: activeRole,
      peerName,
      peerId: currentPeerId,
      peerPrivateId: peerPrivateId || undefined,
      seconds,
    };
    const nextActive = heldCall;

    await Promise.all([
      setCallHold(prevActive.call.id, uid, true),
      setCallHold(nextActive.call.id, uid, false),
    ]);

    setHeldCall(prevActive);
    setIsLocalHold(false);
    setSeconds(nextActive.seconds);
    setSession(nextActive.call);
    setActiveCallId(nextActive.call.id);
    setActiveRole(nextActive.role);
    setPeerNameState(nextActive.peerName);
    setPeerIdState(nextActive.peerId);
    setPeerPrivateId(nextActive.peerPrivateId || null);
    setRouteLabelState(nextActive.call.routeLabel);
  }, [heldCall, session, uid, activeRole, peerName, currentPeerId, peerPrivateId, seconds]);

  const startOutgoingCall = useCallback(
    (params: StartOutgoingCallParams) => {
      if (!user || !params.peerId) return;
      // Already running an active call with this exact peer — just re-attach without cutting!
      if (isCallLive && currentPeerId === params.peerId) {
        return;
      }
      // Already holding this exact peer — swap to them instead of dialing a duplicate call!
      if (heldCall && heldCall.peerId === params.peerId) {
        swapCalls().catch(() => {});
        return;
      }
      if (startingCallRef.current) return;
      startingCallRef.current = true;

      // Guard against dialing a duplicate call when an accepted call with this peer is already live
      // (e.g. after reopening GoTogether from Recents before auto-reattach finishes).
      const checkExistingAndStart = async () => {
        try {
          const existing = await findActiveAcceptedCall(user.uid, params.peerId).catch(() => null);
          if (existing) {
            const role: 'caller' | 'callee' =
              existing.callerId === user.uid ? 'caller' : 'callee';
            setActiveCallId(existing.id);
            setActiveRole(role);
            setPeerIdState(role === 'callee' ? existing.callerId : existing.calleeId);
            setPeerNameState(role === 'callee' ? existing.callerName : existing.calleeName);
            setPeerPrivateId(
              (role === 'callee' ? existing.callerPrivateId : existing.calleePrivateId) || null
            );
            setRouteLabelState(existing.routeLabel);
            setVehicleType(existing.vehicleType === 'bike' ? 'bike' : 'car');
            setIsLocalHold(Boolean(existing.heldBy?.includes(user.uid)));
            setSeconds(computeElapsedSeconds(existing.answeredAt, 0));
            setSession(existing);
            return;
          }

          // BUG #7 FIX: If already on an active call with someone else (e.g. Person B),
          // automatically place Person B on hold before dialing Person C!
          if (isCallLive && session && session.status === 'accepted' && !heldCall) {
            setCallHold(session.id, user.uid, true).catch(() => {});
            setHeldCall({
              call: session,
              role: activeRole,
              peerName,
              peerId: currentPeerId,
              peerPrivateId: peerPrivateId || undefined,
              seconds,
            });
          } else {
            teardownEngine();
          }

          stopNativeVibration();
          setSession(null);
          setActiveCallId(null);
          setActiveRole('caller');
          setPeerIdState(params.peerId);
          setPeerNameState(params.peerName || 'GoTogether Member');
          setPeerPrivateId(params.peerPrivateId || null);
          setRouteLabelState(params.routeLabel);
          setVehicleType(params.vehicleType === 'bike' ? 'bike' : 'car');
          setMergedSecondaryId(null);
          setMergedSecondarySession(null);
          setIsMuted(false);
          setIsSpeaker(Platform.OS === 'android');
          setIsLocalHold(false);
          setSeconds(0);
          setErrorMsg(null);
          setAudioStatus('idle');
          setAudioDetail('');
          setParticipantCount(1);

          const created = await startCallSession({
            callerId: user.uid,
            callerName: profile?.fullName || user.displayName || 'GoTogether Member',
            callerPrivateId: profile?.privateId,
            calleeId: params.peerId,
            calleeName: params.peerName || 'GoTogether Member',
            conversationId: params.conversationId,
            routeLabel: params.routeLabel,
            vehicleType: params.vehicleType === 'bike' ? 'bike' : 'car',
          });
          setSession(created);
          setActiveCallId(created.id);
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to start call.');
        } finally {
          startingCallRef.current = false;
        }
      };

      checkExistingAndStart();
    },
    [
      user,
      profile,
      isCallLive,
      currentPeerId,
      heldCall,
      swapCalls,
      session,
      activeRole,
      peerName,
      peerPrivateId,
      seconds,
      teardownEngine,
    ]
  );

  const openIncomingCall = useCallback(
    (params: OpenIncomingCallParams) => {
      if (!params.callId) return;
      if (activeCallId === params.callId) return;

      stopNativeVibration();
      setErrorMsg(null);
      dismissCallNotification(params.callId).catch(() => {});

      // 0ms fast-path when IncomingCallBanner already has the live Firestore doc
      if (params.initialSession && params.initialSession.id === params.callId) {
        const docData = params.initialSession;
        const role: 'caller' | 'callee' =
          uid && docData.callerId === uid ? 'caller' : 'callee';
        if (docData.status !== 'accepted') {
          teardownEngine();
          setIsMuted(false);
          setIsSpeaker(Platform.OS === 'android');
          setIsLocalHold(false);
          setAudioStatus('idle');
          setAudioDetail('');
          setParticipantCount(1);
        } else {
          setIsLocalHold(Boolean(uid && docData.heldBy?.includes(uid)));
        }
        setActiveCallId(docData.id);
        setActiveRole(role);
        setPeerIdState(role === 'callee' ? docData.callerId : docData.calleeId);
        setPeerNameState(role === 'callee' ? docData.callerName : docData.calleeName);
        setPeerPrivateId(
          (role === 'callee' ? docData.callerPrivateId : docData.calleePrivateId) || null
        );
        setRouteLabelState(docData.routeLabel);
        setVehicleType(docData.vehicleType === 'bike' ? 'bike' : 'car');
        setSeconds(
          docData.status === 'accepted'
            ? computeElapsedSeconds(docData.answeredAt, 0)
            : 0
        );
        setSession(docData);
        setIsReattaching(false);
        return;
      }

      setIsReattaching(true);

      // Inspect Firestore first so tapping an older/stale incoming notification
      // NEVER cuts an active call or resets its elapsed timer back to 00:01!
      getCallSession(params.callId)
        .then((docData) => {
          if (docData && docData.status === 'accepted') {
            const role: 'caller' | 'callee' =
              uid && docData.callerId === uid ? 'caller' : 'callee';
            setActiveCallId(docData.id);
            setActiveRole(role);
            setPeerIdState(role === 'callee' ? docData.callerId : docData.calleeId);
            setPeerNameState(role === 'callee' ? docData.callerName : docData.calleeName);
            setPeerPrivateId(
              (role === 'callee' ? docData.callerPrivateId : docData.calleePrivateId) || null
            );
            setRouteLabelState(docData.routeLabel);
            setVehicleType(docData.vehicleType === 'bike' ? 'bike' : 'car');
            setIsLocalHold(Boolean(uid && docData.heldBy?.includes(uid)));
            setSeconds(computeElapsedSeconds(docData.answeredAt, 0));
            setSession(docData);
            return;
          }

          if (docData && isClosedCallStatus(docData.status)) {
            teardownEngine();
            dismissOngoingCallNotification().catch(() => {});
            setActiveCallId(docData.id);
            setPeerIdState(params.peerId || docData.callerId);
            setPeerNameState(params.peerName || docData.callerName);
            setPeerPrivateId(params.peerPrivateId || docData.callerPrivateId || null);
            setRouteLabelState(params.routeLabel || docData.routeLabel);
            setVehicleType(docData.vehicleType === 'bike' ? 'bike' : 'car');
            setSession(docData);
            return;
          }

          teardownEngine();
          setSession(null);
          setActiveCallId(params.callId);
          setActiveRole('callee');
          setPeerIdState(params.peerId || docData?.callerId);
          setPeerNameState(params.peerName || docData?.callerName || 'GoTogether Member');
          setPeerPrivateId(params.peerPrivateId || docData?.callerPrivateId || null);
          setRouteLabelState(params.routeLabel || docData?.routeLabel);
          setVehicleType(
            (params.vehicleType || docData?.vehicleType) === 'bike' ? 'bike' : 'car'
          );
          setMergedSecondaryId(null);
          setMergedSecondarySession(null);
          setIsMuted(false);
          setIsSpeaker(Platform.OS === 'android');
          setIsLocalHold(false);
          setSeconds(0);
          setAudioStatus('idle');
          setAudioDetail('');
          setParticipantCount(1);
        })
        .catch(() => {
          setActiveCallId(params.callId);
          setActiveRole('callee');
          setPeerIdState(params.peerId);
          setPeerNameState(params.peerName || 'GoTogether Member');
          setPeerPrivateId(params.peerPrivateId || null);
          setRouteLabelState(params.routeLabel);
          setVehicleType(params.vehicleType === 'bike' ? 'bike' : 'car');
        })
        .finally(() => {
          setIsReattaching(false);
        });
    },
    [activeCallId, teardownEngine, uid]
  );

  // Re-attaches cleanly to an active call when user taps "Return" on the Android notification
  // bar after the Activity was destroyed (e.g. swiped away from Recents) — zero blank screen!
  const reattachCall = useCallback(
    async (callId: string) => {
      if (!callId || !uid) return;
      if (activeCallId === callId && sessionRef.current) return;
      setIsReattaching(true);
      dismissCallNotification(callId).catch(() => {});
      try {
        const docData = await getCallSession(callId);
        if (!docData) return;
        const role: 'caller' | 'callee' =
          docData.callerId === uid ? 'caller' : 'callee';
        const nextPeerId = role === 'callee' ? docData.callerId : docData.calleeId;
        const nextPeerName = role === 'callee' ? docData.callerName : docData.calleeName;
        const nextPeerPriv =
          role === 'callee' ? docData.callerPrivateId : docData.calleePrivateId;

        setActiveCallId(docData.id);
        setActiveRole(role);
        setPeerIdState(nextPeerId);
        setPeerNameState(nextPeerName);
        setPeerPrivateId(nextPeerPriv || null);
        setRouteLabelState(docData.routeLabel);
        setVehicleType(docData.vehicleType === 'bike' ? 'bike' : 'car');
        setIsLocalHold(Boolean(docData.heldBy?.includes(uid)));
        setSeconds(computeElapsedSeconds(docData.answeredAt, 0));
        setSession(docData);
      } catch {
        // Non-fatal
      } finally {
        setIsReattaching(false);
      }
    },
    [activeCallId, uid]
  );

  // Auto-reattach to any live `accepted` call after app reopen (even via launcher icon
  // or after Recents swipe!). Checks native ForegroundService callId first, then Firestore.
  useEffect(() => {
    if (!uid) {
      autoReattachCheckedRef.current = null;
      return;
    }
    if (activeCallId || startingCallRef.current) return;
    if (autoReattachCheckedRef.current === uid) return;
    autoReattachCheckedRef.current = uid;

    let cancelled = false;
    const restoreLiveCall = async () => {
      try {
        const serviceCallId = getActiveServiceCallId();
        let docData: CallSession | null = null;
        if (serviceCallId) {
          const fromService = await getCallSession(serviceCallId).catch(() => null);
          if (fromService && fromService.status === 'accepted') {
            docData = fromService;
          } else {
            dismissOngoingCallNotification().catch(() => {});
          }
        }
        if (!docData) {
          docData = await findActiveAcceptedCall(uid).catch(() => null);
        }
        if (cancelled || !docData || sessionRef.current) return;

        const role: 'caller' | 'callee' =
          docData.callerId === uid ? 'caller' : 'callee';
        setActiveCallId(docData.id);
        setActiveRole(role);
        setPeerIdState(role === 'callee' ? docData.callerId : docData.calleeId);
        setPeerNameState(role === 'callee' ? docData.callerName : docData.calleeName);
        setPeerPrivateId(
          (role === 'callee' ? docData.callerPrivateId : docData.calleePrivateId) || null
        );
        setRouteLabelState(docData.routeLabel);
        setVehicleType(docData.vehicleType === 'bike' ? 'bike' : 'car');
        setIsLocalHold(Boolean(docData.heldBy?.includes(uid)));
        setSeconds(computeElapsedSeconds(docData.answeredAt, 0));
        setSession(docData);
        dismissCallNotification(docData.id).catch(() => {});
      } catch {
        // Non-fatal
      }
    };
    restoreLiveCall();
    return () => {
      cancelled = true;
    };
  }, [uid, activeCallId]);

  // Clean up if user signs out
  useEffect(() => {
    if (!uid && activeCallId) {
      const t = setTimeout(() => {
        clearClosedCall();
      }, 0);
      return () => clearTimeout(t);
    }
  }, [uid, activeCallId, clearClosedCall]);

  // Subscribe to real-time updates for the PRIMARY active call document.
  // BUG #1 FIX: If one peer leaves a merged 3-way call, automatically promote the
  // surviving secondary call so the remaining 2 people NEVER get cut off!
  useEffect(() => {
    if (!activeCallId) return;
    const unsub = subscribeToCallSession(activeCallId, (next) => {
      if (
        next &&
        isClosedCallStatus(next.status) &&
        mergedSecondaryId &&
        mergedSecondarySession &&
        !isClosedCallStatus(mergedSecondarySession.status)
      ) {
        const promoted = mergedSecondarySession;
        const nextRole: 'caller' | 'callee' =
          promoted.callerId === uid ? 'caller' : 'callee';
        const nextPeerId =
          nextRole === 'callee' ? promoted.callerId : promoted.calleeId;
        const nextPeerName =
          nextRole === 'callee' ? promoted.callerName : promoted.calleeName;
        const nextPeerPriv =
          nextRole === 'callee' ? promoted.callerPrivateId : promoted.calleePrivateId;

        const departedPeerId =
          next.callerId === uid ? next.calleeId : next.callerId;
        const remainingParticipants = promoted.participants?.filter(
          (p) => p.uid !== departedPeerId
        );

        setMergedSecondaryId(null);
        setMergedSecondarySession(null);
        setActiveCallId(promoted.id);
        setActiveRole(nextRole);
        setPeerIdState(nextPeerId);
        setPeerNameState(nextPeerName);
        setPeerPrivateId(nextPeerPriv || null);
        setRouteLabelState(promoted.routeLabel);
        setSession({
          ...promoted,
          participants: remainingParticipants,
        });
        return;
      }
      if (next?.status === 'accepted' && next.answeredAt) {
        setSeconds(computeElapsedSeconds(next.answeredAt, 0));
      }
      setSession(next);
    });
    return unsub;
  }, [activeCallId, mergedSecondaryId, mergedSecondarySession, uid]);

  // BUG #1 FIX: Subscribe to the secondary call inside a merged conference too
  useEffect(() => {
    if (!mergedSecondaryId) return;
    const unsub = subscribeToCallSession(mergedSecondaryId, (next) => {
      if (!next || isClosedCallStatus(next.status)) {
        setMergedSecondaryId(null);
        setMergedSecondarySession(null);
        return;
      }
      setMergedSecondarySession(next);
    });
    return unsub;
  }, [mergedSecondaryId]);

  // BUG #2 FIX: Subscribe to the HELD call so if the held peer hangs up,
  // we clear the held banner immediately (no ghost Swap / Merge into a dead call!).
  const heldCallId = heldCall?.call.id ?? null;
  useEffect(() => {
    if (!heldCallId) return;
    const unsub = subscribeToCallSession(heldCallId, (next) => {
      if (!next || isClosedCallStatus(next.status)) {
        setHeldCall(null);
        return;
      }
      setHeldCall((prev) =>
        prev && prev.call.id === next.id ? { ...prev, call: next } : prev
      );
    });
    return unsub;
  }, [heldCallId]);

  // Acknowledge ringing on callee side so caller switches from "Calling..." -> "Ringing..."
  useEffect(() => {
    if (!isCallee || !activeCallId || session?.status !== 'ringing' || session?.calleeRingingAt) {
      return;
    }
    markCallRinging(activeCallId).catch(() => {});
  }, [isCallee, activeCallId, session?.status, session?.calleeRingingAt]);

  // Dismiss any incoming ringing notification once accepted/declined/ended
  // (re-checks once after 1.5s to clear any slightly delayed FCM push banner).
  useEffect(() => {
    if (!activeCallId || !session?.status || session.status === 'ringing') return;
    dismissCallNotification(activeCallId).catch(() => {});
    const retry = setTimeout(() => {
      dismissCallNotification(activeCallId).catch(() => {});
    }, 1500);
    return () => clearTimeout(retry);
  }, [activeCallId, session?.status]);

  // Re-sync elapsed call timer & clear stray incoming notification when returning from background
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') return;
      const s = sessionRef.current;
      if (s?.id && s.status !== 'ringing') {
        dismissCallNotification(s.id).catch(() => {});
      }
      if (s?.status === 'accepted' && s.answeredAt) {
        setSeconds(computeElapsedSeconds(s.answeredAt, 0));
      }
    });
    return () => sub.remove();
  }, []);

  // Fetch peer's real GoTogether Private ID (GT-XXXXXX)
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

  // Call Waiting: listen for any OTHER incoming call while already on a live call
  useEffect(() => {
    if (!uid || !isCallLive) {
      return;
    }
    const unsub = subscribeToAllIncomingCalls(uid, (calls) => {
      const other = calls.find(
        (c) =>
          c.id !== activeCallId &&
          c.id !== heldCallId &&
          c.id !== mergedSecondaryId
      );
      setWaitingCall(other ?? null);
      if (other && !other.calleeRingingAt) {
        markCallRinging(other.id).catch(() => {});
      }
    });
    return () => {
      unsub();
      setWaitingCall(null);
    };
  }, [uid, isCallLive, activeCallId, heldCallId, mergedSecondaryId]);

  // Gentle haptic pulse for call waiting
  useEffect(() => {
    if (!waitingCall || Platform.OS === 'web') return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    const iv = setInterval(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }, 3000);
    return () => clearInterval(iv);
  }, [waitingCall]);

  // Global LiveKit audio connection — STAYS ALIVE across screens, app switches & Recents swipe!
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
      onUnexpectedDisconnect: () => {
        if (!active) return;
        setTimeout(() => {
          if (active && sessionRef.current?.status === 'accepted') {
            setAudioReconnectSeq((n) => n + 1);
          }
        }, 1500);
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
        sessionRef.current?.mergedIntoRoom
          ? 'Joining merged call...'
          : 'Connecting secure voice audio...'
      );
      const tokRes = await requestLiveKitCallToken(targetRoomName);
      if (!active) return;
      if (!tokRes.data) {
        setAudioStatus('error');
        setAudioDetail(tokRes.error || 'Unable to connect voice audio right now. Please try again.');
        return;
      }
      await engine.connect(tokRes.data.serverUrl, tokRes.data.token);
      if (effectiveHoldRef.current) {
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
  }, [session?.status, targetRoomName, audioReconnectSeq]);

  // Keep engine hold state synced
  useEffect(() => {
    voiceEngineRef.current?.setHold(effectiveHold).catch(() => {});
  }, [effectiveHold]);

  // Incoming ringtone on callee side; authentic gentle ringback tone on caller side
  // ONLY once receiver confirms ringing (`calleeRingingAt`) — just like WhatsApp!
  const isCalleeConfirmedRinging = Boolean(session?.calleeRingingAt);
  useEffect(() => {
    if (session?.status !== 'ringing') {
      stopNativeVibration();
      return;
    }

    const stopTone = isCallee
      ? startIncomingRingtone()
      : isCalleeConfirmedRinging
        ? startOutgoingRingtone()
        : startWebRingtone('outgoing');
    let pulse: ReturnType<typeof setInterval> | null = null;

    if (Platform.OS !== 'web') {
      if (isCallee) {
        try {
          Vibration.vibrate([0, 750, 550], true);
        } catch {
          // Ignore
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
  }, [session?.status, isCallee, isCalleeConfirmedRinging]);

  // Auto-mark unanswered outgoing call as missed after 60 seconds (+ send Missed Call alert!)
  useEffect(() => {
    if (isCallee || !activeCallId || session?.status !== 'ringing') return;
    const timeout = setTimeout(() => {
      endCallSession(activeCallId, 'missed', {
        calleeId: session.calleeId,
        callerId: session.callerId,
        callerName: session.callerName,
        routeLabel: session.routeLabel,
      }).catch(() => {});
    }, 60_000);
    return () => clearTimeout(timeout);
  }, [
    isCallee,
    activeCallId,
    session?.status,
    session?.calleeId,
    session?.callerId,
    session?.callerName,
    session?.routeLabel,
  ]);

  // Drift-free timestamp-anchored timer (NEVER lags behind in Android background / Doze!)
  const activeAnsweredAt = session?.answeredAt ?? null;
  useEffect(() => {
    if (session?.status !== 'accepted' && !hasHeldCall) return;
    const syncTicks = () => {
      if (sessionRef.current?.status === 'accepted') {
        const nextSec = activeAnsweredAt
          ? computeElapsedSeconds(activeAnsweredAt, 0)
          : null;
        if (nextSec !== null) {
          setSeconds(nextSec);
        } else {
          setSeconds((s) => s + 1);
        }
      }
      if (hasHeldCall) {
        setHeldCall((prev) =>
          prev
            ? {
                ...prev,
                seconds: prev.call.answeredAt
                  ? computeElapsedSeconds(prev.call.answeredAt, prev.seconds + 1)
                  : prev.seconds + 1,
              }
            : null
        );
      }
    };
    const timer = setInterval(syncTicks, 1000);
    return () => clearInterval(timer);
  }, [session?.status, activeAnsweredAt, hasHeldCall]);

  // Persistent mobile notification bar + real Android Foreground Service with live chronometer
  const activeStatus = session?.status ?? null;
  const activeRingingAt = session?.calleeRingingAt ?? null;
  const activeMergedRoom = session?.mergedIntoRoom ?? null;
  const activeParticipantsLen = session?.participants?.length ?? 0;

  useEffect(() => {
    if (!isCallLive || !activeCallId) {
      dismissOngoingCallNotification().catch(() => {});
      return;
    }

    const isMerged = Boolean(activeMergedRoom && activeParticipantsLen > 0);
    const title = isMerged
      ? `Merged Call · ${Math.max(participantCount, activeParticipantsLen)} people`
      : peerName;

    const statusLine = !activeStatus
      ? 'Calling...'
      : activeStatus === 'ringing'
        ? isCallee
          ? 'Incoming voice call...'
          : activeRingingAt
            ? 'Ringing...'
            : 'Calling...'
        : isLocalHold
          ? 'On hold · Tap to return'
          : isRemoteHold
            ? `${peerName.split(/\s+/)[0]} put you on hold · Tap to return`
            : 'Ongoing voice call · Tap to return';

    showOrUpdateOngoingCallNotification({
      callId: activeCallId,
      title,
      body: statusLine,
      useForegroundService: activeStatus === 'accepted' && micReady !== false,
      startedAtMs: activeStatus === 'accepted' ? (activeAnsweredAt ?? Date.now()) : 0,
      isHeld: effectiveHold,
    }).catch(() => {});
  }, [
    isCallLive,
    activeCallId,
    activeStatus,
    activeRingingAt,
    activeAnsweredAt,
    activeMergedRoom,
    activeParticipantsLen,
    peerName,
    isCallee,
    isLocalHold,
    isRemoteHold,
    effectiveHold,
    participantCount,
    micReady,
  ]);

  const toggleMute = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsMuted((prev) => {
      const next = !prev;
      voiceEngineRef.current?.setMuted(next).catch(() => {});
      return next;
    });
  }, []);

  const toggleSpeaker = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setIsSpeaker((prev) => {
      const next = !prev;
      voiceEngineRef.current?.setSpeaker(next).catch(() => {});
      return next;
    });
  }, []);

  // BUG #4 FIX: When holding a merged call, sync hold to BOTH call docs!
  const toggleHold = useCallback(async () => {
    if (!activeCallId || !uid || session?.status !== 'accepted') return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    const next = !isLocalHold;
    setIsLocalHold(next);
    const ops = [setCallHold(activeCallId, uid, next)];
    if (mergedSecondaryId) {
      ops.push(setCallHold(mergedSecondaryId, uid, next));
    }
    await Promise.all(ops);
  }, [activeCallId, uid, session?.status, isLocalHold, mergedSecondaryId]);

  const acceptActiveCall = useCallback(async () => {
    if (!activeCallId) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    stopNativeVibration();
    dismissCallNotification(activeCallId).catch(() => {});
    // Optimistically switch to active call UI in-place (0ms, zero flicker)
    const now = Date.now();
    setSession((prev) =>
      prev && prev.id === activeCallId
        ? { ...prev, status: 'accepted', answeredAt: prev.answeredAt ?? now }
        : prev
    );
    await answerCallSession(activeCallId).catch(() => {});
  }, [activeCallId]);

  const declineActiveCall = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    stopNativeVibration();
    teardownEngine();
    dismissOngoingCallNotification().catch(() => {});
    if (activeCallId) {
      dismissCallNotification(activeCallId).catch(() => {});
      await declineCallSession(activeCallId).catch(() => {});
    }
    setActiveCallId(null);
    setSession(null);
  }, [activeCallId, teardownEngine]);

  // BUG #10 FIX: Accepts explicitCallId so cold-start notification "End Call" ends Firestore doc!
  const endActiveCall = useCallback(
    async (explicitCallId?: string): Promise<boolean> => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      stopNativeVibration();
      teardownEngine();

      const primaryId = explicitCallId || activeCallId;
      if (primaryId) {
        dismissCallNotification(primaryId).catch(() => {});
        if (!session || !isClosedCallStatus(session.status) || explicitCallId) {
          const isMissed = session?.status === 'ringing' && !isCallee;
          await endCallSession(
            primaryId,
            isMissed ? 'missed' : 'ended',
            isMissed && session
              ? {
                  calleeId: session.calleeId,
                  callerId: session.callerId,
                  callerName: session.callerName,
                  routeLabel: session.routeLabel,
                }
              : undefined
          ).catch(() => {});
        }
      }

      if (mergedSecondaryId) {
        dismissCallNotification(mergedSecondaryId).catch(() => {});
        await endCallSession(mergedSecondaryId, 'ended').catch(() => {});
        setMergedSecondaryId(null);
        setMergedSecondarySession(null);
      }

      // Auto-resume held call ONLY if we didn't hang up via cold-start notification
      if (!explicitCallId && heldCall && !isClosedCallStatus(heldCall.call.status) && uid) {
        const resume = heldCall;
        setHeldCall(null);
        setIsLocalHold(false);
        await setCallHold(resume.call.id, uid, false);
        setSession(resume.call);
        setActiveCallId(resume.call.id);
        setActiveRole(resume.role);
        setSeconds(resume.seconds);
        setPeerNameState(resume.peerName);
        setPeerIdState(resume.peerId);
        setPeerPrivateId(resume.peerPrivateId || null);
        setRouteLabelState(resume.call.routeLabel);
        return true;
      }

      dismissOngoingCallNotification().catch(() => {});
      setActiveCallId(null);
      setSession(null);
      setHeldCall(null);
      setSeconds(0);
      setIsLocalHold(false);
      setIsMuted(false);
      setWaitingCall(null);
      return false;
    },
    [activeCallId, session, isCallee, mergedSecondaryId, heldCall, uid, teardownEngine]
  );

  // Sync native notification "End Call" taps (both live & after Recents swipe / cold start!)
  useEffect(() => {
    const pendingId = consumePendingEndCallId();
    let timer: ReturnType<typeof setTimeout> | null = null;
    if (pendingId) {
      timer = setTimeout(() => {
        endActiveCall(pendingId).catch(() => {});
      }, 0);
    }
    const unsub = subscribeToNotificationEndCall((callId) => {
      endActiveCall(callId).catch(() => {});
    });
    return () => {
      if (timer) clearTimeout(timer);
      unsub();
    };
  }, [endActiveCall]);

  const declineWaitingCall = useCallback(async () => {
    if (!waitingCall) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const id = waitingCall.id;
    setWaitingCall(null);
    dismissCallNotification(id).catch(() => {});
    await declineCallSession(id, 'busy').catch(() => {});
  }, [waitingCall]);

  // BUG #3 FIX: Guard against stale/already-ended incoming call before putting B on hold!
  const holdAndAcceptWaiting = useCallback(async () => {
    if (!waitingCall || waitingCall.status !== 'ringing' || !session || !uid) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const incoming = waitingCall;
    setWaitingCall(null);

    await setCallHold(session.id, uid, true);
    setHeldCall({
      call: session,
      role: activeRole,
      peerName,
      peerId: currentPeerId,
      peerPrivateId: peerPrivateId || undefined,
      seconds,
    });

    dismissCallNotification(incoming.id).catch(() => {});
    await answerCallSession(incoming.id).catch(() => {});
    setIsLocalHold(false);
    setSeconds(0);
    setSession(incoming);
    setActiveCallId(incoming.id);
    setActiveRole('callee');
    setPeerNameState(incoming.callerName);
    setPeerIdState(incoming.callerId);
    setPeerPrivateId(incoming.callerPrivateId || null);
    setRouteLabelState(incoming.routeLabel);
  }, [waitingCall, session, uid, activeRole, peerName, currentPeerId, peerPrivateId, seconds]);

  const endAndAcceptWaiting = useCallback(async () => {
    if (!waitingCall || waitingCall.status !== 'ringing') return;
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
    setPeerNameState(incoming.callerName);
    setPeerIdState(incoming.callerId);
    setPeerPrivateId(incoming.callerPrivateId || null);
    setRouteLabelState(incoming.routeLabel);
  }, [waitingCall, activeCallId]);

  const mergeCalls = useCallback(async () => {
    if (!heldCall || !session || !uid) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});

    const participantsMap = new Map<string, CallParticipant>();
    participantsMap.set(uid, {
      uid,
      name: profile?.fullName || user?.displayName || 'You',
      privateId: profile?.privateId,
    });
    if (currentPeerId) {
      participantsMap.set(currentPeerId, {
        uid: currentPeerId,
        name: peerName,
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
    const secondary = heldCall.call;

    setMergedSecondaryId(secondary.id);
    setMergedSecondarySession(secondary);
    setHeldCall(null);
    setIsLocalHold(false);
    await mergeCallsIntoConference({
      primaryCallId: session.id,
      secondaryCallId: secondary.id,
      mergedRoomName,
      participants,
    });
  }, [heldCall, session, uid, profile, user, currentPeerId, peerName, peerPrivateId]);

  const openCallScreen = useCallback(() => {
    if (!activeCallId) return;
    openVoiceCall({ callId: activeCallId, resume: '1' });
  }, [activeCallId]);

  return (
    <ActiveCallContext.Provider
      value={{
        session,
        activeCallId,
        activeRole,
        peerName,
        peerId: currentPeerId,
        peerPrivateId,
        routeLabel,
        vehicleType,
        heldCall,
        waitingCall,
        audioStatus,
        audioDetail,
        participantCount,
        isMuted,
        isSpeaker,
        isLocalHold,
        isRemoteHold,
        effectiveHold,
        seconds,
        errorMsg,
        micReady,
        isCallLive,
        isReattaching,
        isCallClosed,
        startOutgoingCall,
        openIncomingCall,
        reattachCall,
        toggleMute,
        toggleSpeaker,
        toggleHold,
        acceptActiveCall,
        declineActiveCall,
        endActiveCall,
        declineWaitingCall,
        holdAndAcceptWaiting,
        endAndAcceptWaiting,
        swapCalls,
        mergeCalls,
        openCallScreen,
        clearClosedCall,
      }}>
      {children}
    </ActiveCallContext.Provider>
  );
}

export function useActiveCall() {
  return useContext(ActiveCallContext);
}
