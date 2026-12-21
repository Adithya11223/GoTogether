import { MaterialIcons } from '@expo/vector-icons';
import { addDays, endOfDay, format, startOfDay, subDays } from 'date-fns';
import { router } from 'expo-router';
import React, { useCallback, useMemo, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { ErrorStateCard } from '@/components/ui/ErrorStateCard';
import { GoTogetherLoader, SkeletonCardList } from '@/components/ui/GoTogetherLoader';
import { IosScrollView } from '@/components/ui/IosScrollView';
import { PeekPreviewModal } from '@/components/ui/PeekPreviewModal';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RideCard } from '@/components/ui/RideCard';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useSearch } from '@/providers/SearchProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { searchRankedRides } from '@/services/rides';
import { getUserProfile } from '@/services/users';
import type { Ride } from '@/types/models';
import { logError } from '@/utils/errors';
import { hapticMedium } from '@/utils/haptics';
import type { RankedRide } from '@/utils/ride-matching';
import { safeBack } from '@/utils/navigation';

type ChipKey = 'verified' | 'car' | 'bike' | 'helmet' | 'instant' | 'lowest' | 'closest';

const FILTER_CHIPS: { key: ChipKey; label: string }[] = [
  { key: 'verified', label: 'Verified ID' },
  { key: 'car', label: 'Car Only' },
  { key: 'bike', label: 'Bike Only' },
  { key: 'helmet', label: 'Helmet Provided' },
  { key: 'instant', label: 'Instant Book' },
  { key: 'closest', label: 'Closest Pickup' },
  { key: 'lowest', label: 'Lowest Price' },
];

