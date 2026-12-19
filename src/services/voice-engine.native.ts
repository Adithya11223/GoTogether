import type { VoiceEngineCallbacks, VoiceEngineController } from '@/services/voice-engine';

/**
 * Native (iOS/Android) voice adapter.
 * Standard Expo Go does not bundle native WebRTC binaries (`@livekit/react-native-webrtc`),
 * so calls gracefully keep live Firestore signaling until an EAS dev build/APK is installed.
 */
export function createVoiceEngine(callbacks: VoiceEngineCallbacks): VoiceEngineController {
  return {
    async connect() {
      callbacks.onStateChange(
        'dev_build_needed',
        'Live voice token ready! Install the EAS Android/iOS build to stream microphone audio on mobile (Expo Go does not include WebRTC).'
      );
    },
    async setMuted() {},
    async setSpeaker() {},
    async disconnect() {},
  };
}
