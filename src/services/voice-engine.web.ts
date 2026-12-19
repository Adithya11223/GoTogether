import { Room, RoomEvent, Track, type RemoteTrack } from 'livekit-client';

import type { VoiceEngineCallbacks, VoiceEngineController } from '@/services/voice-engine';

/**
 * Real two-way WebRTC voice engine for Web browsers powered by LiveKit Cloud.
 */
export function createVoiceEngine(callbacks: VoiceEngineCallbacks): VoiceEngineController {
  let room: Room | null = null;
  const attachedElements = new Map<string, HTMLMediaElement>();

  const detachElement = (sid: string) => {
    const el = attachedElements.get(sid);
    if (el) {
      el.remove();
      attachedElements.delete(sid);
    }
  };

  const cleanupAllElements = () => {
    for (const el of attachedElements.values()) {
      el.remove();
    }
    attachedElements.clear();
  };

  const attachRemoteAudio = (track: RemoteTrack) => {
    if (track.kind !== Track.Kind.Audio || !track.sid) return;
    detachElement(track.sid);
    const el = track.attach();
    el.style.display = 'none';
    el.autoplay = true;
    document.body.appendChild(el);
    attachedElements.set(track.sid, el);
    el.play?.().catch(() => {});
  };

  return {
    async connect(serverUrl: string, token: string) {
      callbacks.onStateChange('connecting', 'Connecting voice audio...');

      try {
        const nextRoom = new Room({
          adaptiveStream: false,
          dynacast: false,
          audioCaptureDefaults: {
            autoGainControl: true,
            echoCancellation: true,
            noiseSuppression: true,
          },
        });
        room = nextRoom;

        nextRoom.on(RoomEvent.TrackSubscribed, (track) => {
          attachRemoteAudio(track);
          if (track.kind === Track.Kind.Audio) {
            callbacks.onStateChange('peer_joined', 'Two-way voice live');
          }
        });

        nextRoom.on(RoomEvent.TrackUnsubscribed, (track) => {
          if (track.sid) detachElement(track.sid);
        });

        nextRoom.on(RoomEvent.ParticipantConnected, () => {
          callbacks.onStateChange('peer_joined', 'Two-way voice live');
        });

        nextRoom.on(RoomEvent.ParticipantDisconnected, () => {
          if (nextRoom.remoteParticipants.size === 0) {
            callbacks.onStateChange('connected', 'Waiting for other person audio...');
          }
        });

        nextRoom.on(RoomEvent.Disconnected, () => {
          cleanupAllElements();
        });

        await nextRoom.connect(serverUrl, token);
        await nextRoom.startAudio().catch(() => {});
        await nextRoom.localParticipant.setMicrophoneEnabled(true);

        // Attach any audio tracks already published before we joined
        for (const participant of nextRoom.remoteParticipants.values()) {
          for (const pub of participant.trackPublications.values()) {
            if (pub.track && pub.track.kind === Track.Kind.Audio) {
              attachRemoteAudio(pub.track as RemoteTrack);
            }
          }
        }

        if (nextRoom.remoteParticipants.size > 0) {
          callbacks.onStateChange('peer_joined', 'Two-way voice live');
        } else {
          callbacks.onStateChange('connected', 'Audio ready • Waiting for other side...');
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Unable to connect voice microphone.';
        callbacks.onStateChange('error', message);
      }
    },

    async setMuted(muted: boolean) {
      if (!room) return;
      try {
        await room.localParticipant.setMicrophoneEnabled(!muted);
      } catch {
        // Ignore mute toggle error if disconnected
      }
    },

    async setSpeaker(speaker: boolean) {
      // Browsers route audio via the active system output device; adjust gain slightly for feedback
      const vol = speaker ? 1.0 : 0.85;
      for (const el of attachedElements.values()) {
        el.volume = vol;
      }
    },

    async disconnect() {
      const current = room;
      room = null;
      cleanupAllElements();
      if (current) {
        await current.disconnect().catch(() => {});
      }
    },
  };
}