export default function SearchResultsScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const {
    origin,
    destination,
    originPoint,
    destinationPoint,
    vehicleMode,
    selectedDate,
    flexibleDates,
    passengers,
    spareHelmetNeeded,
  } = useSearch();

  const [rankedRides, setRankedRides] = useState<RankedRide[]>([]);
  const [driverRatings, setDriverRatings] = useState<
    Record<string, { rating: number | null; ratingCount: number }>
  >({});
  const [searchError, setSearchError] = useState<unknown>(null);
  const [peekRide, setPeekRide] = useState<Ride | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeChips, setActiveChips] = useState<Set<ChipKey>>(() => {
    const initial = new Set<ChipKey>();
    if (vehicleMode === 'car') initial.add('car');
    if (vehicleMode === 'bike') initial.add('bike');
    if (spareHelmetNeeded) initial.add('helmet');
    return initial;
  });

  const hasCoordinates = Boolean(originPoint || destinationPoint);

  const loadRides = useCallback(async () => {
    try {
      const modeFilter = activeChips.has('car')
        ? 'car'
        : activeChips.has('bike')
          ? 'bike'
          : vehicleMode;

      const departureStart = flexibleDates
        ? startOfDay(subDays(selectedDate, 1)).getTime()
        : startOfDay(selectedDate).getTime();
      const departureEnd = flexibleDates
        ? endOfDay(addDays(selectedDate, 1)).getTime()
        : endOfDay(selectedDate).getTime();

      const sortBy = activeChips.has('lowest')
        ? 'lowest_price'
        : activeChips.has('closest')
          ? 'closest_pickup'
          : hasCoordinates
            ? 'best_match'
            : 'earliest';

      const results = await searchRankedRides({
        originCity: origin || undefined,
        destinationCity: destination || undefined,
        originPoint: originPoint ?? undefined,
        destinationPoint: destinationPoint ?? undefined,
        vehicleType: modeFilter,
        minSeats: passengers,
        departureDateStart: origin || destination ? departureStart : undefined,
        departureDateEnd: origin || destination ? departureEnd : undefined,
        verifiedOnly: activeChips.has('verified'),
        helmetProvidedOnly: activeChips.has('helmet'),
        instantBookingOnly: activeChips.has('instant'),
        sortBy,
      });
      setRankedRides(results);
      setSearchError(null);
      // Fetch live average ratings from users/{driverId} so RideCards never show stale ratings
      const uniqueDriverIds = Array.from(new Set(results.map((r) => r.ride.driverId).filter(Boolean)));
      if (uniqueDriverIds.length > 0) {
        Promise.all(
          uniqueDriverIds.map(async (uid) => {
            const profile = await getUserProfile(uid).catch(() => null);
            return [
              uid,
              { rating: profile?.rating ?? null, ratingCount: profile?.ratingCount ?? 0 },
            ] as const;
          })
        ).then((entries) => {
          const map: Record<string, { rating: number | null; ratingCount: number }> = {};
          for (const [uid, info] of entries) {
            map[uid] = info;
          }
          setDriverRatings(map);
        });
      }
    } catch (error) {
      logError('SearchResults.runSearch', error);
      setSearchError(error);
      setRankedRides([]);
    }
  }, [
    activeChips,
    hasCoordinates,
    origin,
    destination,
    originPoint,
    destinationPoint,
    vehicleMode,
    selectedDate,
    flexibleDates,
    passengers,
  ]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      setIsLoading(true);
      await loadRides();
      if (mounted) setIsLoading(false);
    })();
    return () => {
      mounted = false;
    };
  }, [loadRides]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await loadRides();
    setIsRefreshing(false);
  };

  const toggleChip = (key: ChipKey) => {
    setActiveChips((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        if (key === 'car') next.delete('bike');
        if (key === 'bike') next.delete('car');
        if (key === 'lowest') next.delete('closest');
        if (key === 'closest') next.delete('lowest');
        next.add(key);
      }
      return next;
    });
  };

  const headerTitle =
    origin && destination
      ? `${origin} → ${destination}`
      : origin
        ? `From ${origin}`
        : destination
          ? `To ${destination}`
          : 'All Available Rides';

  const subtitle = `${format(selectedDate, 'dd MMM')} • ${rankedRides.length} ${
    rankedRides.length === 1 ? 'ride' : 'rides'
  } available`;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title={headerTitle}
        subtitle={subtitle}
        rightElement={
          <Pressable onPress={() => safeBack('/(tabs)')} style={styles.editBtn}>
            <Text style={styles.editBtnText}>Edit</Text>
          </Pressable>
        }
      />

      {/* Horizontal Filter Chips */}
      <View style={styles.chipsWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}>
          {FILTER_CHIPS.map((chip) => {
            const active = activeChips.has(chip.key);
            return (
              <Pressable
                key={chip.key}
                onPress={() => toggleChip(chip.key)}
                style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{chip.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <IosScrollView
        contentContainerStyle={styles.feed}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={Palette.primary}
          />
        }>
        {isLoading ? (
          <View style={{ gap: Spacing.md }}>
            <GoTogetherLoader
              variant="inline"
              icon={vehicleMode === 'bike' ? 'bike' : 'car'}
              label="Finding matching rides..."
            />
            <SkeletonCardList count={3} />
          </View>
        ) : searchError ? (
          <ErrorStateCard
            error={searchError}
            onRetry={() => {
              setIsLoading(true);
              setSearchError(null);
              loadRides().finally(() => setIsLoading(false));
            }}
          />
        ) : rankedRides.length === 0 ? (
          <View style={[styles.stateCard, Shadow.card]}>
            <View style={styles.emptyIcon}>
              <MaterialIcons name="directions-car" size={28} color={Palette.primary} />
            </View>
            <Text style={styles.stateTitle}>No rides match your filters yet</Text>
            <Text style={styles.stateDesc}>
              No live rides match these filters right now. Try adjusting your date, route, or
              vehicle filter.
            </Text>
            <PrimaryButton
              label="Clear Filters"
              onPress={() => setActiveChips(new Set())}
              style={styles.stateBtn}
            />
          </View>
        ) : (
          rankedRides.map(({ ride, match, matchScore }) => (
            <RideCard
              key={ride.id}
              ride={ride}
              match={match}
              matchScore={matchScore}
              showMatchBadge={hasCoordinates}
              liveDriverRating={driverRatings[ride.driverId]?.rating}
              liveDriverRatingCount={driverRatings[ride.driverId]?.ratingCount}
              onLongPress={() => {
                hapticMedium();
                setPeekRide(ride);
              }}
              onPress={() =>
                router.push({
                  pathname: '/ride-details',
                  params: { rideId: ride.id, useSegment: hasCoordinates ? '1' : '0' },
                })
              }
            />
          ))
        )}
      </IosScrollView>

      <PeekPreviewModal
        visible={Boolean(peekRide)}
        onClose={() => setPeekRide(null)}
        actions={
          peekRide
            ? [
                {
                  label: 'View & Book Seats',
                  icon: 'event-seat',
                  onPress: () =>
                    router.push({
                      pathname: '/ride-details',
                      params: { rideId: peekRide.id, useSegment: hasCoordinates ? '1' : '0' },
                    }),
                },
                {
                  label: 'View Host Profile',
                  icon: 'person-outline',
                  onPress: () =>
                    router.push({
                      pathname: '/pooler-profile',
                      params: { uid: peekRide.driverId },
                    }),
                },
              ]
            : []
        }>
        {peekRide ? (
          <View style={{ gap: Spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
              <Avatar
                uid={peekRide.driverId}
                uri={peekRide.driverSnapshot.photoURL}
                name={peekRide.driverSnapshot.fullName}
                size={42}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.stateTitle} numberOfLines={1}>
                  {peekRide.driverSnapshot.fullName}
                </Text>
                <Text style={styles.stateDesc} numberOfLines={1}>
                  {peekRide.vehicleSnapshot.make} {peekRide.vehicleSnapshot.model} •{' '}
                  {peekRide.availableSeats} {peekRide.availableSeats === 1 ? 'seat' : 'seats'} open
                </Text>
              </View>
              <Text style={{ fontFamily: FontFamily.bold, fontSize: 18, color: Palette.primary }}>
                ₹
                {(
                  rankedRides.find((entry) => entry.ride.id === peekRide.id)?.match.suggestedFare ??
                  peekRide.pricePerSeat
                ).toLocaleString('en-IN')}
              </Text>
            </View>
            <Text style={{ fontFamily: FontFamily.bold, fontSize: 15, color: Palette.onSurface }}>
              {peekRide.origin.city} → {peekRide.destination.city}
            </Text>
            <Text style={styles.stateDesc}>
              {peekRide.origin.name} → {peekRide.destination.name}
            </Text>
          </View>
        ) : null}
      </PeekPreviewModal>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.surface,
  },
  editBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  editBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onPrimaryContainer,
  },
  chipsWrap: {
    paddingVertical: Spacing.md,
  },
  chipsRow: {
    paddingHorizontal: Spacing.pageX,
    gap: Spacing.sm,
  },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  chipActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  chipText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurface,
  },
  chipTextActive: {
    color: Palette.onPrimary,
  },
  feed: {
    paddingHorizontal: Spacing.pageX,
    paddingBottom: Spacing.xxl,
    gap: Spacing.md,
  },
  stateCard: {
    marginTop: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontFamily: FontFamily.bold,
    fontSize: 17,
    color: Palette.onSurface,
    textAlign: 'center',
  },
  stateDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 19,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  stateBtn: {
    alignSelf: 'stretch',
  },
});
