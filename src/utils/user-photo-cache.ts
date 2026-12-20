import { doc, getDoc } from 'firebase/firestore';

import { auth, db } from '@/config/firebase';

const PHOTO_TTL_MS = 120_000; // 2 minutes

interface CacheEntry {
  url: string | null;
  fetchedAt: number;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<string | null>>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeUserPhotos(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getCachedUserPhoto(uid?: string | null): string | null | undefined {
  if (!uid) return undefined;
  const entry = cache.get(uid);
  return entry ? entry.url : undefined;
}

export function setCachedUserPhoto(uid: string, photoURL: string | null | undefined): void {
  if (!uid) return;
  const normalized = photoURL && photoURL.trim().length > 0 ? photoURL.trim() : null;
  const prev = cache.get(uid);
  cache.set(uid, { url: normalized, fetchedAt: Date.now() });
  if (!prev || prev.url !== normalized) {
    notify();
  }
}

export function clearUserPhotoCache(): void {
  cache.clear();
  inFlight.clear();
  notify();
}

export async function loadUserPhoto(uid?: string | null): Promise<string | null> {
  if (!uid || !db || !auth?.currentUser) return null;

  const entry = cache.get(uid);
  if (entry && Date.now() - entry.fetchedAt < PHOTO_TTL_MS) {
    return entry.url;
  }

  const existing = inFlight.get(uid);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const snap = await getDoc(doc(db!, 'users', uid));
      const data = snap.exists() ? (snap.data() as { photoURL?: string }) : null;
      const url = data?.photoURL && data.photoURL.trim().length > 0 ? data.photoURL.trim() : null;
      cache.set(uid, { url, fetchedAt: Date.now() });
      notify();
      return url;
    } catch {
      return entry?.url ?? null;
    } finally {
      inFlight.delete(uid);
    }
  })();

  inFlight.set(uid, promise);
  return promise;
}
