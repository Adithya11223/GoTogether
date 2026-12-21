import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { BrandText } from '@/components/ui/BrandWordmark';
import { ErrorStateCard } from '@/components/ui/ErrorStateCard';
import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RouteMapView } from '@/components/ui/RouteMapView';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useSearch } from '@/providers/SearchProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { getRideById, getRideCoTravellers } from '@/services/rides';
import { getUserProfile, getVehicleById } from '@/services/users';
import { CoTraveller, Ride } from '@/types/models';
import { logError } from '@/utils/errors';
import { matchRideToSearch } from '@/utils/ride-matching';

function formatDuration(minutes?: number): string {
  if (!minutes || minutes <= 0) return 'Direct';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export default function RideDetailsScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { rideId, useSegment } = useLocalSearchParams<{ rideId?: string; useSegment?: string }>();
  const { user } = useAuth();
  const { originPoint, destinationPoint } = useSearch();

  const [ride, setRide] = useState<Ride | null>(null);
  const [coTravellers, setCoTravellers] = useState<CoTraveller[]>([]);
  const [vehiclePhotoUrl, setVehiclePhotoUrl] = useState<string | null>(null);
  const [vehicleImgFailed, setVehicleImgFailed] = useState(false);
  const [liveDriverRating, setLiveDriverRating] = useState<number | null>(null);
  const [liveDriverRatingCount, setLiveDriverRatingCount] = useState(0);
  const [liveDriverPhotoUrl, setLiveDriverPhotoUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(rideId));
  const [loadError, setLoadError] = useState<unknown>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [showFullRouteMap, setShowFullRouteMap] = useState(false);

  useEffect(() => {
    if (!rideId) {
      return;
    }
    let mounted = true;
    (async () => {
      try {
        const [rideDoc, roster] = await Promise.all([
          getRideById(rideId),
          getRideCoTravellers(rideId),
        ]);
        if (mounted) {
          setRide(rideDoc);
          setCoTravellers(roster.filter((b) => b.status === 'confirmed'));
          setVehiclePhotoUrl(rideDoc?.vehicleSnapshot.photoURL || null);
          setLiveDriverRating(rideDoc?.driverSnapshot.rating ?? null);
          setLiveDriverPhotoUrl(rideDoc?.driverSnapshot.photoURL || null);
          setLoadError(null);
        }
        // Always pull live driver rating + latest avatar so booking pages reflect real reviews
        if (mounted && rideDoc?.driverId) {
          getUserProfile(rideDoc.driverId)
            .then((dp) => {
              if (!mounted || !dp) return;
              setLiveDriverRating(dp.rating ?? null);
              setLiveDriverRatingCount(dp.ratingCount ?? 0);
              if (dp.photoURL) setLiveDriverPhotoUrl(dp.photoURL);
            })
            .catch(() => {});
        }
        // Fallback for older rides published before vehicleSnapshot.photoURL was added
        if (mounted && rideDoc && !rideDoc.vehicleSnapshot.photoURL && rideDoc.vehicleId) {
          getVehicleById(rideDoc.vehicleId)
            .then((v) => {
              if (mounted && v?.photoURL) setVehiclePhotoUrl(v.photoURL);
            })
            .catch(() => {});
        }
      } catch (err) {
        logError('RideDetails.load', err);
        if (mounted) setLoadError(err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [rideId, retryTick]);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Ride Details" />
        <GoTogetherLoader
          label="Loading ride details..."
          sublabel="Checking seats, host rating & route"
        />
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Ride Details" />
        <View style={{ padding: Spacing.pageX, flex: 1, justifyContent: 'center' }}>
          <ErrorStateCard
            error={loadError}
            onRetry={() => {
              setIsLoading(true);
              setLoadError(null);
              setRetryTick((t) => t + 1);
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!ride) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Ride Details" />
        <View style={styles.centerState}>
          <MaterialIcons name="error-outline" size={32} color={Palette.onSurfaceVariant} />
          <Text style={styles.stateTitle}>Ride not found</Text>
          <Text style={styles.stateSub}>This ride may have been cancelled or removed.</Text>
          <PrimaryButton label="Back to Search" onPress={() => router.back()} />
        </View>
      </SafeAreaView>
    );
  }

  const isBike = ride.vehicleType === 'bike';
  const isOwner = user?.uid === ride.driverId;
  const departureDate = new Date(ride.departureTime);
  const arrivalTime = ride.estimatedArrivalTime ? new Date(ride.estimatedArrivalTime) : null;
  const helmetProvided = Boolean(
    ride.preferences?.helmetProvided || ride.vehicleSnapshot.extraHelmetProvided
  );
  const firstName = ride.driverSnapshot.fullName.trim().split(/\s+/)[0] || 'driver';

  const segmentMatch =
    useSegment === '1' && (originPoint || destinationPoint)
      ? matchRideToSearch(ride, originPoint ?? undefined, destinationPoint ?? undefined)
      : null;
  const isPartialSegment = Boolean(
    segmentMatch && segmentMatch.matched && segmentMatch.matchType !== 'exact'
  );
  const unitFare = isPartialSegment && segmentMatch ? segmentMatch.suggestedFare : ride.pricePerSeat;
  const segmentPickupLabel = originPoint?.name || originPoint?.city || ride.origin.name || ride.origin.city;
  const segmentDropLabel =
    destinationPoint?.name || destinationPoint?.city || ride.destination.name || ride.destination.city;
  const displayDistanceKm =
    isPartialSegment && segmentMatch?.matchedSegmentKm
      ? Math.round(segmentMatch.matchedSegmentKm)
      : ride.estimatedDistanceKm
        ? Math.round(ride.estimatedDistanceKm)
        : null;

  const handleBookAction = () => {
    if (!user) {
      Alert.alert('Sign in required', 'Sign in to reserve your seat and unlock boarding OTP.', [
        { text: 'Sign In', onPress: () => router.push('/login') },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }
    if (isOwner) {
      Alert.alert('Your Ride', 'You published this ride. Manage it from My Trips.');
      return;
    }
    if (ride.availableSeats <= 0 || ride.status !== 'active') {
      Alert.alert('Full Ride', 'There are no seats left on this ride.');
      return;
    }

    if (isBike) {
      router.push({
        pathname: '/booking-checkout',
        params: {
          rideId: ride.id,
          seats: '1',
          seatLabels: JSON.stringify(['Pillion Seat']),
          useSegment: isPartialSegment ? '1' : '0',
        },
      });
    } else {
      router.push({
        pathname: '/seat-selection',
        params: {
          rideId: ride.id,
          useSegment: isPartialSegment ? '1' : '0',
        },
      });
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Ride Details"
        rightElement={
          <View style={[styles.modeBadge, isBike ? styles.bikeBadge : styles.carBadge]}>
            <MaterialIcons
              name={isBike ? 'two-wheeler' : 'directions-car'}
              size={14}
              color={isBike ? Palette.onAmberBike : Palette.onPrimaryContainer}
            />
            <Text style={[styles.modeText, isBike ? styles.bikeText : styles.carText]}>
              {isBike ? 'Bike Pool' : 'Car Pool'}
            </Text>
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Mini Live Route Preview — Tap to open full interactive map */}
        <Pressable
          onPress={() => setShowFullRouteMap(true)}
          accessibilityRole="button"
          accessibilityLabel="Open full route map"
          style={[styles.mapCard, Shadow.card]}>
          <RouteMapView
            origin={ride.origin}
            destination={ride.destination}
            routes={
              ride.routePolyline
                ? [
                    {
                      id: 'ride-route',
                      polyline: ride.routePolyline,
                      color: isBike ? Palette.amberBike : Palette.primary,
                      label: ride.routeSummary || '',
                    },
                  ]
                : []
            }
            activeRouteId="ride-route"
            interactive={false}
          />
          <View
            style={{
              position: 'absolute',
              bottom: 10,
              left: 10,
              right: 10,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: Palette.surfaceCard,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: Radius.full,
                borderWidth: 1,
                borderColor: Palette.outlineVariant,
                maxWidth: '64%',
              }}>
              <MaterialIcons
                name="alt-route"
                size={14}
                color={isBike ? Palette.amberBike : Palette.primary}
              />
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: FontFamily.semiBold,
                  fontSize: 11,
                  color: Palette.onSurface,
                }}>
                {ride.routeSummary ? `Via ${ride.routeSummary}` : 'Pooled Highway Route'}
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                backgroundColor: Palette.primary,
                paddingHorizontal: 11,
                paddingVertical: 6,
                borderRadius: Radius.full,
              }}>
              <MaterialIcons name="open-in-full" size={13} color={Palette.onPrimary} />
              <Text
                style={{
                  fontFamily: FontFamily.semiBold,
                  fontSize: 11,
                  color: Palette.onPrimary,
                }}>
                View Path
              </Text>
            </View>
          </View>
        </Pressable>

        {/* Route Timeline Card */}
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.rowBetween}>
            <Text style={styles.metaBold}>
              {format(departureDate, 'EEE, dd MMM')} • {formatDuration(ride.estimatedDurationMin)}
            </Text>
            {ride.estimatedDistanceKm ? (
              <View style={styles.kmPill}>
                <Text style={styles.kmText}>
                  {Math.round(ride.estimatedDistanceKm)} km
                  {ride.instantBooking ? ' • Instant' : ''}
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.timeline}>
            <View style={styles.timelineRow}>
              <Text style={styles.timeCol}>{format(departureDate, 'hh:mm a')}</Text>
              <View style={styles.nodeCol}>
                <View style={[styles.nodeDot, { backgroundColor: Palette.primary }]} />
                <View style={styles.nodeLine} />
              </View>
              <View style={styles.stopInfo}>
                <Text style={styles.stopTitle}>{ride.origin.name || ride.origin.city}</Text>
                <Text style={styles.stopSub} numberOfLines={1}>
                  {ride.origin.city} • Pickup Point
                </Text>
              </View>
            </View>

            <View style={styles.timelineRow}>
              <Text style={styles.timeCol}>
                {arrivalTime ? format(arrivalTime, 'hh:mm a') : 'Est.'}
              </Text>
              <View style={styles.nodeCol}>
                <View
                  style={[
                    styles.nodeDot,
                    { backgroundColor: isBike ? Palette.amberBike : Palette.mintHighlight },
                  ]}
                />
              </View>
              <View style={styles.stopInfo}>
                <Text style={styles.stopTitle}>
                  {ride.destination.name || ride.destination.city}
                </Text>
                <Text style={styles.stopSub} numberOfLines={1}>
                  {ride.destination.city} • Drop Point
                </Text>
              </View>
            </View>
          </View>

          <Pressable
            onPress={() => setShowFullRouteMap(true)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              backgroundColor: Palette.surfaceMuted,
              borderRadius: Radius.md,
              borderWidth: 1,
              borderColor: Palette.outlineVariant,
              paddingHorizontal: Spacing.md,
              paddingVertical: Spacing.sm + 2,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <MaterialIcons
                name="route"
                size={18}
                color={isBike ? Palette.amberBike : Palette.primary}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{
                    fontFamily: FontFamily.semiBold,
                    fontSize: 13,
                    color: Palette.onSurface,
                  }}
                  numberOfLines={1}>
                  {ride.routeSummary ? `Via ${ride.routeSummary}` : 'Pooled Route Path'}
                </Text>
                <Text
                  style={{
                    fontFamily: FontFamily.regular,
                    fontSize: 11,
                    color: Palette.onSurfaceVariant,
                  }}>
                  Tap to inspect exact road path on map
                </Text>
              </View>
            </View>
            <MaterialIcons name="map" size={18} color={Palette.primary} />
          </Pressable>

          {ride.notes ? (
            <View style={styles.noteBox}>
              <MaterialIcons name="notes" size={16} color={Palette.primary} />
              <Text style={styles.noteText}>{ride.notes}</Text>
            </View>
          ) : null}
        </View>

        {/* Driver / Rider Profile */}
        <Pressable
          onPress={() =>
            router.push({ pathname: '/pooler-profile', params: { uid: ride.driverId } })
          }
          style={[styles.card, Shadow.card]}>
          <View style={styles.driverRow}>
            <View style={styles.driverLeft}>
              <Avatar
                uid={ride.driverId}
                uri={liveDriverPhotoUrl ?? ride.driverSnapshot.photoURL}
                name={ride.driverSnapshot.fullName}
                size={48}
              />
              <View style={styles.flex}>
                <View style={styles.nameRow}>
                  <Text style={styles.driverName} numberOfLines={1}>
                    {ride.driverSnapshot.fullName}
                  </Text>
                  {ride.driverSnapshot.isVerified ? (
                    <MaterialIcons name="verified-user" size={16} color={Palette.primary} />
                  ) : null}
                </View>
                <BrandText style={styles.stopSub}>
                  {liveDriverRating !== null
                    ? liveDriverRatingCount > 0
                      ? `${liveDriverRating.toFixed(1)} ★ (${liveDriverRatingCount} ${
                          liveDriverRatingCount === 1 ? 'review' : 'reviews'
                        })`
                      : `${liveDriverRating.toFixed(1)} ★ rating`
                    : 'New GoTogether pooler'}
                </BrandText>
              </View>
            </View>
            <View style={styles.lockPill}>
              <MaterialIcons name="lock" size={13} color={Palette.onSurfaceVariant} />
              <Text style={styles.lockText}>Chat on Confirm</Text>
            </View>
          </View>

          {ride.driverSnapshot.isVerified ? (
            <View style={styles.badgesRow}>
              <View style={styles.trustChip}>
                <MaterialIcons name="verified-user" size={14} color={Palette.primary} />
                <Text style={styles.trustChipText}>ID Verified</Text>
              </View>
              <View style={styles.trustChip}>
                <MaterialIcons name="badge" size={14} color={Palette.primary} />
                <Text style={styles.trustChipText}>License Verified</Text>
              </View>
            </View>
          ) : null}
        </Pressable>

        {/* Confirmed Co-Travellers (Car Pool) */}
        {!isBike ? (
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Confirmed Co-Travellers</Text>
              <Text style={styles.countText}>
                {coTravellers.reduce((acc, b) => acc + b.seatsBooked, 0)} of {ride.totalSeats} booked
              </Text>
            </View>

            {coTravellers.length === 0 ? (
              <Text style={styles.stopSub}>Be the first passenger to reserve a seat on this trip.</Text>
            ) : (
              coTravellers.map((traveller, idx) => (
                <View
                  key={traveller.bookingId}
                  style={[styles.travellerRow, idx > 0 && styles.travellerBorder]}>
                  <View style={styles.travellerLeft}>
                    <Avatar
                      uid={traveller.passengerId}
                      uri={traveller.photoURL}
                      name={traveller.fullName}
                      size={36}
                    />
                    <View style={styles.flex}>
                      <Text style={styles.travellerName} numberOfLines={1}>
                        {traveller.fullName}
                      </Text>
                      <Text style={styles.stopSub}>
                        {traveller.seatsBooked} {traveller.seatsBooked === 1 ? 'seat' : 'seats'}
                      </Text>
                    </View>
                  </View>
                  {traveller.seatLabels?.length ? (
                    <View style={styles.seatChip}>
                      <Text style={styles.seatChipText}>{traveller.seatLabels.join(', ')}</Text>
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </View>
        ) : null}

        {/* Vehicle & Rules Card */}
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>{isBike ? 'Vehicle & Gear' : 'Vehicle & Comfort'}</Text>
            <View style={[styles.seatBadge, isBike ? styles.bikeSeatBadge : styles.carSeatBadge]}>
              <Text style={[styles.seatBadgeText, isBike ? styles.bikeSeatText : styles.carSeatText]}>
                {isBike
                  ? '1 Pillion Seat'
                  : `${ride.availableSeats} ${ride.availableSeats === 1 ? 'seat' : 'seats'} left`}
              </Text>
            </View>
          </View>

          <View style={styles.vehicleCoverWrap}>
            <Image
              source={
                vehiclePhotoUrl && !vehicleImgFailed
                  ? { uri: vehiclePhotoUrl }
                  : isBike
                    ? require('@/assets/images/vehicle-bike.jpg')
                    : require('@/assets/images/vehicle-car.jpg')
              }
              onError={() => setVehicleImgFailed(true)}
              style={styles.vehicleCoverImg}
              resizeMode="cover"
            />
          </View>

          <View style={styles.vehicleRow}>
            <View style={styles.flex}>
              <Text style={styles.vehicleTitle} numberOfLines={1}>
                {ride.vehicleSnapshot.make} {ride.vehicleSnapshot.model}
              </Text>
              <Text style={styles.stopSub}>
                {ride.vehicleSnapshot.color} • Plate shared after booking
              </Text>
            </View>
          </View>

          <View style={styles.featureGrid}>
            {isBike ? (
              <>
                <View
                  style={[
                    styles.featurePill,
                    helmetProvided && { backgroundColor: Palette.successContainer },
                  ]}>
                  <MaterialIcons
                    name="sports-motorsports"
                    size={16}
                    color={helmetProvided ? Palette.onSuccessContainer : Palette.onSurfaceVariant}
                  />
                  <Text
                    style={[
                      styles.featureText,
                      helmetProvided && { color: Palette.onSuccessContainer },
                    ]}>
                    {helmetProvided ? 'Helmet Provided' : 'Bring Helmet'}
                  </Text>
                </View>
                <View style={styles.featurePill}>
                  <MaterialIcons name="backpack" size={16} color={Palette.onSurfaceMuted} />
                  <Text style={styles.featureText}>Backpack Only</Text>
                </View>
              </>
            ) : (
              <>
                <View style={styles.featurePill}>
                  <MaterialIcons name="luggage" size={16} color={Palette.primary} />
                  <Text style={styles.featureText}>
                    {ride.preferences?.luggageAllowed ? 'Luggage OK' : 'Light Bag'}
                  </Text>
                </View>
                <View style={styles.featurePill}>
                  <MaterialIcons name="bolt" size={16} color={Palette.primary} />
                  <Text style={styles.featureText}>
                    {ride.instantBooking ? 'Instant Book' : 'Approval'}
                  </Text>
                </View>
                <View style={styles.featurePill}>
                  <MaterialIcons name="music-note" size={16} color={Palette.primary} />
                  <Text style={styles.featureText}>
                    {ride.preferences?.musicAllowed ? 'Music OK' : 'Quiet Ride'}
                  </Text>
                </View>
                <View style={styles.featurePill}>
                  <MaterialIcons name="smoke-free" size={16} color={Palette.primary} />
                  <Text style={styles.featureText}>No Smoking</Text>
                </View>
              </>
            )}
          </View>
        </View>

        {/* Direct Cash Settlement Banner */}
        <View style={[styles.cashCard, Shadow.card]}>
          <View style={styles.cashIcon}>
            <MaterialIcons name="payments" size={20} color={Palette.onPrimaryContainer} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>Direct Cash Settlement</Text>
            <Text style={styles.stopSub}>
              {isPartialSegment && displayDistanceKm
                ? `Pay ₹${unitFare.toLocaleString('en-IN')} cash for ${segmentPickupLabel} → ${segmentDropLabel} (~${displayDistanceKm} km • full ride ₹${ride.pricePerSeat.toLocaleString('en-IN')})`
                : `Pay ₹${unitFare.toLocaleString('en-IN')} cash directly to ${firstName} upon completion`}
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Sticky Bottom Bar */}
      <View style={styles.footer}>
        <View style={styles.priceCol}>
          <Text style={styles.stopSub}>
            {isPartialSegment ? `Segment fare (full ₹${ride.pricePerSeat.toLocaleString('en-IN')})` : 'Cash on completion'}
          </Text>
          <Text style={styles.priceBig}>₹{unitFare.toLocaleString('en-IN')}</Text>
        </View>
        <PrimaryButton
          label={
            isOwner
              ? 'Your Published Ride'
              : ride.acceptingBookings === false
                ? 'Bookings Paused'
                : isBike
                  ? 'Reserve Seat'
                  : 'Select Seats'
          }
          disabled={
            ride.availableSeats <= 0 ||
            ride.status !== 'active' ||
            ride.acceptingBookings === false ||
            isOwner
          }
          onPress={handleBookAction}
          leftIcon={<MaterialIcons name="event-seat" size={18} color={Palette.onPrimary} />}
          style={styles.ctaBtn}
        />
      </View>

      {/* Interactive Full-Screen Pooled Route Map Modal */}
      <Modal
        visible={showFullRouteMap}
        animationType="slide"
        onRequestClose={() => setShowFullRouteMap(false)}>
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
          <ScreenHeader
            title="Pooled Route Path"
            subtitle={
              ride.routeSummary
                ? `Via ${ride.routeSummary}`
                : `${ride.origin.city} → ${ride.destination.city}`
            }
            onBack={() => setShowFullRouteMap(false)}
          />
          <View style={{ flex: 1 }}>
            <RouteMapView
              origin={ride.origin}
              destination={ride.destination}
              routes={
                ride.routePolyline
                  ? [
                      {
                        id: 'full-ride-route',
                        polyline: ride.routePolyline,
                        color: isBike ? Palette.amberBike : Palette.primary,
                        label: ride.routeSummary || '',
                      },
                    ]
                  : []
              }
              activeRouteId="full-ride-route"
              interactive
            />
          </View>
          <View
            style={{
              paddingHorizontal: Spacing.pageX,
              paddingTop: Spacing.md,
              paddingBottom: Spacing.lg,
              gap: Spacing.sm,
              backgroundColor: Palette.surfaceCard,
              borderTopWidth: 1,
              borderTopColor: Palette.outlineVariant,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  style={{ fontFamily: FontFamily.bold, fontSize: 15, color: Palette.onSurface }}
                  numberOfLines={1}>
                  {ride.origin.name || ride.origin.city} → {ride.destination.name || ride.destination.city}
                </Text>
                <Text
                  style={{ fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant }}
                  numberOfLines={1}>
                  {ride.routeSummary ? `Via ${ride.routeSummary} • ` : ''}
                  {ride.estimatedDistanceKm ? `${Math.round(ride.estimatedDistanceKm)} km` : ''}
                  {ride.estimatedDurationMin ? ` • ${formatDuration(ride.estimatedDurationMin)}` : ''}
                </Text>
              </View>
            </View>
            <PrimaryButton
              label="Open Directions in Google Maps"
              onPress={() => {
                const dirUrl = `https://www.google.com/maps/dir/?api=1&origin=${ride.origin.latitude.toFixed(
                  6
                )},${ride.origin.longitude.toFixed(6)}&destination=${ride.destination.latitude.toFixed(
                  6
                )},${ride.destination.longitude.toFixed(6)}&travelmode=driving`;
                Linking.openURL(dirUrl).catch(() => {});
              }}
              leftIcon={<MaterialIcons name="directions" size={18} color={Palette.onPrimary} />}
            />
          </View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  stateTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface },
  stateSub: { fontFamily: FontFamily.regular, fontSize: 14, color: Palette.onSurfaceVariant, textAlign: 'center' },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  carBadge: { backgroundColor: Palette.primaryContainer },
  bikeBadge: { backgroundColor: Palette.amberBike },
  modeText: { fontFamily: FontFamily.semiBold, fontSize: 12 },
  carText: { color: Palette.onPrimaryContainer },
  bikeText: { color: Palette.onAmberBike },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.md,
  },
  mapCard: {
    height: 165,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  metaBold: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  kmPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  kmText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  timeline: { gap: Spacing.md },
  timelineRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  timeCol: { width: 68, fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurface },
  nodeCol: { alignItems: 'center', paddingTop: 4 },
  nodeDot: { width: 12, height: 12, borderRadius: 6 },
  nodeLine: { width: 2, height: 28, backgroundColor: Palette.outline, marginTop: 4 },
  stopInfo: { flex: 1, gap: 2 },
  stopTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  stopSub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.xs,
    backgroundColor: Palette.surfaceMuted,
    padding: Spacing.sm,
    borderRadius: Radius.md,
  },
  noteText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurface },
  driverRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  driverLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minWidth: 0 },
  avatar: { width: 52, height: 52, borderRadius: 26, borderWidth: 1, borderColor: Palette.outlineVariant },
  avatarFallback: { backgroundColor: Palette.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  avatarInitials: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onPrimaryContainer },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  driverName: { fontFamily: FontFamily.semiBold, fontSize: 17, color: Palette.onSurface, flexShrink: 1 },
  lockPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  lockText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSurfaceVariant },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  trustChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  trustChipText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  cardTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  countText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.primary },
  travellerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, paddingVertical: 6 },
  travellerBorder: { borderTopWidth: 1, borderTopColor: Palette.outlineVariant },
  travellerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  smallAvatar: { width: 38, height: 38, borderRadius: 19 },
  smallInitials: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onPrimaryContainer },
  travellerName: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  seatChip: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
  },
  seatChipText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSurfaceMuted },
  seatBadge: { paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: Radius.full },
  carSeatBadge: { backgroundColor: Palette.successContainer },
  bikeSeatBadge: { backgroundColor: Palette.amberContainer },
  seatBadgeText: { fontFamily: FontFamily.semiBold, fontSize: 11 },
  carSeatText: { color: Palette.onSuccessContainer },
  bikeSeatText: { color: Palette.onAmberContainer },
  vehicleCoverWrap: {
    width: '100%',
    height: 156,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    backgroundColor: Palette.surfaceMuted,
  },
  vehicleCoverImg: { width: '100%', height: '100%' },
  vehicleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  vehicleImg: { width: 78, height: 54, borderRadius: Radius.sm, borderWidth: 1, borderColor: Palette.outlineVariant },
  vehicleTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  featureGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Palette.outlineVariant },
  featurePill: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceMuted,
  },
  featureText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceMuted },
  cashCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  cashIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
  priceCol: { gap: 1 },
  priceBig: { fontFamily: FontFamily.bold, fontSize: 22, color: Palette.onSurface },
  ctaBtn: { flex: 1 },
});
