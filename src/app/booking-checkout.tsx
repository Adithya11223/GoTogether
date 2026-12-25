import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandText } from '@/components/ui/BrandWordmark';
import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import { useSearch } from '@/providers/SearchProvider';
import { getRideById, reserveRideSeats } from '@/services/rides';
import { Ride } from '@/types/models';
import { matchRideToSearch } from '@/utils/ride-matching';
import { createBookingSchema, formatZodError } from '@/utils/validators';

export default function BookingCheckoutScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { rideId, seats, seatLabels: seatLabelsParam, useSegment } = useLocalSearchParams<{
    rideId?: string;
    seats?: string;
    seatLabels?: string;
    useSegment?: string;
  }>();
  const { user, profile } = useAuth();
  const { originPoint, destinationPoint } = useSearch();

  const [ride, setRide] = useState<Ride | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(rideId));
  const [pickupNote, setPickupNote] = useState('');
  const [safetyAccepted, setSafetyAccepted] = useState(true);
  const [isBooking, setIsBooking] = useState(false);

  const seatLabels = useMemo(() => {
    if (!seatLabelsParam) return [] as string[];
    try {
      const parsed = JSON.parse(seatLabelsParam) as unknown;
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }, [seatLabelsParam]);

  const seatsCount = Math.max(1, Number(seats) || seatLabels.length || 1);

  useEffect(() => {
    if (!rideId) {
      return;
    }
    let mounted = true;
    getRideById(rideId)
      .then((doc) => {
        if (mounted) setRide(doc);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [rideId]);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Booking & Checkout" />
        <GoTogetherLoader
          label="Preparing checkout..."
          sublabel="Verifying seat availability & fare"
        />
      </SafeAreaView>
    );
  }

  if (!ride) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Booking & Checkout" />
        <View style={styles.center}>
          <Text style={styles.subText}>Ride not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const isBike = ride.vehicleType === 'bike';
  const segmentMatch =
    useSegment === '1' && (originPoint || destinationPoint)
      ? matchRideToSearch(ride, originPoint ?? undefined, destinationPoint ?? undefined)
      : null;
  const isPartialSegment = Boolean(
    segmentMatch && segmentMatch.matched && segmentMatch.matchType !== 'exact'
  );
  const unitFare = isPartialSegment && segmentMatch ? segmentMatch.suggestedFare : ride.pricePerSeat;
  const pickupPos = isPartialSegment && segmentMatch ? segmentMatch.pickupPos : 0;
  const dropPos = isPartialSegment && segmentMatch ? segmentMatch.dropPos : 1;
  const pickupPoint = isPartialSegment ? originPoint ?? undefined : undefined;
  const dropPoint = isPartialSegment ? destinationPoint ?? undefined : undefined;
  const tripDistanceKm =
    isPartialSegment && segmentMatch?.matchedSegmentKm
      ? Math.round(segmentMatch.matchedSegmentKm)
      : ride.estimatedDistanceKm
        ? Math.round(ride.estimatedDistanceKm)
        : null;
  const tripRouteLabel = isPartialSegment
    ? `${originPoint?.city || ride.origin.city} → ${destinationPoint?.city || ride.destination.city}`
    : `${ride.origin.city} → ${ride.destination.city}`;
  const totalCash = unitFare * seatsCount;
  const driverName = ride.driverSnapshot.fullName;

  const handleConfirm = async () => {
    if (!user) {
      router.push('/login');
      return;
    }
    if (!safetyAccepted) {
      Alert.alert('Safety acknowledgment required', 'Please accept the ride safety guidelines first.');
      return;
    }

    const validation = createBookingSchema.safeParse({
      rideId: ride.id,
      vehicleType: ride.vehicleType,
      seatsBooked: seatsCount,
      seatLabels: seatLabels.length > 0 ? seatLabels : undefined,
      pickupPos,
      dropPos,
      pickupNote: pickupNote.trim() || undefined,
    });
    if (!validation.success) {
      Alert.alert('Check booking details', formatZodError(validation.error));
      return;
    }

    setIsBooking(true);
    try {
      const booking = await reserveRideSeats({
        rideId: ride.id,
        passengerId: user.uid,
        passengerPhone: profile?.phoneNumber,
        passengerSnapshot: {
          fullName: profile?.fullName || user.displayName || 'GoTogether Member',
          photoURL: profile?.photoURL,
          rating: profile?.rating ?? null,
          isVerified: Boolean(profile?.isVerified),
        },
        seatsBooked: seatsCount,
        seatLabels,
        pickupNote,
        pickupPos,
        dropPos,
        pickupPoint,
        dropPoint,
      });

      router.replace({
        pathname: '/booking-confirmed',
        params: { bookingId: booking.id },
      });
    } catch (error) {
      Alert.alert(
        'Could not complete booking',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setIsBooking(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader title="Booking & Checkout" />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* Trip Summary */}
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.rowBetween}>
              <View style={[styles.modeBadge, isBike ? styles.bikeBadge : styles.carBadge]}>
                <MaterialIcons
                  name={isBike ? 'two-wheeler' : 'directions-car'}
                  size={14}
                  color={isBike ? Palette.onAmberBike : Palette.onPrimaryContainer}
                />
                <Text style={[styles.modeText, isBike ? styles.bikeText : styles.carText]}>
                  {isBike
                    ? 'Bike Pool • 1 Pillion'
                    : `Car Pool • ${seatsCount} ${seatsCount === 1 ? 'Seat' : 'Seats'}`}
                </Text>
              </View>
              {tripDistanceKm ? (
                <Text style={styles.subText}>{tripDistanceKm} km</Text>
              ) : null}
            </View>
            <Text style={styles.routeTitle}>{tripRouteLabel}</Text>
            <Text style={styles.subText}>
              {format(new Date(ride.departureTime), 'EEE, dd MMM • hh:mm a')} • {driverName}
            </Text>
            {seatLabels.length > 0 ? (
              <Text style={styles.seatsTag}>Seats: {seatLabels.join(', ')}</Text>
            ) : null}
          </View>

          {/* Pickup Note */}
          <View style={[styles.card, Shadow.card]}>
            <Text style={styles.cardTitle}>Pickup Landmark / Note</Text>
            <Text style={styles.subText}>
              Base pickup: {pickupPoint?.name || pickupPoint?.address || ride.origin.name || ride.origin.address}
            </Text>
            <TextInput
              value={pickupNote}
              onChangeText={setPickupNote}
              placeholder="Optional: exact gate, metro exit, or landmark"
              placeholderTextColor={Palette.onSurfaceVariant}
              style={styles.input}
            />
          </View>

          {/* Safety Acknowledgment */}
          <Pressable
            onPress={() => setSafetyAccepted((prev) => !prev)}
            style={[styles.safetyCard, isBike ? styles.safetyAmber : styles.safetyEmerald]}>
            <View style={[styles.checkbox, safetyAccepted && styles.checkboxChecked]}>
              {safetyAccepted ? (
                <MaterialIcons name="check" size={14} color={Palette.onPrimary} />
              ) : null}
            </View>
            <BrandText
              style={[
                styles.safetyText,
                { color: isBike ? Palette.onAmberContainer : Palette.onPrimaryContainer },
              ]}>
              {isBike
                ? 'I acknowledge Bike Pool safety rules: certified helmet must be worn for the entire ride, and luggage is limited to one backpack.'
                : 'I agree to GoTogether safety rules: share my boarding OTP only when entering the vehicle and settle cash directly upon completion.'}
            </BrandText>
          </Pressable>

          {/* Direct Cash Settlement */}
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Settlement Method</Text>
              <View style={styles.payLaterPill}>
                <Text style={styles.payLaterText}>Pay on Completion</Text>
              </View>
            </View>
            <View style={styles.cashBox}>
              <View style={styles.cashIcon}>
                <MaterialIcons name="payments" size={20} color={Palette.onPrimaryContainer} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>Direct Cash Settlement</Text>
                <Text style={styles.subText}>
                  No online payment required now. Pay ₹{totalCash.toLocaleString('en-IN')} cash
                  directly to {driverName} after completing the ride.
                </Text>
              </View>
            </View>
          </View>

          {/* Fare Breakdown */}
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.rowBetween}>
              <Text style={styles.fareLabel}>
                Ride fare ({seatsCount} × ₹{unitFare.toLocaleString('en-IN')})
              </Text>
              <Text style={styles.fareValue}>₹{totalCash.toLocaleString('en-IN')}</Text>
            </View>
            {isPartialSegment ? (
              <View style={styles.rowBetween}>
                <Text style={styles.subText}>
                  Distance-adjusted ({tripDistanceKm} km of {Math.round(ride.estimatedDistanceKm ?? 0)} km)
                </Text>
                <Text style={styles.subText}>Full ₹{ride.pricePerSeat.toLocaleString('en-IN')}</Text>
              </View>
            ) : null}
            <View style={styles.rowBetween}>
              <Text style={styles.fareLabel}>Online platform fee</Text>
              <Text style={styles.fareZero}>₹0</Text>
            </View>
            <View style={[styles.rowBetween, styles.totalRow]}>
              <Text style={styles.cardTitle}>Cash due on completion</Text>
              <Text style={styles.totalPrice}>₹{totalCash.toLocaleString('en-IN')}</Text>
            </View>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton
            label={ride.instantBooking ? 'Confirm Booking' : 'Request Seat'}
            onPress={handleConfirm}
            loading={isBooking}
            leftIcon={<MaterialIcons name="check-circle" size={18} color={Palette.onPrimary} />}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    gap: Spacing.md,
  },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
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
  routeTitle: { fontFamily: FontFamily.semiBold, fontSize: 18, color: Palette.onSurface },
  subText: { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 17, color: Palette.onSurfaceVariant },
  seatsTag: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.primary },
  cardTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  input: {
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
  },
  safetyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
  },
  safetyAmber: { backgroundColor: Palette.amberContainer },
  safetyEmerald: { backgroundColor: Palette.primaryContainer },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: Palette.primary,
    backgroundColor: Palette.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxChecked: { backgroundColor: Palette.primary },
  safetyText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 18 },
  payLaterPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  payLaterText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  cashBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  cashIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fareLabel: { fontFamily: FontFamily.regular, fontSize: 14, color: Palette.onSurfaceVariant },
  fareValue: { fontFamily: FontFamily.regular, fontSize: 14, color: Palette.onSurface },
  fareZero: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.success },
  totalRow: { paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Palette.outlineVariant },
  totalPrice: { fontFamily: FontFamily.bold, fontSize: 20, color: Palette.primary },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
