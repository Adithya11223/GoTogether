import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Notifications from 'expo-notifications';
import {
  AndroidAudioContentType,
  AndroidAudioUsage,
  AndroidImportance,
  AndroidNotificationVisibility,
} from 'expo-notifications';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { Platform } from 'react-native';

import { auth, db } from '@/config/firebase';
import {
  hasNativeOngoingCallService,
  startNativeOngoingCallService,
  stopNativeOngoingCallService,
  updateNativeOngoingCallService,
} from '../../modules/ongoing-call-service';
import type { AppNotification } from '@/types/models';

const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || '').replace(/\/+$/, '');
const SUPABASE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || '';

export const CALL_CATEGORY_ID = 'incoming_call';
export const CALL_ACTION_ANSWER = 'answer';
export const CALL_ACTION_DECLINE = 'decline';

export const ONGOING_CALL_CATEGORY_ID = 'ongoing_call_actions';
export const ONGOING_CALL_ACTION_RETURN = 'ongoing_return';
export const ONGOING_CALL_ACTION_END = 'ongoing_end';
export const ONGOING_CALL_NOTIFICATION_ID = 'gotogether-ongoing-call';

let handlerConfigured = false;
let channelsReady = false;
let categoriesReady = false;

export const isExpoGoAndroid =
  Platform.OS === 'android' && Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

export function getChannelForNotification(category: AppNotification['category'], type: string): string {
  if (type === 'incoming_call') return 'calls_ring';
  if (category === 'chat') return 'chat';
  return 'trips';
}

/**
 * Configures foreground OS notification banners & Android notification channels.
 * Safe to call multiple times; no-op on Web.
 */
export async function setupPushNotifications(): Promise<void> {
  if (Platform.OS === 'web') return;

  if (!handlerConfigured) {
    handlerConfigured = true;
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
  }

  if (!categoriesReady) {
    categoriesReady = true;
    try {
      await Promise.allSettled([
        Notifications.setNotificationCategoryAsync(CALL_CATEGORY_ID, [
          {
            identifier: CALL_ACTION_ANSWER,
            buttonTitle: 'Answer',
            options: {
              opensAppToForeground: true,
            },
          },
          {
            identifier: CALL_ACTION_DECLINE,
            buttonTitle: 'Decline',
            options: {
              isDestructive: true,
              opensAppToForeground: false,
            },
          },
        ]),
        Notifications.setNotificationCategoryAsync(ONGOING_CALL_CATEGORY_ID, [
          {
            identifier: ONGOING_CALL_ACTION_RETURN,
            buttonTitle: 'Return',
            options: {
              opensAppToForeground: true,
            },
          },
          {
            identifier: ONGOING_CALL_ACTION_END,
            buttonTitle: 'End Call',
            options: {
              isDestructive: true,
              opensAppToForeground: false,
            },
          },
        ]),
      ]);
    } catch {
      // Ignore if category registration is unsupported
    }
  }

  if (Platform.OS === 'android' && !channelsReady) {
    channelsReady = true;
    await Promise.allSettled([
      Notifications.setNotificationChannelAsync('trips', {
        name: 'Trip & Boarding OTP Alerts',
        importance: AndroidImportance.MAX,
        vibrationPattern: [0, 220, 120, 220],
        enableVibrate: true,
        enableLights: true,
        lightColor: '#0F766E',
        showBadge: true,
        lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
        sound: 'default',
      }),
      Notifications.setNotificationChannelAsync('chat', {
        name: 'Pool Chat Messages',
        importance: AndroidImportance.HIGH,
        vibrationPattern: [0, 160],
        enableVibrate: true,
        enableLights: true,
        lightColor: '#0F766E',
        showBadge: true,
        lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
        sound: 'default',
      }),
      Notifications.setNotificationChannelAsync('calls', {
        name: 'Private ID Calls (Legacy)',
        importance: AndroidImportance.MAX,
        vibrationPattern: [0, 600, 400, 600],
        enableVibrate: true,
        enableLights: true,
        lightColor: '#10B981',
        showBadge: true,
        lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
        sound: 'incoming_ringtone.wav',
      }),
      Notifications.setNotificationChannelAsync('calls_ring', {
        name: 'Incoming Private ID Calls',
        importance: AndroidImportance.MAX,
        vibrationPattern: [0, 750, 500, 750, 500, 750, 500, 750],
        enableVibrate: true,
        enableLights: true,
        lightColor: '#10B981',
        showBadge: true,
        lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
        sound: 'incoming_ringtone.wav',
        bypassDnd: true,
        audioAttributes: {
          usage: AndroidAudioUsage.NOTIFICATION_RINGTONE,
          contentType: AndroidAudioContentType.SONIFICATION,
        },
      }),
      Notifications.setNotificationChannelAsync('ongoing_call', {
        name: 'Ongoing Voice Call',
        importance: AndroidImportance.LOW,
        enableVibrate: false,
        enableLights: false,
        showBadge: false,
        lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
        sound: null,
      }),
    ]);
  }
}

