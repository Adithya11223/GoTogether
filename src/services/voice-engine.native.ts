import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

import { ensureVoiceGlobals } from '@/services/voice-bootstrap';
import type { VoiceEngineCallbacks, VoiceEngineController } from '@/services/voice-engine';

interface LiveKitNativeModule {
  registerGlobals: () => void;
  AudioSession: {
    configureAudio: (config: Record<string, unknown>) => Promise<void>;
    startAudioSession: () => Promise<void>;
    stopAudioSession: () => Promise<void>;
    setDefaultRemoteAudioTrackVolume?: (volume: number) => Promise<void>;
    selectAudioOutput: (deviceId: string) => Promise<void>;
  };
  AndroidAudioTypePresets: {
    communication: Record<string, unknown>;
  };
}

function loadLiveKitNative(): LiveKitNativeModule | null {
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
    return null;
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const lk = require('@livekit/react-native') as LiveKitNativeModule;
    if (!lk || typeof lk.registerGlobals !== 'function' || !lk.AudioSession) {
      return null;
    }
    return lk;
  } catch {
    return null;
  }
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Native (iOS/Android) LiveKit WebRTC voice engine.
 * - Initializes globals at startup via `voice-bootstrap.native.ts`.
 * - Configures Android loudspeaker default (`['bluetooth','headset','speaker','earpiece']`),
 *   remote track volume 1.0, and explicitly publishes the local audio track.
 * - Only reports "Two-way voice live" when BOTH local mic is published AND remote audio is subscribed.
 */
