/**
 * No-op on Web — browsers already provide native WebRTC globals.
 * Metro picks `voice-bootstrap.native.ts` on iOS/Android.
 */
export function ensureVoiceGlobals(): void {}