let ongoingServiceActive = false;

/**
 * Displays or silently updates the persistent Android/iOS notification bar entry
 * while a Private ID call is running.
 * On Android APKs containing `OngoingCallService`, this runs a real Foreground Service
 * (`stopWithTask="false"` + `foregroundServiceType="microphone"`) so calls survive
 * swiping GoTogether away from the Recents screen!
 */
export async function showOrUpdateOngoingCallNotification(input: {
  callId: string;
  title: string;
  body: string;
  useForegroundService?: boolean;
  startedAtMs?: number;
  isHeld?: boolean;
}): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const startedAtMs = input.startedAtMs ?? 0;
    const isHeld = Boolean(input.isHeld);
    if (Platform.OS === 'android' && hasNativeOngoingCallService && input.useForegroundService) {
      if (!ongoingServiceActive) {
        const started = await startNativeOngoingCallService(
          input.title,
          input.body,
          input.callId,
          startedAtMs,
          isHeld
        );
        if (started) {
          ongoingServiceActive = true;
          await Notifications.dismissNotificationAsync(ONGOING_CALL_NOTIFICATION_ID).catch(() => {});
          return;
        }
      } else {
        const updated = await updateNativeOngoingCallService(
          input.title,
          input.body,
          input.callId,
          startedAtMs,
          isHeld
        );
        if (updated) return;
      }
    }

    await setupPushNotifications();
    const perms = await Notifications.getPermissionsAsync();
    if (perms.status !== 'granted') return;

    await Notifications.scheduleNotificationAsync({
      identifier: ONGOING_CALL_NOTIFICATION_ID,
      content: {
        title: input.title,
        body: input.body,
        sound: false,
        sticky: true,
        autoDismiss: false,
        categoryIdentifier: ONGOING_CALL_CATEGORY_ID,
        data: {
          type: 'ongoing_call',
          targetRoute: '/voice-call',
          targetParams: {
            callId: input.callId,
            resume: '1',
          },
        },
        ...(Platform.OS === 'android' ? { channelId: 'ongoing_call' } : {}),
      },
      trigger: null,
    });
  } catch {
    // Non-fatal
  }
}

/**
 * Stops the Android Foreground Service (if running) and clears the ongoing-call notification.
 */
export async function dismissOngoingCallNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  ongoingServiceActive = false;
  try {
    await Promise.allSettled([
      stopNativeOngoingCallService(),
      Notifications.dismissNotificationAsync(ONGOING_CALL_NOTIFICATION_ID),
    ]);
  } catch {
    // Non-fatal
  }
}

/**
 * Dismisses any active OS incoming-call notification for a given callId once
 * the user answers, declines, or ends the call inside the app.
 */
export async function dismissCallNotification(callId: string): Promise<void> {
  if (Platform.OS === 'web' || !callId) return;
  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    const matches = presented.filter((item) => {
      const data = item.request.content.data as
        | { callId?: string; targetParams?: { callId?: string } }
        | undefined;
      return (
        data?.targetParams?.callId === callId ||
        data?.callId === callId ||
        item.request.identifier.includes(callId)
      );
    });
    await Promise.allSettled(
      matches.map((m) => Notifications.dismissNotificationAsync(m.request.identifier))
    );
  } catch {
    // Non-fatal
  }
}

/**
 * Requests OS notification permission and, when running inside a dev/preview/production
 * build (or iOS), registers the Expo Push Token on `users/{uid}` for closed-app delivery.
 * In Expo Go on Android, skips remote token registration safely (local banners still work!).
 */
