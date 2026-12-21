import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import {
  answerCallSession,
  declineCallSession,
  endCallSession,
  requestLiveKitCallToken,
  startCallSession,
  subscribeToCallSession,
} from '@/services/calls';
import { ensurePermission } from '@/services/permissions';
import { getUserProfile } from '@/services/users';
import { createVoiceEngine, type VoiceEngineController, type VoiceEngineState } from '@/services/voice-engine';
import type { CallSession, VehicleType } from '@/types/models';
import { safeBack } from '@/utils/navigation';
import { startIncomingRingtone, startWebRingtone } from '@/utils/ringtone';

function stopNativeVibration() {
  if (Platform.OS === 'web') return;
  try {
    Vibration.cancel();
  } catch {
    // Ignore on platforms without vibration support
  }
}

function formatCallId(uid?: string): string {
  if (!uid) return 'GT-PRIVATE';
  return `GT-${uid.slice(0, 6).toUpperCase()}`;
}

export default function VoiceCallScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const {
    callId: initialCallId,
    role,
    conversationId,
    peerName,
    peerId,
    routeLabel,
    vehicleType,
  } = useLocalSearchParams<{
    callId?: string;
    role?: 'caller' | 'callee';
    conversationId?: string;
    peerName?: string;
    peerId?: string;
    routeLabel?: string;
    vehicleType?: string;
  }>();
  const { user, profile } = useAuth();

  const [session, setSession] = useState<CallSession | null>(null);
  const [activeCallId, setActiveCallId] = useState<string | null>(initialCallId || null);
  const [audioStatus, setAudioStatus] = useState<VoiceEngineState>('idle');
  const [audioDetail, setAudioDetail] = useState<string>('');
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(Platform.OS === 'android');
  const [seconds, setSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [micReady, setMicReady] = useState<boolean | null>(null);
  const [peerPrivateId, setPeerPrivateId] = useState<string | null>(null);
  const startedRef = useRef(false);
  const voiceEngineRef = useRef<VoiceEngineController | null>(null);

  const isCallee = role === 'callee';
  const mode: VehicleType = vehicleType === 'bike' ? 'bike' : 'car';

  // Fetch the peer's real GoTogether Private ID (GT-XXXXXX) so both sides always match
  useEffect(() => {
    if (!peerId) return;
    let active = true;
    getUserProfile(peerId)
      .then((p) => {
        if (active && p?.privateId) setPeerPrivateId(p.privateId);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [peerId]);

  // Caller: create live ringing call session in Firestore
  useEffect(() => {
    if (isCallee || initialCallId || !user || !peerId || startedRef.current) return;
    startedRef.current = true;
    startCallSession({
      callerId: user.uid,
      callerName: profile?.fullName || user.displayName || 'GoTogether Member',
      callerPrivateId: profile?.privateId,
      calleeId: peerId,
      calleeName: peerName || 'GoTogether Member',
      conversationId,
      routeLabel,
      vehicleType: mode,
    })
      .then((created) => {
        setSession(created);
        setActiveCallId(created.id);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to start call.');
      });
  }, [isCallee, initialCallId, user, peerId, peerName, profile, conversationId, routeLabel, mode]);

  // Subscribe to real-time call status updates (ringing -> accepted -> ended/declined)
  useEffect(() => {
    if (!activeCallId) return;
    const unsub = subscribeToCallSession(activeCallId, (next) => {
      setSession(next);
    });
    return unsub;
  }, [activeCallId]);

  // Request LiveKit room token and connect real two-way audio once call is accepted
  useEffect(() => {
    if (session?.status !== 'accepted') return;
    let active = true;
    const engine = createVoiceEngine({
      onStateChange: (state, detail) => {
        if (!active) return;
        setAudioStatus(state);
        setAudioDetail(detail || '');
      },
    });
    voiceEngineRef.current = engine;

    const startAudio = async () => {
      if (Platform.OS === 'web' || Platform.OS === 'android') {
        const ok = await ensurePermission('microphone', { silent: true });
        if (!active) return;
        setMicReady(ok);
        if (Platform.OS === 'web' && !ok) {
          setAudioStatus('error');
          setAudioDetail('Microphone permission blocked in browser. Allow Mic and call again.');
          return;
        }
        if (Platform.OS === 'android' && !ok) {
          // Only error if running inside native APK (Expo Go returns false because WebRTC isn't bundled)
          const nativeInfo = await import('expo-constants').then(
            (m) => m.default.executionEnvironment !== m.ExecutionEnvironment.StoreClient
          );
          if (nativeInfo) {
            setAudioStatus('error');
            setAudioDetail('Microphone permission required for voice calls. Enable it in Settings.');
            return;
          }
        }
      }

      setAudioStatus('connecting');
      setAudioDetail('Fetching secure room token...');
      const tokRes = await requestLiveKitCallToken(session.roomName);
      if (!active) return;
      if (!tokRes.data) {
        setAudioStatus('error');
        setAudioDetail(tokRes.error || 'Unable to connect voice audio right now. Please try again.');
        return;
      }
      await engine.connect(tokRes.data.serverUrl, tokRes.data.token);
    };

    startAudio();

    return () => {
      active = false;
      engine.disconnect().catch(() => {});
      if (voiceEngineRef.current === engine) {
        voiceEngineRef.current = null;
      }
    };
  }, [session?.status, session?.roomName]);

  // Ringing haptic/vibration pulse on native + Web Audio ringtone/ringback on web
  useEffect(() => {
    if (session?.status !== 'ringing') {
      stopNativeVibration();
      return;
    }

    const stopTone = isCallee ? startIncomingRingtone() : startWebRingtone('outgoing');
    let pulse: ReturnType<typeof setInterval> | null = null;

    if (Platform.OS !== 'web') {
      if (isCallee) {
        try {
          Vibration.vibrate([0, 700, 600], true);
        } catch {
          // Ignore if device blocks vibration
        }
      } else {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      }
      pulse = setInterval(() => {
        Haptics.impactAsync(
          isCallee ? Haptics.ImpactFeedbackStyle.Heavy : Haptics.ImpactFeedbackStyle.Light
        ).catch(() => {});
      }, 2000);
    }

    return () => {
      stopTone();
      if (pulse) clearInterval(pulse);
      stopNativeVibration();
    };
  }, [session?.status, isCallee]);

  // Auto-mark unanswered call as missed after 60 seconds on caller side
  useEffect(() => {
    if (isCallee || !activeCallId || session?.status !== 'ringing') return;
    const timeout = setTimeout(() => {
      endCallSession(activeCallId, 'missed').catch(() => {});
    }, 60_000);
    return () => clearTimeout(timeout);
  }, [isCallee, activeCallId, session?.status]);

  // Only tick call timer while call is accepted
  useEffect(() => {
    if (session?.status !== 'accepted') return;
    const timer = setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [session?.status]);

  const handleToggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      voiceEngineRef.current?.setMuted(next).catch(() => {});
      return next;
    });
  };

  const handleToggleSpeaker = () => {
    setIsSpeaker((prev) => {
      const next = !prev;
      voiceEngineRef.current?.setSpeaker(next).catch(() => {});
      return next;
    });
  };

  const handleAccept = async () => {
    if (!activeCallId) return;
    await answerCallSession(activeCallId).catch(() => {});
  };

  const handleDecline = async () => {
    voiceEngineRef.current?.disconnect().catch(() => {});
    if (activeCallId) {
      await declineCallSession(activeCallId).catch(() => {});
    }
    safeBack('/(tabs)/chat');
  };

  const handleEnd = async () => {
    voiceEngineRef.current?.disconnect().catch(() => {});
    if (activeCallId && session && session.status !== 'ended' && session.status !== 'declined') {
      await endCallSession(activeCallId, session.status === 'ringing' ? 'missed' : 'ended').catch(
        () => {}
      );
    }
    safeBack('/(tabs)/chat');
  };

  const displayPeer = peerName || (isCallee ? session?.callerName : session?.calleeName) || 'GoTogether Member';
  const resolvedPeerId = peerId || (isCallee ? session?.callerId : session?.calleeId) || undefined;

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  const isBike = mode === 'bike';

  const statusLabel = errorMsg
    ? errorMsg
    : !session
      ? 'Connecting...'
      : session.status === 'ringing'
        ? isCallee
          ? 'Incoming Private ID Call...'
          : 'Ringing...'
        : session.status === 'accepted'
          ? `${mm}:${ss} • Connected`
          : session.status === 'declined'
            ? 'Call declined'
            : session.status === 'missed'
              ? 'Call cancelled / unanswered'
              : 'Call ended';

  const showCalleeAnswer = isCallee && session?.status === 'ringing';
  const callClosed =
    session?.status === 'ended' || session?.status === 'declined' || session?.status === 'missed';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Top Privacy Bar */}
      <View style={styles.topBar}>
        <Pressable
          onPress={() => safeBack('/(tabs)/chat')}
          accessibilityLabel="Back to chat"
          style={[styles.iconCircle, Shadow.card]}>
          <MaterialIcons name="arrow-back" size={20} color={Palette.onSurface} />
        </Pressable>
        <View style={styles.privacyPill}>
          <MaterialIcons name="lock" size={14} color={Palette.onPrimaryContainer} />
          <Text style={styles.privacyText}>Private ID Call • Mobile Hidden</Text>
        </View>
        <Pressable
          onPress={() => router.push('/safety-sos')}
          accessibilityLabel="Open Safety Center"
          style={[styles.iconCircle, Shadow.card]}>
          <MaterialIcons name="shield" size={20} color={Palette.onSurface} />
        </Pressable>
      </View>

      {/* Caller Hero */}
      <View style={styles.centerHero}>
        <View style={styles.halo}>
          <Avatar
            uid={resolvedPeerId}
            name={displayPeer}
            size={112}
          />
        </View>

        <Text style={styles.name}>{displayPeer}</Text>

        <View style={styles.idPill}>
          <MaterialIcons name="badge" size={14} color={Palette.primary} />
          <Text style={styles.idText}>
            ID:{' '}
            {peerPrivateId ||
              (isCallee ? session?.callerPrivateId : session?.calleePrivateId) ||
              formatCallId(peerId)}
          </Text>
        </View>

        <Text style={[styles.timer, errorMsg ? { color: Palette.error } : null]}>
          {statusLabel}
        </Text>

        {session?.status === 'accepted' ? (
          <View
            style={[
              styles.audioNotice,
              (audioStatus === 'peer_joined' || audioStatus === 'connected') &&
                styles.audioNoticeLive,
              audioStatus === 'error' && styles.audioNoticeError,
            ]}>
            <MaterialIcons
              name={
                audioStatus === 'peer_joined'
                  ? 'graphic-eq'
                  : audioStatus === 'connected'
                    ? 'mic'
                    : audioStatus === 'error'
                      ? 'error-outline'
                      : 'mic-off'
              }
              size={15}
              color={
                audioStatus === 'peer_joined' || audioStatus === 'connected'
                  ? Palette.onSuccessContainer
                  : audioStatus === 'error'
                    ? Palette.error
                    : Palette.onAmberContainer
              }
            />
            <Text
              style={[
                styles.audioNoticeText,
                (audioStatus === 'peer_joined' || audioStatus === 'connected') && {
                  color: Palette.onSuccessContainer,
                },
                audioStatus === 'error' && { color: Palette.error },
              ]}>
              {audioDetail ||
                (Platform.OS === 'web' && micReady === false
                  ? 'Microphone blocked in browser — allow Mic to enable voice.'
                  : 'Connecting voice audio...')}
            </Text>
          </View>
        ) : null}

        {routeLabel ? (
          <View style={[styles.routePill, Shadow.card]}>
            <MaterialIcons
              name={isBike ? 'two-wheeler' : 'directions-car'}
              size={16}
              color={isBike ? Palette.amberBike : Palette.primary}
            />
            <Text style={styles.routeText}>{routeLabel}</Text>
          </View>
        ) : null}

        <Text style={styles.yourId}>
          Your ID:{' '}
          <Text style={styles.mono}>{profile?.privateId || formatCallId(user?.uid)}</Text> • Mobile
          Never Shared
        </Text>
      </View>

      {/* Call Controls */}
      <View style={[styles.controlsCard, Shadow.nav]}>
        {showCalleeAnswer ? (
          <View style={styles.answerRow}>
            <Pressable onPress={handleDecline} style={[styles.endBtn, styles.flex]}>
              <MaterialIcons name="call-end" size={22} color={Palette.onError} />
              <Text style={styles.endText}>Decline</Text>
            </Pressable>
            <Pressable onPress={handleAccept} style={[styles.acceptBtn, styles.flex]}>
              <MaterialIcons name="call" size={22} color={Palette.onPrimary} />
              <Text style={styles.endText}>Accept</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.controlsRow}>
              <Pressable onPress={handleToggleMute} style={styles.controlItem}>
                <View style={[styles.ctrlCircle, isMuted && styles.ctrlCircleActive]}>
                  <MaterialIcons
                    name={isMuted ? 'mic-off' : 'mic'}
                    size={22}
                    color={isMuted ? Palette.onPrimary : Palette.onSurface}
                  />
                </View>
                <Text style={styles.ctrlLabel}>{isMuted ? 'Muted' : 'Mute'}</Text>
              </Pressable>

              <Pressable onPress={handleToggleSpeaker} style={styles.controlItem}>
                <View style={[styles.ctrlCircle, isSpeaker && styles.ctrlCircleActive]}>
                  <MaterialIcons
                    name="volume-up"
                    size={22}
                    color={isSpeaker ? Palette.onPrimary : Palette.onSurface}
                  />
                </View>
                <Text style={styles.ctrlLabel}>Speaker</Text>
              </Pressable>

              <Pressable onPress={() => safeBack('/(tabs)/chat')} style={styles.controlItem}>
                <View style={styles.ctrlCircle}>
                  <MaterialIcons name="chat" size={22} color={Palette.onSurface} />
                </View>
                <Text style={styles.ctrlLabel}>Message</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={callClosed ? () => safeBack('/(tabs)/chat') : handleEnd}
              style={[styles.endBtn, callClosed && styles.closeBtn]}>
              <MaterialIcons
                name={callClosed ? 'close' : 'call-end'}
                size={22}
                color={callClosed ? Palette.onSurface : Palette.onError}
              />
              <Text style={[styles.endText, callClosed && { color: Palette.onSurface }]}>
                {callClosed ? 'Close' : 'End Call'}
              </Text>
            </Pressable>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    backgroundColor: Palette.surface,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
  flex: { flex: 1 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  privacyText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  centerHero: { alignItems: 'center', gap: Spacing.md },
  halo: {
    width: 144,
    height: 144,
    borderRadius: 72,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 112,
    height: 112,
    borderRadius: 56,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 4,
    borderColor: Palette.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: FontFamily.bold, fontSize: 34, color: Palette.primary },
  name: { fontFamily: FontFamily.bold, fontSize: 24, color: Palette.onSurface },
  idPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  idText: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onSurface },
  timer: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.primary, textAlign: 'center' },
  audioNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: 320,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.lg,
    backgroundColor: Palette.amberContainer,
  },
  audioNoticeLive: {
    backgroundColor: Palette.successContainer,
  },
  audioNoticeError: {
    backgroundColor: Palette.errorContainer,
  },
  audioNoticeText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 11,
    lineHeight: 16,
    color: Palette.onAmberContainer,
    textAlign: 'center',
  },
  routePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  routeText: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant },
  yourId: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  mono: { fontFamily: FontFamily.monoSemiBold, color: Palette.onSurface },
  controlsCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    gap: Spacing.lg,
  },
  controlsRow: { flexDirection: 'row', justifyContent: 'space-around' },
  controlItem: { alignItems: 'center', gap: 6 },
  ctrlCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlCircleActive: { backgroundColor: Palette.primary, borderColor: Palette.primary },
  ctrlLabel: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  answerRow: { flexDirection: 'row', gap: Spacing.md },
  acceptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: Radius.full,
    backgroundColor: Palette.success,
  },
  endBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: Radius.full,
    backgroundColor: Palette.error,
  },
  closeBtn: {
    backgroundColor: Palette.surfaceMuted,
  },
  endText: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onError },
});
