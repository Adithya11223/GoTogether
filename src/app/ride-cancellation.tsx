import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { cancelBooking, getBookingById, getRideById } from '@/services/rides';
import { Booking, Ride } from '@/types/models';

const CANCEL_REASONS = [
  'My travel plans changed',
  'Found another ride or transport',
  'Pickup point is too far',
  'Schedule conflict / timing issue',
];

export default function RideCancellationScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [ride, setRide] = useState<Ride | null>(null);
  const [reason, setReason] = useState(CANCEL_REASONS[0]);
  const [isLoading, setIsLoading] = useState(Boolean(bookingId));
  const [isCancelling, setIsCancelling] = useState(false);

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
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [bookingId]);

  const handleConfirmCancel = async () => {
    if (!booking) return;
    setIsCancelling(true);
    try {
      await cancelBooking(booking.id, reason, 'passenger');
      Alert.alert(
        'Ride Cancelled',
        'Your seat has been released with ₹0.00 charged.',
        [{ text: 'Back to My Trips', onPress: () => router.replace('/(tabs)/trips') }]
      );
    } catch (err) {
      Alert.alert('Could not cancel', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setIsCancelling(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Cancel Ride" />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Palette.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!booking || !ride) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Cancel Ride" />
        <View style={styles.center}>
          <Text style={styles.sub}>Booking not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const isBike = ride.vehicleType === 'bike';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Cancel Ride"
        rightElement={
          <View style={styles.refPill}>
            <Text style={styles.refText}>#GT-{booking.id.slice(0, 5).toUpperCase()}</Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Summary Card */}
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
                  : `Car Pool • ${booking.seatsBooked} ${booking.seatsBooked === 1 ? 'Seat' : 'Seats'}`}
              </Text>
            </View>
            {ride.estimatedDistanceKm ? (
              <Text style={styles.sub}>{Math.round(ride.estimatedDistanceKm)} km</Text>
            ) : null}
          </View>
          <Text style={styles.routeTitle}>
            {ride.origin.city} → {ride.destination.city}
          </Text>
          <Text style={styles.sub}>
            {format(new Date(ride.departureTime), 'EEE, dd MMM • hh:mm a')} • Rider:{' '}
            {ride.driverSnapshot.fullName}
          </Text>
        </View>

        {/* Reasons */}
        <View style={[styles.card, Shadow.card]}>
          <Text style={styles.cardTitle}>Why are you cancelling?</Text>
          {CANCEL_REASONS.map((opt) => {
            const selected = reason === opt;
            return (
              <Pressable
                key={opt}
                onPress={() => setReason(opt)}
                style={[styles.reasonRow, selected && styles.reasonRowActive]}>
                <Text style={[styles.reasonText, selected && styles.reasonTextActive]}>{opt}</Text>
                <View style={[styles.radio, selected && styles.radioActive]}>
                  {selected ? <View style={styles.radioDot} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* Zero Financial Loss Card */}
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>Zero Financial Loss</Text>
            <View style={styles.noChargePill}>
              <Text style={styles.noChargeText}>No Charge</Text>
            </View>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.sub}>Online Payment Made</Text>
            <Text style={styles.val}>₹0.00</Text>
          </View>
          <View style={styles.rowBetween}>
            <Text style={styles.sub}>Cancellation Fee</Text>
            <Text style={styles.val}>₹0.00</Text>
          </View>
          <View style={[styles.rowBetween, styles.totalRow]}>
            <Text style={styles.cardTitle}>Balance Due</Text>
            <Text style={styles.totalVal}>₹0.00</Text>
          </View>
          <View style={styles.infoNote}>
            <MaterialIcons name="info-outline" size={16} color={Palette.primary} />
            <Text style={styles.infoNoteText}>
              Cash settlement means nothing was charged — cancel anytime with zero loss.
            </Text>
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <SecondaryButton
          label="Keep Ride"
          onPress={() => router.back()}
          style={styles.flex}
        />
        <Pressable
          disabled={isCancelling}
          onPress={handleConfirmCancel}
          style={[styles.cancelBtn, styles.flex, isCancelling && { opacity: 0.6 }]}>
          <MaterialIcons name="cancel" size={18} color={Palette.onError} />
          <Text style={styles.cancelBtnText}>
            {isCancelling ? 'Cancelling...' : 'Cancel Ride'}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  refPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
  },
  refText: { fontFamily: FontFamily.monoSemiBold, fontSize: 11, color: Palette.onSurfaceMuted },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.md, gap: Spacing.md },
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
  routeTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface },
  cardTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  sub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  val: { fontFamily: FontFamily.monoSemiBold, fontSize: 13, color: Palette.onSurface },
  reasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  reasonRowActive: {
    backgroundColor: Palette.primaryContainer,
    borderColor: Palette.primary,
  },
  reasonText: { fontFamily: FontFamily.regular, fontSize: 14, color: Palette.onSurface, flex: 1 },
  reasonTextActive: { fontFamily: FontFamily.semiBold, color: Palette.onPrimaryContainer },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: Palette.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { borderColor: Palette.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Palette.primary },
  noChargePill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
  },
  noChargeText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSuccessContainer },
  totalRow: { paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Palette.outlineVariant },
  totalVal: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.primary },
  infoNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
  infoNoteText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 11, color: Palette.onSurfaceVariant },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
  cancelBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 50,
    borderRadius: Radius.full,
    backgroundColor: Palette.error,
  },
  cancelBtnText: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onError },
});
