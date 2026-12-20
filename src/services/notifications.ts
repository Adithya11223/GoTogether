import {
  collection,
  deleteDoc,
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
import { sendRemotePushForNotification } from '@/services/push-notifications';
import type { AppNotification, UserProfile } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';
import { notificationCreateSchema } from '@/utils/validators';

const NOTIFICATIONS_COLLECTION = 'notifications';

const OTP_TRIP_ALERT_TYPES = new Set([
  'otp_verified',
  'booking_confirmed',
  'booking_requested',
  'booking_rejected',
  'booking_cancelled',
  'ride_cancelled',
  'ride_completed',
]);

/**
 * Enforces the user's Notification toggles saved in Settings (`appSettings`).
 */
export function shouldShowNotification(
  item: AppNotification,
  appSettings?: UserProfile['appSettings']
): boolean {
  const settings = appSettings ?? {};
  if (item.category === 'chat' && settings.chatAlerts === false) {
    return false;
  }
  if (
    (OTP_TRIP_ALERT_TYPES.has(item.type) || item.category === 'trips') &&
    settings.otpAlerts === false
  ) {
    return false;
  }
  if (item.type === 'route_alert' && !settings.routeAlerts) {
    return false;
  }
  return true;
}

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

  // Best-effort remote push dispatch so locked/closed APK devices get a lock-screen banner
  sendRemotePushForNotification({
    recipientId: notification.userId,
    title: notification.title,
    body: notification.body,
    category: notification.category,
    type: notification.type,
    targetRoute: notification.targetRoute,
    targetParams: notification.targetParams,
  }).catch(() => {});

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

/**
 * Deletes ONLY this notification document from the recipient's inbox.
 * Never touches rides, bookings, chats, reviews, or any other collection.
 */
export async function deleteNotification(notificationId: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, NOTIFICATIONS_COLLECTION, notificationId));
}

/**
 * Permanently deletes ALL notification documents owned by `userId` from Firestore
 * (chunked in batches of 450 to respect Firestore's 500-op batch limit).
 * Leaves rides, bookings, chats, and reviews completely untouched.
 */
export async function clearAllNotifications(userId: string): Promise<void> {
  const firestore = requireDb();
  const snapshot = await getDocs(
    query(collection(firestore, NOTIFICATIONS_COLLECTION), where('userId', '==', userId))
  );
  if (snapshot.empty) return;

  const docs = snapshot.docs;
  for (let i = 0; i < docs.length; i += 450) {
    const batch = writeBatch(firestore);
    for (const item of docs.slice(i, i + 450)) {
      batch.delete(item.ref);
    }
    await batch.commit();
  }
}
