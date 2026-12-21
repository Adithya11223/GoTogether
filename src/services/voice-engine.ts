export type VoiceEngineState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'peer_joined'
  | 'dev_build_needed'
  | 'error';

export interface VoiceEngineCallbacks {
  onStateChange: (state: VoiceEngineState, detail?: string) => void;
  onParticipantCount?: (count: number) => void;
  onUnexpectedDisconnect?: () => void;
}

export interface VoiceEngineController {
  connect: (serverUrl: string, token: string) => Promise<void>;
  setMuted: (muted: boolean) => Promise<void>;
  setHold: (held: boolean) => Promise<void>;
  setSpeaker: (speaker: boolean) => Promise<void>;
  disconnect: () => Promise<void>;
}

/**
 * Fallback stub used only for TypeScript resolution.
 * Metro automatically picks `voice-engine.web.ts` on Web and `voice-engine.native.ts` on iOS/Android.
 */
export function createVoiceEngine(callbacks: VoiceEngineCallbacks): VoiceEngineController {
  return {
    async connect() {
      callbacks.onStateChange(
        'dev_build_needed',
        'Voice stream needs LiveKit Cloud + EAS dev build on mobile.'
      );
    },
    async setMuted() {},
    async setHold() {},
    async setSpeaker() {},
    async disconnect() {},
  };
}
