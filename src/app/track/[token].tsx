import { MaterialIcons } from '@expo/vector-icons';
import { formatDistanceToNow } from 'date-fns';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState, useMemo } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RouteMapView } from '@/components/ui/RouteMapView';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { buildGoogleMapsPinUrl, subscribeToLiveTrip } from '@/services/live-tracking';
import type { LiveTripShare } from '@/types/models';

/**
 * Public read-only Live Trip Tracking screen (`/track/<token>`).
 * Works without logging in so trusted family members can check a live trip link anytime.
 */
export default function LiveTripTrackScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [share, setShare] = useState<LiveTripShare | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const tick = () => setNowMs(Date.now());
    const init = setTimeout(tick, 0);
    const interval = setInterval(tick, 30_000);
    return () => {
      clearTimeout(init);
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!token) {
      return;
    }
    const unsub = subscribeToLiveTrip(
      token,
      (next) => {
        setShare(next);
        setIsLoading(false);
      },
      (err) => {
        setErrorMsg(err.message || 'Unable to load live trip.');
        setIsLoading(false);
      }
    );
    return unsub;
  }, [token]);

  if (!token || (!isLoading && !share)) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenHeader title="Live Trip Tracking" />
        <View style={styles.center}>
          <View style={[styles.card, Shadow.card, { alignItems: 'center' }]}>
            <MaterialIcons name="location-off" size={32} color={Palette.onSurfaceVariant} />
            <Text style={styles.title}>Tracking link not found</Text>
            <Text style={styles.sub}>
              {errorMsg || 'This live trip link may have expired or been removed.'}
            </Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (isLoading || !share) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenHeader title="Live Trip Tracking" />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Palette.primary} />
          <Text style={styles.sub}>Connecting to live location...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const isExpired = share.status !== 'active' || (nowMs > 0 && nowMs > share.expiresAt);
  const isBike = share.vehicleType === 'bike';
  const mapsUrl = buildGoogleMapsPinUrl(share.latitude, share.longitude);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Live Trip Tracking"
        subtitle={`${share.originCity} → ${share.destinationCity}`}
        rightElement={
          <View
            style={[
              styles.statusPill,
              isExpired ? styles.statusClosed : styles.statusLive,
            ]}>
            <View
              style={[
                styles.dot,
                { backgroundColor: isExpired ? Palette.onSurfaceVariant : Palette.success },
              ]}
            />
            <Text
              style={[
                styles.statusText,
                { color: isExpired ? Palette.onSurfaceVariant : Palette.onSuccessContainer },
              ]}>
              {isExpired ? (share.status === 'cancelled' ? 'CANCELLED' : 'ENDED') : 'LIVE'}
            </Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Live OpenStreetMap View */}
        <View style={[styles.mapCard, Shadow.card]}>
          <RouteMapView
            origin={{
              ...share.origin,
              latitude: share.latitude,
              longitude: share.longitude,
              name: `${share.ownerName} (Latest GPS)`,
            }}
            destination={share.destination}
            routes={
              share.routePolyline
                ? [
                    {
                      id: 'live-route',
                      polyline: share.routePolyline,
                      color: isBike ? Palette.amberBike : Palette.primary,
                    },
                  ]
                : []
            }
            activeRouteId="live-route"
            interactive={true}
          />
        </View>

        {isExpired ? (
          <View style={styles.endedBanner}>
            <MaterialIcons name="check-circle" size={18} color={Palette.onSuccessContainer} />
            <Text style={styles.endedText}>
              {share.status === 'cancelled'
                ? 'This trip was cancelled. Live location sharing has stopped.'
                : 'This trip has ended. Live location sharing has stopped automatically.'}
            </Text>
          </View>
        ) : (
          <View style={styles.liveBanner}>
            <MaterialIcons name="my-location" size={16} color={Palette.onPrimaryContainer} />
            <Text style={styles.liveText}>
              Last updated {formatDistanceToNow(new Date(share.updatedAt), { addSuffix: true })} •
              Auto-updates while traveller&apos;s app is open
            </Text>
          </View>
        )}

        <View style={[styles.card, Shadow.card]}>
          <Text style={styles.routeTitle}>
            {share.originCity} → {share.destinationCity}
          </Text>

          <View style={styles.divider} />

          <View style={styles.rowBetween}>
            <Text style={styles.label}>Traveller</Text>
            <Text style={styles.value}>
              {share.ownerName} ({share.ownerRole === 'driver' ? 'Host' : 'Passenger'})
            </Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Host</Text>
            <Text style={styles.value}>{share.driverName}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Vehicle</Text>
            <Text style={styles.value}>
              {share.vehicleLabel} ({isBike ? 'Bike' : 'Car'})
            </Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Plate</Text>
            <Text style={styles.plateText}>{share.plateNumber}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.label}>Coordinates</Text>
            <Text style={styles.mono}>
              {share.latitude.toFixed(5)}, {share.longitude.toFixed(5)}
            </Text>
          </View>
        </View>

        <PrimaryButton
          label="Open in Google Maps"
          onPress={() => Linking.openURL(mapsUrl).catch(() => {})}
          leftIcon={<MaterialIcons name="map" size={18} color={Palette.onPrimary} />}
        />

        <Pressable
          onPress={() => Linking.openURL('tel:112').catch(() => {})}
          style={styles.emergencyBtn}>
          <MaterialIcons name="emergency" size={18} color={Palette.error} />
          <Text style={styles.emergencyText}>Emergency? Call 112</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.pageX, gap: Spacing.md },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.md, gap: Spacing.md },
  mapCard: {
    height: 260,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  statusLive: { backgroundColor: Palette.successContainer },
  statusClosed: { backgroundColor: Palette.surfaceMuted },
  dot: { width: 7, height: 7, borderRadius: 3.5 },
  statusText: { fontFamily: FontFamily.bold, fontSize: 10 },
  liveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.primaryContainer,
  },
  liveText: { flex: 1, fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onPrimaryContainer },
  endedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.successContainer,
  },
  endedText: { flex: 1, fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSuccessContainer },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  title: { fontFamily: FontFamily.bold, fontSize: 17, color: Palette.onSurface, textAlign: 'center' },
  sub: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant, textAlign: 'center' },
  routeTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface },
  divider: { height: 1, backgroundColor: Palette.outlineVariant, marginVertical: 2 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  label: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  value: { flex: 1, textAlign: 'right', fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurface },
  plateText: { fontFamily: FontFamily.monoSemiBold, fontSize: 13, color: Palette.primary },
  mono: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  emergencyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: Radius.full,
    backgroundColor: Palette.errorContainer,
  },
  emergencyText: { fontFamily: FontFamily.bold, fontSize: 13, color: Palette.error },
});
