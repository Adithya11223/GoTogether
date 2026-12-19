import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

import { db, requireDb } from '@/config/firebase';
import type { AppNotification } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';
import { notificationCreateSchema } from '@/utils/validators';

const NOTIFICATIONS_COLLECTION = 'notifications';

/**
 * Persists a user notification in Firestore. Safe best-effort helper — validates with Zod.
 */
export async function createNotification(input: {
  userId: string;
  category: AppNotification['category'];
  type: string;
  title: string;
  body: string;
  targetRoute?: string;
  targetParams?: Record<string, string>;
}): Promise<AppNotification | null> {
  if (!db) return null;
  const parsed = notificationCreateSchema.safeParse({
    userId: input.userId,
    category: input.category,
    type: input.type,
    title: input.title,
    body: input.body,
    targetRoute: input.targetRoute,
  });
  if (!parsed.success) return null;

  const firestore = requireDb();
  const ref = doc(collection(firestore, NOTIFICATIONS_COLLECTION));
  const notification: AppNotification = {
    id: ref.id,
    userId: parsed.data.userId,
    category: parsed.data.category,
    type: parsed.data.type,
    title: parsed.data.title,
    body: parsed.data.body,
    targetRoute: parsed.data.targetRoute,
    targetParams: input.targetParams,
    isRead: false,
    createdAt: Date.now(),
  };

  await setDoc(ref, stripUndefined(notification));
  return notification;
}

/**
 * Live subscription to a user's notifications sorted newest first.
 */
export function subscribeToNotifications(
  userId: string,
  onChange: (items: AppNotification[]) => void,
  onError?: (err: Error) => void
) {
  if (!db) {
    onChange([]);
    return () => {};
  }

  const q = query(collection(db, NOTIFICATIONS_COLLECTION), where('userId', '==', userId));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => d.data() as AppNotification)
        .sort((a, b) => b.createdAt - a.createdAt);
      onChange(list);
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const firestore = requireDb();
  await updateDoc(doc(firestore, NOTIFICATIONS_COLLECTION, notificationId), {
    isRead: true,
    readAt: Date.now(),
  });
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const firestore = requireDb();
  const snapshot = await getDocs(
    query(
      collection(firestore, NOTIFICATIONS_COLLECTION),
      where('userId', '==', userId),
      where('isRead', '==', false)
    )
  );
  if (snapshot.empty) return;

  const batch = writeBatch(firestore);
  const now = Date.now();
  for (const item of snapshot.docs) {
    batch.update(item.ref, { isRead: true, readAt: now });
  }
  await batch.commit();
}
