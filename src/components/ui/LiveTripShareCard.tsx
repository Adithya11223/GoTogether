import { MaterialIcons } from '@expo/vector-icons';
import { formatDistanceToNow } from 'date-fns';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import {
  getActiveLiveTripShare,
  pushLiveTripLocation,
  shareLiveTripLink,
  startLiveTripShare,
  stopLiveTripShare,
} from '@/services/live-tracking';
import type { LiveTripShare, Ride } from '@/types/models';

const UPDATE_INTERVAL_MS = 60_000; // Every 1 min (safe & Spark-plan friendly)

interface LiveTripShareCardProps {
  ride: Ride;
  ownerId: string;
  ownerName: string;
  ownerRole: 'driver' | 'passenger';
  bookingId?: string;
}

/**
 * Reusable Live Trip Sharing card for active trips.
 * - Starts a single unguessable share link (`liveTrips/{token}`).
 * - Automatically updates foreground GPS every 60 seconds while the screen is open.
 * - Opens WhatsApp/SMS share sheet with the live link + OpenStreetMap pin.
 */
export function LiveTripShareCard({
  ride,
  ownerId,
  ownerName,
  ownerRole,
  bookingId,
}: LiveTripShareCardProps) {
  const { colors: Palette, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(Palette, isDark), [Palette, isDark]);
  const { profile } = useAuth();
  const [share, setShare] = useState<LiveTripShare | null>(null);
  const [busy, setBusy] = useState(false);
  const [autoStarted, setAutoStarted] = useState(false);
  const autoStartTriedRef = useRef(false);

  const autoShareEnabled = Boolean(profile?.liveTripSharingEnabled);
  const isEligibleAutoRide =
    (ride.status === 'active' || ride.status === 'in_progress') &&
    (ride.estimatedDistanceKm ?? 0) >= 2;
  const hasTrustedContacts = (profile?.trustedContacts?.length ?? 0) > 0;

  useEffect(() => {
    let active = true;
    getActiveLiveTripShare(ride.id, ownerId)
      .then(async (existing) => {
        if (!active) return;
        if (existing) {
          setShare(existing);
          return;
        }
        // Respect "Auto-share 2 km+ live trips" from Settings
        if (autoShareEnabled && isEligibleAutoRide && !autoStartTriedRef.current) {
          autoStartTriedRef.current = true;
          try {
            const started = await startLiveTripShare({
              ride,
              ownerId,
              ownerName,
              ownerRole,
              bookingId,
            });
            if (active) {
              setShare(started);
              setAutoStarted(true);
            }
          } catch {
            // Silent fallback — user can still tap Share manually
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [ride, ownerId, ownerName, ownerRole, bookingId, autoShareEnabled, isEligibleAutoRide]);

  // Foreground periodic GPS updater while share is active
  useEffect(() => {
    if (!share || share.status !== 'active') return;
    const token = share.token;

    const timer = setInterval(() => {
      pushLiveTripLocation(token).then((coords) => {
        if (coords) {
          setShare((prev) =>
            prev && prev.token === token
              ? { ...prev, latitude: coords.latitude, longitude: coords.longitude, updatedAt: Date.now() }
              : prev
          );
        }
      });
    }, UPDATE_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [share]);

  const handleStartAndShare = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await startLiveTripShare({
        ride,
        ownerId,
        ownerName,
        ownerRole,
        bookingId,
      });
      setShare(next);
      await shareLiveTripLink(next);
    } catch (err) {
      Alert.alert(
        'Could not start sharing',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReshare = async () => {
    if (!share || busy) return;
    setBusy(true);
    try {
      const freshCoords = await pushLiveTripLocation(share.token);
      const updated = freshCoords
        ? { ...share, latitude: freshCoords.latitude, longitude: freshCoords.longitude, updatedAt: Date.now() }
        : share;
      setShare(updated);
      await shareLiveTripLink(updated);
    } finally {
      setBusy(false);
    }
  };

  const handleStop = () => {
    if (!share || busy) return;
    Alert.alert('Stop Live Sharing?', 'Your family will no longer see new GPS updates on this link.', [
      { text: 'Keep Sharing', style: 'cancel' },
      {
        text: 'Stop',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await stopLiveTripShare(share.token, 'ended');
            setShare(null);
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  return (
    <View style={[styles.card, Shadow.card, share && styles.cardActive]}>
      <View style={styles.topRow}>
        <View style={[styles.iconWrap, share && styles.iconWrapActive]}>
          <MaterialIcons
            name={share ? 'share-location' : 'my-location'}
            size={20}
            color={share ? Palette.onSuccessContainer : Palette.primary}
          />
        </View>
        <View style={styles.flex}>
          <Text style={styles.title}>
            {share ? 'Live Trip Sharing Active' : 'Share Live Trip'}
          </Text>
          <Text style={styles.sub}>
            {share
              ? `Updated ${formatDistanceToNow(new Date(share.updatedAt), { addSuffix: true })}${
                  autoStarted ? ' • Auto-started via Settings' : ' • Updates every 1 min'
                }`
              : 'Send one live tracking link to family on WhatsApp/SMS'}
          </Text>
          {autoShareEnabled && !hasTrustedContacts ? (
            <Pressable onPress={() => router.push('/safety-sos')}>
              <Text style={styles.contactHint}>Add a trusted contact in Safety Center ›</Text>
            </Pressable>
          ) : null}
        </View>
        {share ? (
          <View style={styles.livePill}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>LIVE</Text>
          </View>
        ) : null}
      </View>

      {share ? (
        <View style={styles.actionsRow}>
          <Pressable
            disabled={busy}
            onPress={handleReshare}
            style={[styles.primaryBtn, styles.flex]}>
            <MaterialIcons name="share" size={16} color={Palette.onPrimary} />
            <Text style={styles.primaryBtnText}>Send Link</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              router.push({ pathname: '/track/[token]', params: { token: share.token } })
            }
            style={styles.secondaryBtn}>
            <MaterialIcons name="map" size={16} color={Palette.primary} />
            <Text style={styles.secondaryBtnText}>Map</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={handleStop} style={styles.stopBtn}>
            <Text style={styles.stopBtnText}>Stop</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          disabled={busy}
          onPress={handleStartAndShare}
          style={styles.primaryBtn}>
          {busy ? (
            <ActivityIndicator size="small" color={Palette.onPrimary} />
          ) : (
            <>
              <MaterialIcons name="share-location" size={18} color={Palette.onPrimary} />
              <Text style={styles.primaryBtnText}>Share Live Tracking Link</Text>
            </>
          )}
        </Pressable>
      )}
    </View>
  );
}

const makeStyles = (Palette: AppPalette, isDark: boolean) => StyleSheet.create({
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardActive: {
    backgroundColor: isDark ? '#18181B' : '#F4F4F5',
    borderLeftWidth: 4,
    borderLeftColor: Palette.success,
    elevation: 0,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flex: 1, minWidth: 0 },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconWrapActive: { backgroundColor: Palette.successContainer },
  title: { fontFamily: FontFamily.bold, fontSize: 14, color: Palette.onSurface },
  sub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  contactHint: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.primary,
    marginTop: 2,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
    flexShrink: 0,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Palette.success },
  liveText: { fontFamily: FontFamily.bold, fontSize: 10, color: Palette.onSuccessContainer },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.full,
    backgroundColor: Palette.primary,
  },
  primaryBtnText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onPrimary },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  secondaryBtnText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onPrimaryContainer },
  stopBtn: {
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.full,
    backgroundColor: Palette.errorContainer,
  },
  stopBtnText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.error },
});
