import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';

import { db, requireDb } from '@/config/firebase';
import type { UnblockRequest } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';

const UNBLOCK_REQUESTS_COLLECTION = 'unblockRequests';

export async function getLatestUnblockRequest(userId: string): Promise<UnblockRequest | null> {
  if (!db || !userId) return null;
  try {
    const snap = await getDocs(
      query(collection(db, UNBLOCK_REQUESTS_COLLECTION), where('userId', '==', userId))
    );
    if (snap.empty) return null;
    const all = snap.docs
      .map((d) => d.data() as UnblockRequest)
      .sort((a, b) => Number(b.requestedAt || 0) - Number(a.requestedAt || 0));
    return all[0] ?? null;
  } catch {
    return null;
  }
}

export async function submitUnblockRequest(params: {
  userId: string;
  fullName: string;
  privateId?: string;
  email?: string;
  phoneNumber?: string;
  reason?: string;
}): Promise<{ ok: true; alreadyPending: boolean; request: UnblockRequest }> {
  const firestore = requireDb();

  // Check if user already has a pending request to prevent duplicate spam
  const existing = await getLatestUnblockRequest(params.userId);
  if (existing && existing.status === 'pending') {
    return { ok: true, alreadyPending: true, request: existing };
  }

  const now = Date.now();
  const safeReason = (params.reason || '').trim().slice(0, 380);
  const finalReason =
    safeReason.length >= 3
      ? safeReason
      : 'I request Synergy Admin to review and unblock my GoTogether account. I will use the app responsibly.';

  const reqRef = doc(collection(firestore, UNBLOCK_REQUESTS_COLLECTION));
  const record: UnblockRequest = {
    id: reqRef.id,
    userId: params.userId,
    fullName: params.fullName.trim() || 'GoTogether Member',
    privateId: params.privateId?.trim() || undefined,
    email: params.email?.trim() || undefined,
    phoneNumber: params.phoneNumber?.trim() || undefined,
    reason: finalReason,
    status: 'pending',
    requestedAt: now,
  };

  await setDoc(reqRef, stripUndefined(record));
  return { ok: true, alreadyPending: false, request: record };
}