export async function registerPushTokenForUser(
  uid: string,
  options?: { promptIfNeeded?: boolean }
): Promise<{ granted: boolean; token: string | null }> {
  if (Platform.OS === 'web' || !uid) {
    return { granted: false, token: null };
  }

  await setupPushNotifications();

  try {
    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing.status;

    if (finalStatus !== 'granted' && options?.promptIfNeeded !== false) {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }

    if (finalStatus !== 'granted') {
      return { granted: false, token: null };
    }

    // Expo SDK 53+ blocks remote push tokens inside Expo Go on Android
    if (isExpoGoAndroid) {
      return { granted: true, token: null };
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      (Constants as unknown as { easConfig?: { projectId?: string } }).easConfig?.projectId;

    if (!projectId) {
      return { granted: true, token: null };
    }

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenRes.data;

    if (token && db) {
      await updateDoc(doc(db, 'users', uid), {
        expoPushToken: token,
        expoPushPlatform: Platform.OS === 'ios' ? 'ios' : 'android',
        updatedAt: Date.now(),
      }).catch(() => {});
    }

    return { granted: true, token };
  } catch {
    return { granted: false, token: null };
  }
}

/**
 * Fires an instant real Android/iOS Notification Center & Lock Screen banner
 * for a GoTogether alert. Works in BOTH Expo Go and installed APKs!
 */
export async function showLocalBannerNotification(item: AppNotification): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    await setupPushNotifications();
    const perms = await Notifications.getPermissionsAsync();
    if (perms.status !== 'granted') return;

    const channelId = getChannelForNotification(item.category, item.type);
    const isCall = item.type === 'incoming_call';
    await Notifications.scheduleNotificationAsync({
      content: {
        title: item.title,
        body: item.body,
        sound: isCall ? 'incoming_ringtone.wav' : 'default',
        sticky: isCall,
        ...(isCall ? { categoryIdentifier: CALL_CATEGORY_ID } : {}),
        data: {
          notificationId: item.id,
          targetRoute: item.targetRoute ?? '',
          targetParams: item.targetParams ?? {},
        },
        ...(Platform.OS === 'android' ? { channelId } : {}),
      },
      trigger: null,
    });
  } catch {
    // Non-fatal
  }
}

/**
 * Best-effort remote push dispatch via Supabase Edge Function `send-push`
 * so closed/locked phones receive real lock-screen notifications on APK builds.
 */
export async function sendRemotePushForNotification(input: {
  recipientId: string;
  title: string;
  body: string;
  category: AppNotification['category'];
  type: string;
  targetRoute?: string;
  targetParams?: Record<string, string>;
}): Promise<void> {
  if (!db || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || !auth?.currentUser) return;
  if (input.recipientId === auth.currentUser.uid) return;

  try {
    const snap = await getDoc(doc(db, 'users', input.recipientId));
    const token = snap.exists()
      ? (snap.data() as { expoPushToken?: string }).expoPushToken
      : undefined;
    if (!token || !token.startsWith('ExponentPushToken[')) return;

    const firebaseToken = await auth.currentUser.getIdToken();
    const channelId = getChannelForNotification(input.category, input.type);
    const isCall = input.type === 'incoming_call';
    const isChat = input.category === 'chat';
    const convId = input.targetParams?.conversationId;
    const callId = input.targetParams?.callId;

    const payload: Record<string, unknown> = {
      to: token,
      title: input.title,
      body: input.body,
      channelId,
      data: {
        targetRoute: input.targetRoute ?? '',
        targetParams: input.targetParams ?? {},
      },
    };
    if (isChat && convId) {
      payload.tag = `chat-${convId}`;
      payload.collapseId = `chat-${convId}`;
      payload.threadId = `chat-${convId}`;
    } else if (isCall) {
      payload.categoryId = CALL_CATEGORY_ID;
      payload.ttl = 45;
      payload.sticky = true;
      if (callId) {
        payload.tag = `call-${callId}`;
        payload.collapseId = `call-${callId}`;
        payload.threadId = `call-${callId}`;
      }
    }

    const res = await fetch(`${SUPABASE_URL}/functions/v1/send-push`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${firebaseToken}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok && __DEV__) {
      const detail = await res.text().catch(() => '');
      console.warn('[GoTogether:PushDispatch]', res.status, detail);
    }
  } catch (err) {
    if (__DEV__) {
      console.warn('[GoTogether:PushDispatch]', err);
    }
    // Remote push is best-effort — never block booking/chat/call flows
  }
}
