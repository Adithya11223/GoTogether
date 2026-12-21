import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

import { auth, db, requireDb } from '@/config/firebase';
import { createNotification } from '@/services/notifications';
import type { CallParticipant, CallSession, VehicleType } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';

const CALLS_COLLECTION = 'calls';
const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || '').replace(/\/+$/, '');
const SUPABASE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || '';

export async function startCallSession(params: {
  callerId: string;
  callerName: string;
  callerPrivateId?: string;
  calleeId: string;
  calleeName: string;
  calleePrivateId?: string;
  conversationId?: string;
  routeLabel?: string;
  vehicleType?: VehicleType;
}): Promise<CallSession> {
  if (params.callerId === params.calleeId) {
    throw new Error('You cannot call yourself.');
  }

  const firestore = requireDb();
  const ref = doc(collection(firestore, CALLS_COLLECTION));
  const now = Date.now();
  const roomName = params.conversationId
    ? `gt_${params.conversationId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64)}`
    : `gt_call_${ref.id}`;

  const session: CallSession = {
    id: ref.id,
    conversationId: params.conversationId,
    roomName,
    callerId: params.callerId,
    callerName: params.callerName,
    callerPrivateId: params.callerPrivateId,
    calleeId: params.calleeId,
    calleeName: params.calleeName,
    calleePrivateId: params.calleePrivateId,
    routeLabel: params.routeLabel,
    vehicleType: params.vehicleType,
    status: 'ringing',
    createdAt: now,
    updatedAt: now,
  };

  await setDoc(ref, stripUndefined(session));

  // Best-effort alert notification for missed/incoming call history & lock-screen actions
  createNotification({
    userId: params.calleeId,
    category: 'alerts',
    type: 'incoming_call',
    title: params.callerName,
    body: params.routeLabel
      ? `Incoming Voice Call · ${params.routeLabel}`
      : 'Incoming Private ID Call',
    targetRoute: '/voice-call',
    targetParams: {
      callId: session.id,
      role: 'callee',
      peerName: params.callerName,
      peerId: params.callerId,
      routeLabel: params.routeLabel || '',
      vehicleType: params.vehicleType || 'car',
    },
  }).catch(() => {});

  return session;
}

export function subscribeToCallSession(
  callId: string,
  onChange: (session: CallSession | null) => void,
  onError?: (err: Error) => void
) {
  if (!db) {
    onChange(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, CALLS_COLLECTION, callId),
    (snap) => {
      onChange(snap.exists() ? (snap.data() as CallSession) : null);
    },
    (err) => onError?.(err)
  );
}

/**
 * Listens for ALL fresh incoming calls directed to the signed-in user.
 * Used both globally (IncomingCallBanner) and inside `/voice-call` for Call Waiting.
 */
export function subscribeToAllIncomingCalls(
  userId: string,
  onChange: (calls: CallSession[]) => void,
  onError?: (err: Error) => void
) {
  if (!db) {
    onChange([]);
    return () => {};
  }

  // Query single field (calleeId) to avoid any composite-index delay; filter fresh ringing client-side
  const q = query(collection(db, CALLS_COLLECTION), where('calleeId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      // Ignore stale ringing calls older than 3 minutes, while tolerating clock skew
      const fresh = snapshot.docs
        .map((d) => d.data() as CallSession)
        .filter((c) => {
          if (c.status !== 'ringing') return false;
          const age = now - (c.createdAt || 0);
          return age < 180_000 && age > -180_000;
        })
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      onChange(fresh);
    },
    (err) => {
      console.warn('Incoming call listener error:', err);
      onError?.(err);
      onChange([]);
    }
  );
}

/**
 * Listens for the newest live incoming call directed to the signed-in user across all app screens.
 */
export function subscribeToIncomingCalls(
  userId: string,
  onChange: (call: CallSession | null) => void,
  onError?: (err: Error) => void
) {
  return subscribeToAllIncomingCalls(userId, (calls) => onChange(calls[0] ?? null), onError);
}

/**
 * Acknowledges that the callee's device is actively ringing so the caller's UI
 * transitions from "Calling..." to "Ringing..." just like WhatsApp.
 */
export async function markCallRinging(callId: string): Promise<void> {
  if (!db || !callId) return;
  const now = Date.now();
  await updateDoc(doc(db, CALLS_COLLECTION, callId), {
    calleeRingingAt: now,
    updatedAt: now,
  }).catch(() => {});
}

export async function setCallHold(callId: string, uid: string, held: boolean): Promise<void> {
  if (!db || !callId || !uid) return;
  await updateDoc(doc(db, CALLS_COLLECTION, callId), {
    heldBy: held ? arrayUnion(uid) : arrayRemove(uid),
    updatedAt: Date.now(),
  }).catch(() => {});
}

/**
 * Merges two active/held calls into a single shared LiveKit conference room.
 * Updates both Firestore call docs so all participants auto-join the merged room.
 */
