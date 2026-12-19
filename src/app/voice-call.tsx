import { MaterialIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { safeBack } from '@/utils/navigation';

function formatCallId(uid?: string): string {
  if (!uid) return 'GT-PRIVATE';
  return `GT-${uid.slice(0, 6).toUpperCase()}`;
}

export default function VoiceCallScreen() {
  const { peerName, peerId, routeLabel, vehicleType } = useLocalSearchParams<{
    peerName?: string;
    peerId?: string;
    routeLabel?: string;
    vehicleType?: string;
  }>();
  const { user } = useAuth();

  const [isMuted, setIsMuted] = useState(false);
  const [isSpeaker, setIsSpeaker] = useState(false);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const displayPeer = peerName || 'GoTogether Member';
  const initials = displayPeer
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  const isBike = vehicleType === 'bike';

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
          <View style={[styles.avatar, Shadow.card]}>
            <Text style={styles.avatarText}>{initials || 'GT'}</Text>
          </View>
        </View>

        <Text style={styles.name}>{displayPeer}</Text>

        <View style={styles.idPill}>
          <MaterialIcons name="badge" size={14} color={Palette.primary} />
          <Text style={styles.idText}>ID: {formatCallId(peerId)}</Text>
        </View>

        <Text style={styles.timer}>
          {mm}:{ss} • VoIP preview (WebRTC required for live audio)
        </Text>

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
          Your ID: <Text style={styles.mono}>{formatCallId(user?.uid)}</Text> • Mobile Never Shared
        </Text>
      </View>

      {/* Call Controls */}
      <View style={[styles.controlsCard, Shadow.nav]}>
        <View style={styles.controlsRow}>
          <Pressable onPress={() => setIsMuted((m) => !m)} style={styles.controlItem}>
            <View style={[styles.ctrlCircle, isMuted && styles.ctrlCircleActive]}>
              <MaterialIcons
                name={isMuted ? 'mic-off' : 'mic'}
                size={22}
                color={isMuted ? Palette.onPrimary : Palette.onSurface}
              />
            </View>
            <Text style={styles.ctrlLabel}>{isMuted ? 'Muted' : 'Mute'}</Text>
          </Pressable>

          <Pressable onPress={() => setIsSpeaker((s) => !s)} style={styles.controlItem}>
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

        <Pressable onPress={() => safeBack('/(tabs)/chat')} style={styles.endBtn}>
          <MaterialIcons name="call-end" size={22} color={Palette.onError} />
          <Text style={styles.endText}>End Call</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
    backgroundColor: Palette.surface,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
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
  endBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: Radius.full,
    backgroundColor: Palette.error,
  },
  endText: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onError },
});