export function createVoiceEngine(callbacks: VoiceEngineCallbacks): VoiceEngineController {
  let activeRoom: {
    disconnect: () => Promise<void>;
    localParticipant: {
      setMicrophoneEnabled: (enabled: boolean) => Promise<unknown>;
      publishTrack: (track: unknown, options?: Record<string, unknown>) => Promise<unknown>;
    };
    remoteParticipants: Map<string, { trackPublications: Map<string, { kind?: string; isSubscribed?: boolean }> }>;
  } | null = null;
  let activeLk: LiveKitNativeModule | null = null;
  let sessionStarted = false;
  let hasLocalMic = false;
  let hasRemoteAudio = false;
  let hasPeer = false;
  let isOnHold = false;
  let lastMuted = false;
  let manualDisconnect = false;

  const reportAudioState = (fallbackDetail?: string) => {
    if (isOnHold) {
      callbacks.onStateChange('connected', 'Call on hold • Audio paused');
      return;
    }
    const peerCount = activeRoom?.remoteParticipants.size ?? (hasPeer ? 1 : 0);
    callbacks.onParticipantCount?.(peerCount + 1);
    if (hasLocalMic && hasRemoteAudio) {
      const label =
        peerCount > 1
          ? `Conference live • ${peerCount + 1} people on call`
          : 'Two-way voice live • Mic & speaker active';
      callbacks.onStateChange('peer_joined', label);
    } else if (hasLocalMic && hasPeer) {
      callbacks.onStateChange('connected', 'Mic live • Waiting for peer audio track...');
    } else if (hasLocalMic) {
      callbacks.onStateChange('connected', 'Mic live • Waiting for other side...');
    } else if (hasRemoteAudio) {
      callbacks.onStateChange('connected', 'Hearing peer • Starting your mic...');
    } else {
      callbacks.onStateChange('connecting', fallbackDetail || 'Setting up audio tracks...');
    }
  };

  return {
    async connect(serverUrl: string, token: string) {
      const lk = loadLiveKitNative();
      if (!lk) {
        callbacks.onStateChange(
          'dev_build_needed',
          'Live voice token ready! Install the EAS Android APK build to stream microphone audio on mobile (Expo Go does not include WebRTC).'
        );
        return;
      }

      callbacks.onStateChange('connecting', 'Starting voice audio...');

      try {
        ensureVoiceGlobals();

        const {
          Room,
          RoomEvent,
          Track,
          createLocalAudioTrack,
          // eslint-disable-next-line @typescript-eslint/no-require-imports
        } = require('livekit-client') as typeof import('livekit-client');

        activeLk = lk;
        await lk.AudioSession.configureAudio({
          android: {
            // Default to loudspeaker so voice is audible immediately without holding phone to ear
            preferredOutputList: ['bluetooth', 'headset', 'speaker', 'earpiece'],
            audioTypeOptions: lk.AndroidAudioTypePresets.communication,
          },
          ios: {
            defaultOutput: 'speaker',
          },
        });
        await lk.AudioSession.setDefaultRemoteAudioTrackVolume?.(1.0);
        await lk.AudioSession.startAudioSession();
        sessionStarted = true;

        // Give Android's main-thread AudioSwitch handler time to acquire focus & enumerate outputs
        await delay(250);

        const room = new Room({
          adaptiveStream: false,
          dynacast: false,
          audioCaptureDefaults: {
            autoGainControl: true,
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
        activeRoom = room as unknown as typeof activeRoom;

        room.on(RoomEvent.LocalTrackPublished, (pub) => {
          if (pub.kind === Track.Kind.Audio) {
            hasLocalMic = true;
            reportAudioState();
          }
        });

        room.on(RoomEvent.TrackSubscribed, (track) => {
          if (track.kind === Track.Kind.Audio) {
            hasRemoteAudio = true;
            hasPeer = true;
            reportAudioState();
          }
        });

        room.on(RoomEvent.TrackUnsubscribed, (track) => {
          if (track.kind === Track.Kind.Audio) {
            hasRemoteAudio = false;
            reportAudioState();
          }
        });

        room.on(RoomEvent.ParticipantConnected, () => {
          hasPeer = true;
          reportAudioState();
        });

        room.on(RoomEvent.ParticipantDisconnected, () => {
          hasPeer = room.remoteParticipants.size > 0;
          if (!hasPeer) {
            hasRemoteAudio = false;
          }
          reportAudioState();
        });

        room.on(RoomEvent.Reconnecting, () => {
          callbacks.onStateChange('connecting', 'Network weak — reconnecting voice...');
        });

        room.on(RoomEvent.Reconnected, () => {
          reportAudioState();
        });

        room.on(RoomEvent.Disconnected, () => {
          if (manualDisconnect) return;
          hasLocalMic = false;
          hasRemoteAudio = false;
          callbacks.onStateChange('connecting', 'Reconnecting voice...');
          callbacks.onUnexpectedDisconnect?.();
        });

        room.on(RoomEvent.MediaDevicesError, (err) => {
          callbacks.onStateChange(
            'error',
            `Mic error: ${err instanceof Error ? err.message : String(err)}`
          );
        });

        await room.connect(serverUrl, token, {
          autoSubscribe: true,
          maxRetries: 3,
          peerConnectionTimeout: 20_000,
        });

        hasPeer = room.remoteParticipants.size > 0;
        for (const p of room.remoteParticipants.values()) {
          for (const pub of p.trackPublications.values()) {
            if (pub.kind === Track.Kind.Audio && pub.isSubscribed) {
              hasRemoteAudio = true;
            }
          }
        }

        // Explicitly create & publish local mic track (more reliable than auto-publish on Android)
        try {
          const audioTrack = await createLocalAudioTrack({
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          });
          await room.localParticipant.publishTrack(audioTrack, {
            source: Track.Source.Microphone,
          });
          hasLocalMic = true;
        } catch (micErr) {
          // Fallback to standard setMicrophoneEnabled if custom constraints aren't supported
          try {
            await room.localParticipant.setMicrophoneEnabled(true);
            hasLocalMic = true;
          } catch (fallbackErr) {
            const msg =
              fallbackErr instanceof Error
                ? fallbackErr.message
                : micErr instanceof Error
                  ? micErr.message
                  : 'Unable to publish microphone.';
            callbacks.onStateChange('error', `Mic publish failed: ${msg}`);
            return;
          }
        }

        // Ensure Android speaker output is selected cleanly when ready
        if (Platform.OS === 'android') {
          lk.AudioSession.selectAudioOutput('speaker').catch(() => {});
        }

        reportAudioState();
      } catch (err) {
        if (sessionStarted && activeLk) {
          activeLk.AudioSession.stopAudioSession().catch(() => {});
          sessionStarted = false;
        }
        const message =
          err instanceof Error ? err.message : 'Unable to start native voice audio.';
        callbacks.onStateChange('error', message);
      }
    },

    async setMuted(muted: boolean) {
      lastMuted = muted;
      if (!activeRoom) return;
      try {
        await activeRoom.localParticipant.setMicrophoneEnabled(!muted && !isOnHold);
      } catch {
        // Ignore if already disconnected
      }
    },

    async setHold(held: boolean) {
      isOnHold = held;
      if (activeLk && sessionStarted) {
        try {
          await activeLk.AudioSession.setDefaultRemoteAudioTrackVolume?.(held ? 0.0 : 1.0);
        } catch {
          // Ignore if device doesn't support volume scaling
        }
      }
      if (activeRoom) {
        try {
          await activeRoom.localParticipant.setMicrophoneEnabled(!held && !lastMuted);
        } catch {
          // Ignore if disconnected
        }
      }
      reportAudioState();
    },

    async setSpeaker(speaker: boolean) {
      if (!activeLk || !sessionStarted) return;
      try {
        const deviceId =
          Platform.OS === 'ios'
            ? speaker
              ? 'force_speaker'
              : 'default'
            : speaker
              ? 'speaker'
              : 'earpiece';
        await activeLk.AudioSession.selectAudioOutput(deviceId);
      } catch {
        // Ignore if device doesn't support switching audio route
      }
    },

    async disconnect() {
      manualDisconnect = true;
      const room = activeRoom;
      const lk = activeLk;
      activeRoom = null;
      activeLk = null;
      hasLocalMic = false;
      hasRemoteAudio = false;
      hasPeer = false;
      if (room) {
        await room.disconnect().catch(() => {});
      }
      if (sessionStarted && lk) {
        sessionStarted = false;
        await lk.AudioSession.stopAudioSession().catch(() => {});
      }
    },
  };
}