export async function mergeCallsIntoConference(params: {
  primaryCallId: string;
  secondaryCallId: string;
  mergedRoomName: string;
  participants: CallParticipant[];
}): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  const payload = {
    mergedIntoRoom: params.mergedRoomName,
    participants: params.participants,
    heldBy: [],
    updatedAt: now,
  };
  await Promise.all([
    updateDoc(doc(firestore, CALLS_COLLECTION, params.primaryCallId), payload),
    updateDoc(doc(firestore, CALLS_COLLECTION, params.secondaryCallId), payload),
  ]);
}

export async function answerCallSession(callId: string): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  await updateDoc(doc(firestore, CALLS_COLLECTION, callId), {
    status: 'accepted',
    answeredAt: now,
    updatedAt: now,
  });
}

export async function declineCallSession(
  callId: string,
  reason: 'declined' | 'busy' = 'declined'
): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  await updateDoc(doc(firestore, CALLS_COLLECTION, callId), {
    status: reason,
    endedAt: now,
    updatedAt: now,
  });
}

/**
 * Fetches a single call session once (used to re-attach cleanly when reopening
 * a live call from the Android notification bar after Activity recreation).
 */
export async function getCallSession(callId: string): Promise<CallSession | null> {
  if (!db || !callId) return null;
  const snap = await getDoc(doc(db, CALLS_COLLECTION, callId));
  return snap.exists() ? (snap.data() as CallSession) : null;
}

/**
 * Finds the user's most recent live `accepted` call (either as caller or callee),
 * optionally scoped to a specific peer. Used to auto-reattach on app reopen after
 * Recents swipe and to prevent creating duplicate calls to the same person.
 */
export async function findActiveAcceptedCall(
  userId: string,
  peerId?: string
): Promise<CallSession | null> {
  if (!db || !userId) return null;
  const maxAgeMs = 4 * 60 * 60 * 1000; // 4 hours safety window
  const now = Date.now();

  const [asCaller, asCallee] = await Promise.all([
    getDocs(query(collection(db, CALLS_COLLECTION), where('callerId', '==', userId))),
    getDocs(query(collection(db, CALLS_COLLECTION), where('calleeId', '==', userId))),
  ]);

  const candidates = [...asCaller.docs, ...asCallee.docs]
    .map((d) => d.data() as CallSession)
    .filter((c) => {
      if (c.status !== 'accepted') return false;
      const ts = c.answeredAt || c.updatedAt || c.createdAt || 0;
      if (now - ts > maxAgeMs) return false;
      if (peerId) {
        return c.callerId === peerId || c.calleeId === peerId;
      }
      return true;
    })
    .sort((a, b) => (b.answeredAt || b.createdAt || 0) - (a.answeredAt || a.createdAt || 0));

  return candidates[0] ?? null;
}

export async function endCallSession(
  callId: string,
  reason: 'ended' | 'missed' = 'ended',
  missedInfo?: {
    calleeId?: string;
    callerName?: string;
    callerId?: string;
    routeLabel?: string;
  }
): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  await updateDoc(doc(firestore, CALLS_COLLECTION, callId), {
    status: reason,
    endedAt: now,
    updatedAt: now,
  });

  // WhatsApp-style Missed Call alert in receiver's Notification Center & lock screen
  if (reason === 'missed' && missedInfo?.calleeId && missedInfo.callerName) {
    createNotification({
      userId: missedInfo.calleeId,
      category: 'alerts',
      type: 'missed_call',
      title: 'Missed Voice Call',
      body: missedInfo.routeLabel
        ? `Missed call from ${missedInfo.callerName} · ${missedInfo.routeLabel}`
        : `Missed Private ID call from ${missedInfo.callerName}`,
      targetRoute: '/(tabs)/chat',
    }).catch(() => {});
  }
}

export interface LiveKitTokenResponse {
  token: string;
  serverUrl: string;
  roomName: string;
}

export interface LiveKitTokenResult {
  data: LiveKitTokenResponse | null;
  error?: string;
}

/**
 * Requests a short-lived private LiveKit audio room token from the Supabase Edge Function
 * (`call-token`). Never exposes phone numbers or LiveKit secrets to the mobile app.
 */
export async function requestLiveKitCallToken(roomName: string): Promise<LiveKitTokenResult> {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    return { data: null, error: 'Voice calling is temporarily unavailable. Please try again later.' };
  }
  if (!auth?.currentUser) {
    return { data: null, error: 'Sign in required to start voice audio.' };
  }
  try {
    const firebaseToken = await auth.currentUser.getIdToken();
    const res = await fetch(`${SUPABASE_URL}/functions/v1/call-token`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${firebaseToken}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ roomName }),
    });
    const body = (await res.json().catch(() => ({}))) as Partial<LiveKitTokenResponse> & {
      error?: string;
      message?: string;
    };
    if (!res.ok) {
      return {
        data: null,
        error: 'Unable to connect voice audio right now. Please try again.',
      };
    }
    if (!body.token || !body.serverUrl) {
      return { data: null, error: 'Unable to connect voice audio right now. Please try again.' };
    }
    return {
      data: {
        token: body.token,
        serverUrl: body.serverUrl,
        roomName: body.roomName || roomName,
      },
    };
  } catch {
    return {
      data: null,
      error: 'Connection issue while starting voice call. Please check your internet.',
    };
  }
}
