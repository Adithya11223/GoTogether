import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

interface OngoingCallServiceNative {
  isSupported: () => boolean;
  start: (title: string, body: string, callId: string) => Promise<boolean>;
  update: (title: string, body: string, callId: string) => Promise<boolean>;
  stop: () => Promise<boolean>;
}

const nativeMod =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<OngoingCallServiceNative>('OngoingCallService')
    : null;

/**
 * True when running inside an APK that includes the native Android `OngoingCallService`
 * (`stopWithTask="false"` + `foregroundServiceType="microphone"`).
 */
export const hasNativeOngoingCallService = Boolean(nativeMod?.isSupported?.());

export async function startNativeOngoingCallService(
  title: string,
  body: string,
  callId: string
): Promise<boolean> {
  if (!nativeMod) return false;
  try {
    return await nativeMod.start(title, body, callId);
  } catch {
    return false;
  }
}

export async function updateNativeOngoingCallService(
  title: string,
  body: string,
  callId: string
): Promise<boolean> {
  if (!nativeMod) return false;
  try {
    return await nativeMod.update(title, body, callId);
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
