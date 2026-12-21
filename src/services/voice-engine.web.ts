import { Room, RoomEvent, Track, type RemoteTrack } from 'livekit-client';

import type { VoiceEngineCallbacks, VoiceEngineController } from '@/services/voice-engine';

/**
 * Real two-way WebRTC voice engine for Web browsers powered by LiveKit Cloud.
 */
export function createVoiceEngine(callbacks: VoiceEngineCallbacks): VoiceEngineController {
  let room: Room | null = null;
  let isOnHold = false;
  let lastMuted = false;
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
    el.muted = isOnHold;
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
            const total = nextRoom.remoteParticipants.size + 1;
            callbacks.onParticipantCount?.(total);
            callbacks.onStateChange(
              'peer_joined',
              total > 2 ? `Conference live • ${total} people on call` : 'Two-way voice live'
            );
          }
        });

        nextRoom.on(RoomEvent.TrackUnsubscribed, (track) => {
          if (track.sid) detachElement(track.sid);
        });

        nextRoom.on(RoomEvent.ParticipantConnected, () => {
          const total = nextRoom.remoteParticipants.size + 1;
          callbacks.onParticipantCount?.(total);
          callbacks.onStateChange(
            'peer_joined',
            total > 2 ? `Conference live • ${total} people on call` : 'Two-way voice live'
          );
        });

        nextRoom.on(RoomEvent.ParticipantDisconnected, () => {
          const total = nextRoom.remoteParticipants.size + 1;
          callbacks.onParticipantCount?.(total);
          if (nextRoom.remoteParticipants.size === 0) {
            callbacks.onStateChange('connected', 'Waiting for other person audio...');
          } else {
            callbacks.onStateChange(
              'peer_joined',
              total > 2 ? `Conference live • ${total} people on call` : 'Two-way voice live'
            );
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
      lastMuted = muted;
      if (!room) return;
      try {
        await room.localParticipant.setMicrophoneEnabled(!muted && !isOnHold);
      } catch {
        // Ignore mute toggle error if disconnected
      }
    },

    async setHold(held: boolean) {
      isOnHold = held;
      for (const el of attachedElements.values()) {
        el.muted = held;
      }
      if (room) {
        try {
          await room.localParticipant.setMicrophoneEnabled(!held && !lastMuted);
        } catch {
          // Ignore
        }
      }
      if (held) {
        callbacks.onStateChange('connected', 'Call on hold • Audio paused');
      } else {
        const total = (room?.remoteParticipants.size ?? 0) + 1;
        callbacks.onStateChange(
          total >= 2 ? 'peer_joined' : 'connected',
          total > 2
            ? `Conference live • ${total} people on call`
            : total === 2
              ? 'Two-way voice live'
              : 'Audio ready • Waiting for other side...'
        );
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
