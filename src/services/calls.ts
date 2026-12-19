import {
  collection,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';

import { auth, db, requireDb } from '@/config/firebase';
import { createNotification } from '@/services/notifications';
import type { CallSession, VehicleType } from '@/types/models';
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

  // Best-effort alert notification for missed/incoming call history
  createNotification({
    userId: params.calleeId,
    category: 'alerts',
    type: 'incoming_call',
    title: `Private ID Call from ${params.callerName}`,
    body: params.routeLabel ? `Regarding ${params.routeLabel}` : 'In-app private call',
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
 * Listens for live incoming calls directed to the signed-in user across all app screens.
 */
export function subscribeToIncomingCalls(
  userId: string,
  onChange: (call: CallSession | null) => void
) {
  if (!db) {
    onChange(null);
    return () => {};
  }

  const q = query(
    collection(db, CALLS_COLLECTION),
    where('calleeId', '==', userId),
    where('status', '==', 'ringing')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      // Ignore stale ringing calls older than 90 seconds
      const fresh = snapshot.docs
        .map((d) => d.data() as CallSession)
        .filter((c) => now - c.createdAt < 90_000)
        .sort((a, b) => b.createdAt - a.createdAt);
      onChange(fresh[0] ?? null);
    },
    () => onChange(null)
  );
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

export async function declineCallSession(callId: string): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  await updateDoc(doc(firestore, CALLS_COLLECTION, callId), {
    status: 'declined',
    endedAt: now,
    updatedAt: now,
  });
}

export async function endCallSession(
  callId: string,
  reason: 'ended' | 'missed' = 'ended'
): Promise<void> {
  const firestore = requireDb();
  const now = Date.now();
  await updateDoc(doc(firestore, CALLS_COLLECTION, callId), {
    status: reason,
    endedAt: now,
    updatedAt: now,
  });
}

export interface LiveKitTokenResponse {
  token: string;
  serverUrl: string;
  roomName: string;
}

/**
 * Requests a short-lived private LiveKit audio room token from the Supabase Edge Function
 * (`call-token`). Never exposes phone numbers or LiveKit secrets to the mobile app.
 */
export async function requestLiveKitCallToken(roomName: string): Promise<LiveKitTokenResponse | null> {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !auth?.currentUser) return null;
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
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<LiveKitTokenResponse>;
    if (!data.token || !data.serverUrl) return null;
    return {
      token: data.token,
      serverUrl: data.serverUrl,
      roomName: data.roomName || roomName,
    };
  } catch {
    return null;
  }
}
