import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState, useMemo } from 'react';
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorStateCard } from '@/components/ui/ErrorStateCard';
import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { LiveTripShareCard } from '@/components/ui/LiveTripShareCard';
import { RouteMapView } from '@/components/ui/RouteMapView';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import { getOrCreateConversation } from '@/services/chat';
import { getBookingById, getRideById } from '@/services/rides';
import { getVehicleById } from '@/services/users';
import { Booking, Ride } from '@/types/models';
import { logError } from '@/utils/errors';

export default function BookedRideDetailsScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { user, profile } = useAuth();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [ride, setRide] = useState<Ride | null>(null);
  const [vehiclePhotoUrl, setVehiclePhotoUrl] = useState<string | null>(null);
  const [vehicleImgFailed, setVehicleImgFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(Boolean(bookingId));
  const [loadError, setLoadError] = useState<unknown>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!bookingId) return;
    let mounted = true;
    (async () => {
      try {
        const b = await getBookingById(bookingId);
        const r = b ? await getRideById(b.rideId) : null;
        if (mounted) {
          setBooking(b);
          setRide(r);
          setVehiclePhotoUrl(r?.vehicleSnapshot.photoURL || null);
          setLoadError(null);
        }
        if (mounted && r && !r.vehicleSnapshot.photoURL && r.vehicleId) {
          getVehicleById(r.vehicleId)
            .then((v) => {
              if (mounted && v?.photoURL) setVehiclePhotoUrl(v.photoURL);
            })
            .catch(() => {});
        }
      } catch (err) {
        logError('BookedRideDetails.load', err);
        if (mounted) setLoadError(err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [bookingId, retryTick]);

  const handleCancel = () => {
    if (!booking) return;
    router.push({ pathname: '/ride-cancellation', params: { bookingId: booking.id } });
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Booked Ride" />
        <GoTogetherLoader
          label="Loading your booking..."
          sublabel="Fetching boarding OTP & live trip pass"
        />
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Booked Ride" />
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

  if (!booking || !ride) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Booked Ride" />
        <View style={styles.center}>
          <Text style={styles.subText}>Booking not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const isBike = ride.vehicleType === 'bike';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Booked Ride"
        subtitle={`#GT-${booking.id.slice(0, 6).toUpperCase()}`}
        rightElement={
          <View style={[styles.modeBadge, isBike ? styles.bikeBadge : styles.carBadge]}>
            <Text style={[styles.modeText, isBike ? styles.bikeText : styles.carText]}>
              {booking.boardingVerifiedAt ? 'Onboard' : booking.status.toUpperCase()}
            </Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={[styles.mapCard, Shadow.card]}>
          <RouteMapView
            origin={ride.origin}
            destination={ride.destination}
            routes={
              ride.routePolyline
                ? [
                    {
                      id: 'r',
                      polyline: ride.routePolyline,
                      color: isBike ? Palette.amberBike : Palette.primary,
                    },
                  ]
                : []
            }
            activeRouteId="r"
            interactive={false}
          />
        </View>

        {booking.boardingOtp ? (
          <View style={styles.otpCard}>
            <View style={styles.flex}>
              <Text style={styles.otpLabel}>
                {booking.boardingVerifiedAt ? 'Boarding Verified' : 'Boarding OTP'}
              </Text>
              <Text style={styles.otpSub}>
                {booking.boardingVerifiedAt
                  ? 'You are checked in for this ride.'
                  : 'Share this 4-digit PIN with your pooler at pickup.'}
              </Text>
            </View>
            <View style={styles.otpBox}>
              <Text style={styles.otpDigits}>{booking.boardingOtp}</Text>
            </View>
          </View>
        ) : null}

        <View style={[styles.card, Shadow.card]}>
          {vehiclePhotoUrl && !vehicleImgFailed ? (
            <Image
              source={{ uri: vehiclePhotoUrl }}
              onError={() => setVehicleImgFailed(true)}
              style={styles.vehicleCover}
              resizeMode="cover"
            />
          ) : null}
          <Text style={styles.routeTitle}>
            {ride.origin.city} → {ride.destination.city}
          </Text>
          <Text style={styles.subText}>
            {format(new Date(ride.departureTime), 'EEE, dd MMM yyyy • hh:mm a')}
          </Text>

          <View style={styles.divider} />

          <View style={styles.rowBetween}>
            <Text style={styles.subText}>Pooler</Text>
            <Text style={styles.valBold}>{ride.driverSnapshot.fullName}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.subText}>Vehicle</Text>
            <Text style={styles.valBold}>
              {ride.vehicleSnapshot.make} {ride.vehicleSnapshot.model}
            </Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.subText}>Number Plate</Text>
            <Text style={styles.plateText}>{ride.vehicleSnapshot.plateNumber}</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.subText}>Pickup</Text>
            <Text style={styles.valBold} numberOfLines={1}>
              {booking.pickupNote || ride.origin.name}
            </Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.subText}>
              {booking.cashCollected ? 'Cash Paid' : 'Cash Due'}
            </Text>
            <Text style={styles.priceText}>
              ₹{booking.totalPrice.toLocaleString('en-IN')}
              {booking.cashCollected ? ' • Settled' : ''}
            </Text>
          </View>
          {booking.cancellationReason ? (
            <View style={styles.rowBetween}>
              <Text style={styles.subText}>Reason</Text>
              <Text style={styles.valBold} numberOfLines={2}>
                {booking.cancellationReason}
              </Text>
            </View>
          ) : null}
        </View>

        {user && (booking.status === 'confirmed' || booking.status === 'pending') ? (
          <LiveTripShareCard
            ride={ride}
            ownerId={user.uid}
            ownerName={profile?.fullName || user.displayName || 'GoTogether Member'}
            ownerRole="passenger"
            bookingId={booking.id}
          />
        ) : null}

        <SecondaryButton
          label="Message Pooler"
          muted
          onPress={async () => {
            if (!user) return;
            try {
              const conv = await getOrCreateConversation({
                currentUser: {
                  uid: user.uid,
                  fullName: profile?.fullName || user.displayName || 'GoTogether Member',
                  photoURL: profile?.photoURL,
                  isVerified: Boolean(profile?.isVerified),
                },
                currentUserPhone: profile?.phoneNumber,
                otherUser: {
                  uid: ride.driverId,
                  fullName: ride.driverSnapshot.fullName,
                  photoURL: ride.driverSnapshot.photoURL,
                  isVerified: ride.driverSnapshot.isVerified,
                },
                rideId: ride.id,
                rideSummary: {
                  originCity: ride.origin.city,
                  destinationCity: ride.destination.city,
                  vehicleType: ride.vehicleType,
                  departureTime: ride.departureTime,
                },
              });
              router.push({
                pathname: '/direct-messaging',
                params: { conversationId: conv.id },
              });
            } catch (err) {
              Alert.alert('Chat unavailable', err instanceof Error ? err.message : 'Try again.');
            }
          }}
          leftIcon={<MaterialIcons name="chat-bubble-outline" size={18} color={Palette.onSurface} />}
        />

        {booking.status === 'confirmed' || booking.status === 'pending' ? (
          <SecondaryButton
            label="Cancel Booking"
            onPress={handleCancel}
            leftIcon={<MaterialIcons name="close" size={18} color={Palette.error} />}
          />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  modeBadge: { paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: Radius.full },
  carBadge: { backgroundColor: Palette.primaryContainer },
  bikeBadge: { backgroundColor: Palette.amberContainer },
  modeText: { fontFamily: FontFamily.semiBold, fontSize: 11 },
  carText: { color: Palette.onPrimaryContainer },
  bikeText: { color: Palette.onAmberContainer },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.md, gap: Spacing.md },
  mapCard: {
    height: 180,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  otpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    backgroundColor: Palette.primaryContainer,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Palette.outline,
  },
  otpLabel: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onPrimaryContainer },
  otpSub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onPrimaryContainer },
  otpBox: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceCard,
  },
  otpDigits: { fontFamily: FontFamily.monoSemiBold, fontSize: 22, letterSpacing: 4, color: Palette.primary },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  routeTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface },
  vehicleCover: {
    width: '100%',
    height: 150,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    backgroundColor: Palette.surfaceMuted,
  },
  subText: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  divider: { height: 1, backgroundColor: Palette.outlineVariant, marginVertical: 4 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  valBold: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurface, flexShrink: 1, textAlign: 'right' },
  plateText: { fontFamily: FontFamily.monoSemiBold, fontSize: 13, color: Palette.onSurface },
  priceText: { fontFamily: FontFamily.bold, fontSize: 16, color: Palette.primary },
});
