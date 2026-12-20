import Constants, { ExecutionEnvironment } from 'expo-constants';

let initialized = false;

/**
 * Initializes LiveKit / WebRTC JS globals as early as possible on native iOS/Android builds.
 * Safely skipped inside Expo Go where native WebRTC binaries are not bundled.
 */
export function ensureVoiceGlobals(): void {
  if (initialized) return;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const lk = require('@livekit/react-native') as { registerGlobals?: () => void };
    if (typeof lk?.registerGlobals === 'function') {
      lk.registerGlobals();
      initialized = true;
    }
  } catch {
    // Native module unavailable (e.g. Expo Go)
  }
}
