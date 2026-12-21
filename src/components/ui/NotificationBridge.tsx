import * as Notifications from 'expo-notifications';
import { Href, router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { useActiveCall } from '@/providers/ActiveCallProvider';
import { useAuth } from '@/providers/AuthProvider';
import {
  answerCallSession,
  declineCallSession,
  getCallSession,
  markCallRinging,
} from '@/services/calls';
import { shouldShowNotification, subscribeToNotifications } from '@/services/notifications';
import {
  CALL_ACTION_ANSWER,
  CALL_ACTION_DECLINE,
  dismissCallNotification,
  isExpoGoAndroid,
  ONGOING_CALL_ACTION_END,
  ONGOING_CALL_ACTION_RETURN,
  registerPushTokenForUser,
  setupPushNotifications,
  showLocalBannerNotification,
} from '@/services/push-notifications';

/**
 * Global bridge that connects GoTogether's live Firestore alerts to the
 * mobile OS Notification Center & Lock Screen:
 * - Requests permission & registers Expo Push Token (on APK/dev builds & iOS).
 * - Pops real local banners immediately when brand-new alerts arrive (works in Expo Go too!).
 * - Deep-links directly to the right Chat / Ride / Trip / Call when tapped.
 */
export function NotificationBridge() {
  const { user, profile } = useAuth();
  const { activeCallId, session, endActiveCall } = useActiveCall();
  const endActiveCallRef = useRef(endActiveCall);
  const activeCallIdRef = useRef<string | null>(activeCallId);
  const activeStatusRef = useRef<string | null>(session?.status ?? null);
  const uid = user?.uid ?? null;
  const appSettingsRef = useRef(profile?.appSettings);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

  useEffect(() => {
    endActiveCallRef.current = endActiveCall;
  }, [endActiveCall]);

  useEffect(() => {
    activeCallIdRef.current = activeCallId;
    activeStatusRef.current = session?.status ?? null;
  }, [activeCallId, session?.status]);

  useEffect(() => {
    appSettingsRef.current = profile?.appSettings;
  }, [profile?.appSettings]);

  // Configure channels, call action buttons & tap/button deep-linking once
  useEffect(() => {
    if (Platform.OS === 'web') return;
    setupPushNotifications().catch(() => {});

    const handledIds = new Set<string>();
    const handleResponse = async (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const reqId = response.notification.request.identifier;
      const dedupeKey = `${reqId}:${response.actionIdentifier}`;
      if (handledIds.has(dedupeKey)) return;
      handledIds.add(dedupeKey);

      const data = response.notification.request.content.data as {
        targetRoute?: string;
        targetParams?: Record<string, string>;
      };
      const callId = data?.targetParams?.callId;

      if (response.actionIdentifier === ONGOING_CALL_ACTION_END) {
        await endActiveCallRef.current(callId).catch(() => {});
        return;
      }

      if (response.actionIdentifier === ONGOING_CALL_ACTION_RETURN && callId) {
        router.push({
          pathname: '/voice-call',
          params: { callId, resume: '1' },
        });
        return;
      }

      if (response.actionIdentifier === CALL_ACTION_DECLINE && callId) {
        await Notifications.dismissNotificationAsync(reqId).catch(() => {});
        declineCallSession(callId).catch(() => {});
        return;
      }

      if (response.actionIdentifier === CALL_ACTION_ANSWER && callId) {
        await Notifications.dismissNotificationAsync(reqId).catch(() => {});
        await dismissCallNotification(callId).catch(() => {});
        const existing = await getCallSession(callId).catch(() => null);
        if (existing && existing.status !== 'ringing') {
          router.push({
            pathname: '/voice-call',
            params: { callId, resume: '1' },
          });
          return;
        }
        await answerCallSession(callId).catch(() => {});
        router.push({
          pathname: '/voice-call',
          params: {
            ...(data.targetParams ?? {}),
            callId,
            role: 'callee',
          },
        });
        return;
      }

      if (data?.targetRoute === '/voice-call' && callId) {
        await Notifications.dismissNotificationAsync(reqId).catch(() => {});
        await dismissCallNotification(callId).catch(() => {});
        // Always resume from Firestore state when tapping a call notification body
        // so accepted calls keep their real elapsed timer instead of resetting to 00:01.
        router.push({
          pathname: '/voice-call',
          params: { callId, resume: '1' },
        });
        return;
      }

      if (data?.targetRoute) {
        router.push({
          pathname: data.targetRoute as Href['toString'] extends never ? never : string,
          params: data.targetParams ?? {},
        } as Href);
      } else {
        router.push('/notifications');
      }
    };

    // Handle cold-start notification tap (e.g. tapping Answer when app was closed)
    Notifications.getLastNotificationResponseAsync()
      .then((last) => handleResponse(last))
      .catch(() => {});

    const recvSub = Notifications.addNotificationReceivedListener((notification) => {
      const data = notification.request.content.data as {
        callId?: string;
        targetParams?: { callId?: string };
      };
      const incomingId = data?.targetParams?.callId || data?.callId;
      if (!incomingId) return;
      // Suppress duplicate incoming banner if this call is already answered or closed!
      if (
        activeCallIdRef.current === incomingId &&
        activeStatusRef.current &&
        activeStatusRef.current !== 'ringing'
      ) {
        Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => {});
        dismissCallNotification(incomingId).catch(() => {});
        return;
      }
      markCallRinging(incomingId).catch(() => {});
    });

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      handleResponse(response).catch(() => {});
    });

    return () => {
      recvSub.remove();
      sub.remove();
    };
  }, []);

  // Register permission + push token when user signs in
  useEffect(() => {
    if (!uid) {
      seenIdsRef.current.clear();
      initializedRef.current = false;
      return;
    }

    registerPushTokenForUser(uid, { promptIfNeeded: true }).catch(() => {});

    const unsub = subscribeToNotifications(
      uid,
      (items) => {
        if (!initializedRef.current) {
          // Record existing historical alerts so we never spam banners on app open
          for (const item of items) {
            seenIdsRef.current.add(item.id);
          }
          initializedRef.current = true;
          return;
        }

        const now = Date.now();
        for (const item of items) {
          if (seenIdsRef.current.has(item.id)) continue;
          seenIdsRef.current.add(item.id);

          // Only fire local fallback banners in Expo Go Android (where remote FCM is unavailable).
          // On installed APKs, real FCM v1 remote pushes already handle foreground, background & locked screens.
          const isRecent = now - item.createdAt < 120_000;
          if (
            isExpoGoAndroid &&
            !item.isRead &&
            isRecent &&
            shouldShowNotification(item, appSettingsRef.current)
          ) {
            showLocalBannerNotification(item).catch(() => {});
          }
        }
      },
      () => {}
    );

    return unsub;
  }, [uid]);

  return null;
}
