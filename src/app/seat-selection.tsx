import { MaterialIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { ErrorStateCard } from '@/components/ui/ErrorStateCard';
import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useSearch } from '@/providers/SearchProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { getRideById, getRideCoTravellers } from '@/services/rides';
import { CoTraveller, Ride } from '@/types/models';
import { logError } from '@/utils/errors';
import { matchRideToSearch } from '@/utils/ride-matching';

interface SeatDef {
  id: string;
  label: string;
  isDriver?: boolean;
}

function buildCabinRows(
  totalCapacity: number,
  seatStyle: 'captain' | 'bench',
  drivingSide: 'rhd' | 'lhd'
): SeatDef[][] {
  const frontRow: SeatDef[] =
    drivingSide === 'lhd'
      ? [
          { id: 'Driver', label: 'Driver (Host)', isDriver: true },
          { id: 'A1', label: 'A1' },
        ]
      : [
          { id: 'A1', label: 'A1' },
          { id: 'Driver', label: 'Driver (Host)', isDriver: true },
        ];

  if (totalCapacity >= 8) {
    return [
      frontRow,
      [
        { id: 'B1', label: 'B1' },
        { id: 'B2', label: 'B2' },
        { id: 'B3', label: 'B3' },
      ],
      [
        { id: 'C1', label: 'C1' },
        { id: 'C2', label: 'C2' },
        { id: 'C3', label: 'C3' },
      ],
    ];
  }
  if (totalCapacity >= 6) {
    return [
      frontRow,
      [
        { id: 'B1', label: seatStyle === 'captain' ? 'Captain B1' : 'B1' },
        { id: 'B2', label: seatStyle === 'captain' ? 'Captain B2' : 'B2' },
      ],
      [
        { id: 'C1', label: 'Rear C1' },
        { id: 'C2', label: 'Rear C2' },
      ],
    ];
  }
  return [
    frontRow,
    [
      { id: 'B1', label: 'B1' },
      { id: 'B2', label: 'B2' },
      { id: 'B3', label: 'B3' },
    ],
  ];
}

