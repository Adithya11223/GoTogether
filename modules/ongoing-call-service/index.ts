import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';
import { Platform } from 'react-native';

interface OngoingCallServiceNative {
  isSupported: () => boolean;
  getActiveCallId?: () => string | null;
  consumePendingEndCallId?: () => string | null;
  start: (
    title: string,
    body: string,
    callId: string,
    startedAtMs: number,
    isHeld: boolean
  ) => Promise<boolean>;
  update: (
    title: string,
    body: string,
    callId: string,
    startedAtMs: number,
    isHeld: boolean
  ) => Promise<boolean>;
  stop: () => Promise<boolean>;
  addListener?: (
    eventName: 'onNotificationEndCall',
    listener: (payload: { callId: string }) => void
  ) => EventSubscription;
}

const nativeMod =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<OngoingCallServiceNative>('OngoingCallService')
    : null;

/**
 * True when running inside an APK that includes the upgraded native Android
 * `OngoingCallService` (`stopWithTask="false"` + `foregroundServiceType="microphone"`).
 */
export const hasNativeOngoingCallService = Boolean(nativeMod?.isSupported?.());

export function getActiveServiceCallId(): string | null {
  if (!nativeMod?.getActiveCallId) return null;
  try {
    return nativeMod.getActiveCallId() ?? null;
  } catch {
    return null;
  }
}

export function consumePendingEndCallId(): string | null {
  if (!nativeMod?.consumePendingEndCallId) return null;
  try {
    return nativeMod.consumePendingEndCallId() ?? null;
  } catch {
    return null;
  }
}

export function subscribeToNotificationEndCall(
  listener: (callId: string) => void
): () => void {
  if (!nativeMod?.addListener) return () => {};
  try {
    const sub = nativeMod.addListener('onNotificationEndCall', (payload) => {
      if (payload?.callId) listener(payload.callId);
    });
    return () => sub.remove();
  } catch {
    return () => {};
  }
}

export async function startNativeOngoingCallService(
  title: string,
  body: string,
  callId: string,
  startedAtMs = 0,
  isHeld = false
): Promise<boolean> {
  if (!nativeMod) return false;
  try {
    return await nativeMod.start(title, body, callId, startedAtMs, isHeld);
  } catch {
    return false;
  }
}

export async function updateNativeOngoingCallService(
  title: string,
  body: string,
  callId: string,
  startedAtMs = 0,
  isHeld = false
): Promise<boolean> {
  if (!nativeMod) return false;
  try {
    return await nativeMod.update(title, body, callId, startedAtMs, isHeld);
  } catch {
    return false;
  }
}

export async function stopNativeOngoingCallService(): Promise<void> {
  if (!nativeMod) return;
  try {
    await nativeMod.stop();
  } catch {
    // Non-fatal
  }
}
