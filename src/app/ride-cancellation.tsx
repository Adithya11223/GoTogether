import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState, useMemo } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { IosScrollView } from '@/components/ui/IosScrollView';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { cancelBooking, getBookingById, getRideById } from '@/services/rides';
import { Booking, Ride } from '@/types/models';
import { hapticLight, hapticWarning } from '@/utils/haptics';
import { useAppSound } from '@/utils/sounds';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const CANCEL_REASONS = [
  'My travel plans changed',
  'Found another ride or transport',
  'Pickup point is too far',
  'Schedule conflict / timing issue',
];

export default function RideCancellationScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [ride, setRide] = useState<Ride | null>(null);
  const [reason, setReason] = useState(CANCEL_REASONS[0]);
  const [isLoading, setIsLoading] = useState(Boolean(bookingId));
  const [isCancelling, setIsCancelling] = useState(false);
  const [isCancelledDone, setIsCancelledDone] = useState(false);
  const playCancel = useAppSound('cancel');

  const iconShakeX = useSharedValue(0);
  const iconScale = useSharedValue(0.88);
  const doneOpacity = useSharedValue(0);

  useEffect(() => {
    if (!isCancelledDone) return;
    hapticWarning();
    playCancel();
    doneOpacity.set(
      withTiming(1, { duration: 220, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
    );
    iconScale.set(
      withSpring(1, { duration: 360, dampingRatio: 0.7, reduceMotion: ReduceMotion.System })
    );
    iconShakeX.set(
      withSequence(
        withTiming(-8, { duration: 60 }),
        withTiming(8, { duration: 70 }),
        withTiming(-5, { duration: 65 }),
        withTiming(5, { duration: 65 }),
        withTiming(0, { duration: 60 })
      )
    );
  }, [isCancelledDone, playCancel, iconShakeX, iconScale, doneOpacity]);

  const cancelIconAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: iconShakeX.get() }, { scale: iconScale.get() }],
  }));
  const doneCardAnim = useAnimatedStyle(() => ({
    opacity: doneOpacity.get(),
  }));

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
      setIsCancelledDone(true);
    } catch (err) {
      Alert.alert('Could not cancel', err instanceof Error ? err.message : 'Please try again.');
    } finally {
      setIsCancelling(false);
    }
  };

  if (isCancelledDone && ride && booking) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.doneRoot}>
          <Animated.View style={[styles.doneCard, doneCardAnim]}>
            <Animated.View style={[styles.cancelHeroIcon, cancelIconAnim]}>
              <MaterialIcons name="close" size={34} color={Palette.error} />
            </Animated.View>
            <Text style={styles.doneTitle}>Ride Cancelled</Text>
            <Text style={styles.doneSub}>
              {ride.origin.city} → {ride.destination.city}
            </Text>
            <View style={styles.doneSummaryBox}>
              <Text style={styles.doneSummaryText}>Seat released • ₹0.00 charged</Text>
              <Text style={styles.sub}>Reason: {reason}</Text>
            </View>
            <PrimaryButton
              label="Back to My Trips"
              onPress={() => router.replace('/(tabs)/trips')}
              style={{ alignSelf: 'stretch' }}
            />
          </Animated.View>
        </View>
      </SafeAreaView>
    );
  }

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Cancel Ride" />
        <GoTogetherLoader
          label="Loading booking..."
          sublabel="Checking zero-loss cancellation details"
        />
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

      <IosScrollView contentContainerStyle={styles.scrollContent}>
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
                onPress={() => {
                  hapticLight();
                  setReason(opt);
                }}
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
      </IosScrollView>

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

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  doneRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.pageX,
  },
  doneCard: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  cancelHeroIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Palette.errorContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    color: Palette.onSurface,
  },
  doneSub: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: Palette.onSurfaceVariant,
  },
  doneSummaryBox: {
    width: '100%',
    alignItems: 'center',
    gap: 4,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
  },
  doneSummaryText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.onSurface,
  },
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