export default function SeatSelectionScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { rideId, useSegment } = useLocalSearchParams<{ rideId?: string; useSegment?: string }>();
  const { originPoint, destinationPoint } = useSearch();
  const [ride, setRide] = useState<Ride | null>(null);
  const [coTravellers, setCoTravellers] = useState<CoTraveller[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(rideId));
  const [loadError, setLoadError] = useState<unknown>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);

  useEffect(() => {
    if (!rideId) return;
    let mounted = true;
    Promise.all([getRideById(rideId), getRideCoTravellers(rideId)])
      .then(([doc, roster]) => {
        if (mounted) {
          setRide(doc);
          setCoTravellers(roster.filter((b) => b.status === 'confirmed'));
          setLoadError(null);
        }
      })
      .catch((err) => {
        logError('SeatSelection.load', err);
        if (mounted) setLoadError(err);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [rideId, retryTick]);

  const capacity = ride?.totalSeatingCapacity ?? Math.max(5, (ride?.totalSeats ?? 4) + 1);
  const seatStyle = ride?.seatStyle ?? (capacity === 6 ? 'captain' : 'bench');
  const drivingSide = ride?.drivingSide ?? 'rhd';
  const rows = useMemo(
    () => buildCabinRows(capacity, seatStyle, drivingSide),
    [capacity, seatStyle, drivingSide]
  );
  const bookedSet = useMemo(() => {
    const ids = new Set(ride?.bookedSeatIds ?? []);
    for (const t of coTravellers) {
      for (const s of t.seatLabels ?? []) {
        ids.add(s);
      }
    }
    return ids;
  }, [ride?.bookedSeatIds, coTravellers]);
  const bookedOccupant = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of coTravellers) {
      const short = (t.fullName || 'Booked').trim().split(/\s+/)[0];
      for (const s of t.seatLabels ?? []) {
        map.set(s, short);
      }
    }
    return map;
  }, [coTravellers]);
  const maxSelectable = Math.min(ride?.availableSeats ?? 0, 3);

  const toggleSeat = (seatId: string) => {
    if (bookedSet.has(seatId)) {
      Alert.alert('Seat unavailable', `Seat ${seatId} is already booked by another passenger.`);
      return;
    }
    if (maxSelectable <= 0) {
      Alert.alert('Ride full', 'No seats are currently left on this ride.');
      return;
    }
    setSelectedSeats((prev) => {
      if (prev.includes(seatId)) {
        return prev.filter((id) => id !== seatId);
      }
      if (prev.length >= maxSelectable) {
        Alert.alert(
          'Seat limit reached',
          `You can book up to ${maxSelectable} ${maxSelectable === 1 ? 'seat' : 'seats'} on this ride.`
        );
        return prev;
      }
      return [...prev, seatId];
    });
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Select Seats" />
        <GoTogetherLoader
          label="Loading cabin layout..."
          sublabel="Checking open & reserved seats"
        />
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Select Seats" />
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
        <ScreenHeader title="Select Seats" />
        <View style={styles.center}>
          <Text style={styles.subText}>Ride not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const segmentMatch =
    useSegment === '1' && (originPoint || destinationPoint)
      ? matchRideToSearch(ride, originPoint ?? undefined, destinationPoint ?? undefined)
      : null;
  const isPartialSegment = Boolean(
    segmentMatch && segmentMatch.matched && segmentMatch.matchType !== 'exact'
  );
  const unitFare = isPartialSegment && segmentMatch ? segmentMatch.suggestedFare : ride.pricePerSeat;
  const routeSubtitle = isPartialSegment
    ? `${originPoint?.city || ride.origin.city} → ${destinationPoint?.city || ride.destination.city}`
    : `${ride.origin.city} → ${ride.destination.city}`;
  const totalCash = selectedSeats.length * unitFare;
  const bookedCount = coTravellers.reduce((acc, b) => acc + b.seatsBooked, 0);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title={`Select Seats${capacity >= 6 ? ` • ${capacity}-Seater` : ''}`}
        subtitle={routeSubtitle}
        rightElement={
          <View style={styles.pricePill}>
            <Text style={styles.pricePillText}>₹{unitFare.toLocaleString('en-IN')}/seat</Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Main Cabin Card (matches Stitch Seat Selection) */}
        <View style={[styles.cabinCard, Shadow.card]}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={styles.cabinTitle}>
                {ride.vehicleSnapshot.make} {ride.vehicleSnapshot.model} • Cabin
              </Text>
              <Text style={styles.subText}>
                {ride.availableSeats <= 0
                  ? 'All seats are currently booked'
                  : 'Tap an available seat to select'}
              </Text>
            </View>
            <View style={styles.openPill}>
              <Text style={styles.openPillText}>{ride.availableSeats} Open</Text>
            </View>
          </View>

          <View style={styles.cabinInner}>
            <View style={styles.windshield}>
              <Text style={styles.windshieldText}>FRONT</Text>
            </View>

            {rows.map((row, rowIdx) => (
              <View key={`row-${rowIdx}`} style={styles.seatRow}>
                {row.map((seat) => {
                  if (seat.isDriver) {
                    return (
                      <View key={seat.id} style={[styles.seatBox, styles.seatDriver]}>
                        <Avatar
                          uid={ride.driverId}
                          uri={ride.driverSnapshot.photoURL}
                          name={ride.driverSnapshot.fullName}
                          size={30}
                        />
                        <Text style={styles.driverLabel} numberOfLines={1}>
                          Host
                        </Text>
                      </View>
                    );
                  }

                  const isBooked = bookedSet.has(seat.id);
                  const isSelected = selectedSeats.includes(seat.id);

                  return (
                    <Pressable
                      key={seat.id}
                      disabled={isBooked}
                      onPress={() => toggleSeat(seat.id)}
                      style={[
                        styles.seatBox,
                        isBooked && styles.seatBooked,
                        isSelected && styles.seatSelected,
                      ]}>
                      <MaterialIcons
                        name={isBooked ? 'lock' : 'event-seat'}
                        size={20}
                        color={
                          isSelected
                            ? Palette.onPrimary
                            : isBooked
                              ? Palette.onSurfaceVariant
                              : Palette.onSurfaceMuted
                        }
                      />
                      <Text
                        style={[
                          styles.seatLabel,
                          isBooked && styles.seatLabelBooked,
                          isSelected && styles.seatLabelSelected,
                        ]}
                        numberOfLines={1}>
                        {isBooked
                          ? `${seat.id} • ${bookedOccupant.get(seat.id) || 'Booked'}`
                          : seat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>

          {/* Legend */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, styles.swatchAvail]} />
              <Text style={styles.legendText}>Available</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, styles.swatchSelected]} />
              <Text style={styles.legendText}>Selected</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.swatch, styles.swatchBooked]} />
              <Text style={styles.legendText}>Confirmed</Text>
            </View>
          </View>
        </View>

        {/* Confirmed Co-Travellers Card (100% Real Firestore Bookings) */}
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.rowBetween}>
            <View style={styles.flex}>
              <Text style={styles.cardTitle}>Confirmed Co-Travellers</Text>
              <Text style={styles.subText}>Verified riders already booked on this trip</Text>
            </View>
            <View style={styles.openPill}>
              <Text style={styles.openPillText}>
                {bookedCount} of {ride.totalSeats}
              </Text>
            </View>
          </View>

          {coTravellers.length === 0 ? (
            <Text style={styles.subText}>No seats booked yet — pick your favorite seat above.</Text>
          ) : (
            coTravellers.map((traveller, idx) => (
              <View
                key={traveller.bookingId}
                style={[styles.travellerRow, idx > 0 && styles.travellerBorder]}>
                <Avatar
                  uid={traveller.passengerId}
                  uri={traveller.photoURL}
                  name={traveller.fullName}
                  size={38}
                />
                <View style={styles.flex}>
                  <Text style={styles.tName} numberOfLines={1}>
                    {traveller.fullName}
                  </Text>
                  <Text style={styles.subText}>
                    {traveller.seatsBooked} {traveller.seatsBooked === 1 ? 'seat' : 'seats'}
                  </Text>
                </View>
                {traveller.seatLabels?.length ? (
                  <Text style={styles.seatTag}>{traveller.seatLabels.join(', ')}</Text>
                ) : null}
              </View>
            ))
          )}
        </View>

        {/* Direct Cash Settlement Mini Card */}
        <View style={[styles.cashCard, Shadow.card]}>
          <View style={styles.cashIcon}>
            <MaterialIcons name="payments" size={18} color={Palette.primary} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>Direct Cash Settlement</Text>
            <Text style={styles.subText}>1 Cabin Bag Included • Pay cash upon completion</Text>
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.summaryCol}>
          <Text style={styles.subText}>
            {ride.availableSeats <= 0
              ? 'No seats left'
              : selectedSeats.length === 0
                ? 'Tap seats above'
                : `Seat ${selectedSeats.join(', ')}`}
          </Text>
          <Text style={styles.totalPrice}>₹{totalCash.toLocaleString('en-IN')}</Text>
        </View>
        <PrimaryButton
          label={ride.availableSeats <= 0 ? 'Full' : 'Continue'}
          disabled={ride.availableSeats <= 0 || selectedSeats.length === 0}
          onPress={() =>
            router.push({
              pathname: '/booking-checkout',
              params: {
                rideId: ride.id,
                seats: String(selectedSeats.length),
                seatLabels: JSON.stringify(selectedSeats),
                useSegment: isPartialSegment ? '1' : '0',
              },
            })
          }
          rightIcon={<MaterialIcons name="arrow-forward" size={18} color={Palette.onPrimary} />}
          style={styles.ctaBtn}
        />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1, minWidth: 0 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pricePill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  pricePillText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.md,
  },
  cabinCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  cabinTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  openPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  openPillText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  cabinInner: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    backgroundColor: Palette.surface,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  windshield: { alignItems: 'center', paddingVertical: 4 },
  windshieldText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    letterSpacing: 1.5,
    color: Palette.onSurfaceVariant,
  },
  seatRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm },
  seatBox: {
    flex: 1,
    height: 76,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    backgroundColor: Palette.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 4,
  },
  seatDriver: {
    backgroundColor: Palette.surfaceMuted,
    borderStyle: 'dashed',
  },
  driverAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  driverInitials: { fontFamily: FontFamily.bold, fontSize: 11, color: Palette.onSurface },
  seatBooked: {
    backgroundColor: Palette.surfaceMuted,
    borderColor: Palette.outline,
  },
  seatSelected: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  driverLabel: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSurfaceVariant },
  seatLabel: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSurface },
  seatLabelBooked: { color: Palette.onSurfaceVariant },
  seatLabelSelected: { color: Palette.onPrimary },
  legendRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 12, height: 12, borderRadius: 6, borderWidth: 1 },
  swatchAvail: { backgroundColor: Palette.surfaceCard, borderColor: Palette.outline },
  swatchSelected: { backgroundColor: Palette.primary, borderColor: Palette.primary },
  swatchBooked: { backgroundColor: Palette.surfaceMuted, borderColor: Palette.outline },
  legendText: { fontFamily: FontFamily.regular, fontSize: 11, color: Palette.onSurfaceVariant },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  cardTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  travellerRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6 },
  travellerBorder: { borderTopWidth: 1, borderTopColor: Palette.outlineVariant },
  tAvatar: { width: 38, height: 38, borderRadius: 19 },
  tAvatarFallback: { backgroundColor: Palette.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  tInitials: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onPrimaryContainer },
  tName: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  seatTag: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSurfaceVariant },
  cashCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.primaryContainer,
    borderRadius: Radius.lg,
    padding: Spacing.md,
  },
  cashIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.surfaceCard,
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
  summaryCol: { gap: 1 },
  subText: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  totalPrice: { fontFamily: FontFamily.bold, fontSize: 22, color: Palette.onSurface },
  ctaBtn: { flex: 1 },
});
