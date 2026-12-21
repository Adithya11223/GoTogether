import { MaterialIcons } from '@expo/vector-icons';
import { addDays, format } from 'date-fns';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import { usePublish } from '@/providers/PublishProvider';
import { publishRide } from '@/services/rides';
import { getFriendlyFirebaseError } from '@/utils/error-messages';
import { hapticSuccess } from '@/utils/haptics';
import { safeBack } from '@/utils/navigation';
import { useAppSound } from '@/utils/sounds';
import { formatZodError, publishRideSchema } from '@/utils/validators';

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export default function PublishStep2Screen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const playPublished = useAppSound('poolPublished');
  const { user, profile } = useAuth();
  const {
    selectedVehicle,
    originPoint,
    destinationPoint,
    routeOptions,
    selectedRouteId,
    resetPublishDraft,
  } = usePublish();

  const activeRoute =
    routeOptions.find((r) => r.id === selectedRouteId) ?? routeOptions[0] ?? null;
  const isBike = selectedVehicle?.type === 'bike';
  const maxCarSeats = selectedVehicle?.maxSeats ?? 3;

  const recommendedPrice = useMemo(() => {
    const km = activeRoute?.distanceKm ?? 50;
    const ratePerKm = isBike ? 1.6 : 2.2;
    return Math.max(20, Math.round((km * ratePerKm) / 10) * 10);
  }, [activeRoute?.distanceKm, isBike]);

  const [dayOffset, setDayOffset] = useState(0);
  const [departureHour, setDepartureHour] = useState(8);
  const [departureMin, setDepartureMin] = useState(0);
  const [seats, setSeats] = useState(isBike ? 1 : Math.min(2, maxCarSeats));
  const [priceInput, setPriceInput] = useState(String(recommendedPrice));
  const [helmetProvided, setHelmetProvided] = useState(
    Boolean(selectedVehicle?.extraHelmetProvided ?? true)
  );
  const [instantBook, setInstantBook] = useState(true);
  const [luggageAllowed, setLuggageAllowed] = useState(true);
  const [musicAllowed, setMusicAllowed] = useState(true);
  const [notes, setNotes] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);

  const selectedDate = addDays(new Date(), dayOffset);
  const departureTime = new Date(
    selectedDate.getFullYear(),
    selectedDate.getMonth(),
    selectedDate.getDate(),
    departureHour,
    departureMin,
    0,
    0
  ).getTime();

  const handlePublish = async () => {
    if (!user || !selectedVehicle || !originPoint || !destinationPoint || !activeRoute) {
      Alert.alert('Missing ride details', 'Please go back and select a vehicle and route.');
      return;
    }

    if (!profile?.isGovernmentIdVerified || !profile?.isDriverLicenseVerified) {
      Alert.alert(
        'Verification Required',
        'You must verify both your Government ID (Aadhaar) and Driving License before publishing a ride. Passengers booking seats do not need verification.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Verify Now', onPress: () => router.push('/verification-status') },
        ]
      );
      return;
    }

    const price = Number(priceInput.replace(/[^0-9]/g, ''));
    const validation = publishRideSchema.safeParse({
      vehicleId: selectedVehicle.id,
      vehicleType: selectedVehicle.type,
      origin: originPoint,
      destination: destinationPoint,
      departureTime,
      estimatedDistanceKm: activeRoute.distanceKm,
      estimatedDurationMin: activeRoute.durationMin,
      maxDetourSec: 900,
      pricePerSeat: price,
      totalSeats: isBike ? 1 : seats,
      instantBooking: instantBook,
      notes: notes.trim() || undefined,
    });
    if (!validation.success) {
      Alert.alert('Check ride details', formatZodError(validation.error));
      return;
    }

    setIsPublishing(true);
    try {
      const arrivalTime = departureTime + activeRoute.durationMin * 60 * 1000;
      await publishRide({
        driverId: user.uid,
        driverSnapshot: {
          fullName: profile?.fullName || user.displayName || 'GoTogether Member',
          photoURL: profile?.photoURL,
          rating: profile?.rating ?? null,
          isVerified: Boolean(profile?.isVerified),
        },
        vehicleId: selectedVehicle.id,
        vehicleType: selectedVehicle.type,
        vehicleSnapshot: {
          make: selectedVehicle.make,
          model: selectedVehicle.model,
          color: selectedVehicle.color,
          plateNumber: selectedVehicle.plateNumber,
          photoURL: selectedVehicle.photoURL,
          extraHelmetProvided: isBike ? helmetProvided : undefined,
        },
        origin: originPoint,
        destination: destinationPoint,
        routePolyline: activeRoute.polyline,
        routeSummary: activeRoute.label,
        departureTime,
        estimatedArrivalTime: arrivalTime,
        estimatedDistanceKm: activeRoute.distanceKm,
        estimatedDurationMin: activeRoute.durationMin,
        totalDurationSec: Math.round(activeRoute.durationMin * 60),
        pricePerSeat: price,
        currency: 'INR',
        totalSeats: isBike ? 1 : seats,
        availableSeats: isBike ? 1 : seats,
        totalSeatingCapacity: isBike ? 2 : (selectedVehicle.totalSeatingCapacity ?? seats + 1),
        seatStyle: isBike ? undefined : (selectedVehicle.seatStyle ?? 'captain'),
        drivingSide: isBike ? undefined : (selectedVehicle.drivingSide ?? 'rhd'),
        instantBooking: instantBook,
        notes: notes.trim() || undefined,
        preferences: {
          helmetProvided: isBike ? helmetProvided : undefined,
          luggageAllowed,
          musicAllowed,
          smokingAllowed: false,
        },
      });

      resetPublishDraft();
      hapticSuccess();
      playPublished();
      Alert.alert('Ride Published!', 'Your ride is now live and searchable by passengers.', [
        { text: 'View Explore', onPress: () => router.replace('/(tabs)') },
      ]);
    } catch (error) {
      Alert.alert(
        'Could not publish ride',
        getFriendlyFirebaseError(error, 'Unable to publish your ride right now. Please try again.')
      );
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Header & Stepper */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <Pressable
            onPress={() => safeBack('/publish-step-1')}
            accessibilityLabel="Back to route selection"
            style={styles.backBtn}>
            <MaterialIcons name="arrow-back" size={20} color={Palette.onSurface} />
          </Pressable>
          <Text style={styles.stepText}>Step 2 of 2</Text>
        </View>
        <View style={styles.progressRow}>
          <View style={styles.progressBarActive} />
          <View style={styles.progressBarActive} />
        </View>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Schedule, rules &amp; price</Text>
          <View style={[styles.modeBadge, isBike ? styles.bikeBadge : styles.carBadge]}>
            <Text style={[styles.modeText, isBike ? styles.bikeText : styles.carText]}>
              {isBike ? 'Bike Pool' : 'Car Pool'}
            </Text>
          </View>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* Selected Route Summary */}
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.rowBetween}>
              <View style={styles.iconTitle}>
                <MaterialIcons name="route" size={18} color={Palette.primary} />
                <Text style={styles.smallLabel}>Selected route</Text>
              </View>
              <Pressable onPress={() => safeBack('/publish-step-1')}>
                <Text style={styles.changeLink}>Change</Text>
              </Pressable>
            </View>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <Text style={styles.routeName}>
                  {originPoint?.city || 'Origin'} → {destinationPoint?.city || 'Destination'}
                </Text>
                <Text style={styles.subText} numberOfLines={1}>
                  {activeRoute?.label || 'Direct road route'}
                </Text>
              </View>
              {activeRoute ? (
                <View style={styles.kmCol}>
                  <View style={styles.kmPill}>
                    <Text style={styles.kmText}>{activeRoute.distanceKm} km</Text>
                  </View>
                  <Text style={styles.subText}>{formatDuration(activeRoute.durationMin)}</Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* Date, Time & Seats */}
          <View style={[styles.card, Shadow.card]}>
            <Text style={styles.cardTitle}>Departure schedule</Text>

            <View style={styles.rowBetween}>
              <Pressable
                onPress={() => setDayOffset((d) => Math.max(0, d - 1))}
                style={styles.stepBtn}>
                <MaterialIcons name="chevron-left" size={20} color={Palette.onSurface} />
              </Pressable>
              <View style={styles.center}>
                <Text style={styles.smallLabel}>Departure date</Text>
                <Text style={styles.scheduleVal}>{format(selectedDate, 'EEE, dd MMM yyyy')}</Text>
              </View>
              <Pressable onPress={() => setDayOffset((d) => d + 1)} style={styles.stepBtn}>
                <MaterialIcons name="chevron-right" size={20} color={Palette.onSurface} />
              </Pressable>
            </View>

            <View style={styles.divider} />

            <View style={styles.rowBetween}>
              <Pressable
                onPress={() => {
                  const total = (departureHour * 60 + departureMin - 30 + 1440) % 1440;
                  setDepartureHour(Math.floor(total / 60));
                  setDepartureMin(total % 60);
                }}
                style={styles.stepBtn}>
                <MaterialIcons name="remove" size={20} color={Palette.onSurface} />
              </Pressable>
              <View style={styles.center}>
                <Text style={styles.smallLabel}>Departure time</Text>
                <Text style={styles.scheduleVal}>
                  {format(new Date(departureTime), 'hh:mm a')}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  const total = (departureHour * 60 + departureMin + 30) % 1440;
                  setDepartureHour(Math.floor(total / 60));
                  setDepartureMin(total % 60);
                }}
                style={styles.stepBtn}>
                <MaterialIcons name="add" size={20} color={Palette.onSurface} />
              </Pressable>
            </View>

            <View style={styles.divider} />

            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>Available seats</Text>
                <Text style={styles.subText}>
                  {isBike ? 'Locked at 1 pillion for Bike Pool' : `Up to ${maxCarSeats} seats`}
                </Text>
              </View>
              {isBike ? (
                <View style={styles.lockedBadge}>
                  <MaterialIcons name="lock" size={14} color={Palette.onAmberContainer} />
                  <Text style={styles.lockedText}>1 Pillion</Text>
                </View>
              ) : (
                <View style={styles.stepper}>
                  <Pressable
                    onPress={() => setSeats((s) => Math.max(1, s - 1))}
                    style={styles.stepBtn}>
                    <MaterialIcons name="remove" size={18} color={Palette.onSurface} />
                  </Pressable>
                  <Text style={styles.seatVal}>{seats}</Text>
                  <Pressable
                    onPress={() => setSeats((s) => Math.min(maxCarSeats, s + 1))}
                    style={styles.stepBtnPlus}>
                    <MaterialIcons name="add" size={18} color={Palette.onPrimaryContainer} />
                  </Pressable>
                </View>
              )}
            </View>
          </View>

          {/* Ride Rules */}
          <View style={[styles.card, Shadow.card]}>
            <Text style={styles.cardTitle}>Ride rules &amp; preferences</Text>

            {isBike ? (
              <View style={styles.ruleRow}>
                <MaterialIcons name="sports-motorsports" size={20} color={Palette.amberBike} />
                <Text style={styles.ruleLabel}>Helmet Provided</Text>
                <Switch
                  value={helmetProvided}
                  onValueChange={setHelmetProvided}
                  trackColor={{ false: Palette.surfaceMuted, true: Palette.amberBike }}
                  thumbColor={Palette.surfaceCard}
                />
              </View>
            ) : null}

            <View style={styles.ruleRow}>
              <MaterialIcons name="bolt" size={20} color={Palette.primary} />
              <Text style={styles.ruleLabel}>Instant Book</Text>
              <Switch
                value={instantBook}
                onValueChange={setInstantBook}
                trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
                thumbColor={Palette.surfaceCard}
              />
            </View>

            <View style={styles.ruleRow}>
              <MaterialIcons name="luggage" size={20} color={Palette.onSurfaceVariant} />
              <Text style={styles.ruleLabel}>
                {isBike ? 'Backpack Allowed' : 'Luggage Allowed'}
              </Text>
              <Switch
                value={luggageAllowed}
                onValueChange={setLuggageAllowed}
                trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
                thumbColor={Palette.surfaceCard}
              />
            </View>

            <View style={styles.ruleRow}>
              <MaterialIcons name="music-note" size={20} color={Palette.onSurfaceVariant} />
              <Text style={styles.ruleLabel}>Music Allowed</Text>
              <Switch
                value={musicAllowed}
                onValueChange={setMusicAllowed}
                trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
                thumbColor={Palette.surfaceCard}
              />
            </View>
          </View>

          {/* Price per Seat */}
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Price per seat (Cash)</Text>
              <Text style={styles.priceHero}>₹{priceInput || '0'}</Text>
            </View>

            <View style={styles.priceInputWrap}>
              <Text style={styles.currencyPrefix}>₹</Text>
              <TextInput
                value={priceInput}
                onChangeText={(text) => setPriceInput(text.replace(/[^0-9]/g, '').slice(0, 5))}
                keyboardType="number-pad"
                placeholder={String(recommendedPrice)}
                placeholderTextColor={Palette.onSurfaceVariant}
                style={styles.priceInput}
              />
              <Pressable
                onPress={() => setPriceInput(String(recommendedPrice))}
                style={styles.recPill}>
                <Text style={styles.recText}>Suggested: ₹{recommendedPrice}</Text>
              </Pressable>
            </View>

            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Optional pickup note (e.g. Gate 2, toll split)"
              placeholderTextColor={Palette.onSurfaceVariant}
              multiline
              style={styles.notesInput}
            />
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton
            label="Publish Ride"
            onPress={handlePublish}
            loading={isPublishing}
            leftIcon={<MaterialIcons name="publish" size={18} color={Palette.onPrimary} />}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  center: { alignItems: 'center' },
  header: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
    gap: Spacing.sm,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  progressRow: { flexDirection: 'row', gap: 6 },
  progressBarActive: { flex: 1, height: 6, borderRadius: 3, backgroundColor: Palette.primary },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  title: { fontFamily: FontFamily.bold, fontSize: 22, color: Palette.onSurface, flex: 1 },
  modeBadge: { paddingHorizontal: Spacing.md, paddingVertical: 4, borderRadius: Radius.full },
  carBadge: { backgroundColor: Palette.primaryContainer },
  bikeBadge: { backgroundColor: Palette.amberBike },
  modeText: { fontFamily: FontFamily.semiBold, fontSize: 12 },
  carText: { color: Palette.onPrimaryContainer },
  bikeText: { color: Palette.onAmberBike },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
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
  iconTitle: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  smallLabel: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  changeLink: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.primary },
  routeName: { fontFamily: FontFamily.semiBold, fontSize: 16, color: Palette.onSurface },
  subText: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  kmCol: { alignItems: 'flex-end', gap: 4 },
  kmPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  kmText: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onPrimaryContainer },
  cardTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  scheduleVal: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  divider: { height: 1, backgroundColor: Palette.outlineVariant },
  stepBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnPlus: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.primaryContainer,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  seatVal: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: Palette.onSurface,
    minWidth: 24,
    textAlign: 'center',
  },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.amberContainer,
  },
  lockedText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onAmberContainer },
  ruleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  ruleLabel: { flex: 1, fontFamily: FontFamily.regular, fontSize: 14, color: Palette.onSurface },
  priceHero: { fontFamily: FontFamily.bold, fontSize: 22, color: Palette.primary },
  priceInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    minHeight: 48,
  },
  currencyPrefix: { fontFamily: FontFamily.monoSemiBold, fontSize: 16, color: Palette.onSurfaceVariant },
  priceInput: {
    flex: 1,
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 16,
    color: Palette.onSurface,
    paddingVertical: 10,
  },
  recPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
  },
  recText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSuccessContainer },
  notesInput: {
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontFamily: FontFamily.regular,
    fontSize: 13,
    color: Palette.onSurface,
    minHeight: 68,
    textAlignVertical: 'top',
  },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
