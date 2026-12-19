import { MaterialIcons } from '@expo/vector-icons';
import { addDays, endOfDay, format, startOfDay, subDays } from 'date-fns';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RideCard } from '@/components/ui/RideCard';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useSearch } from '@/providers/SearchProvider';
import { searchRankedRides } from '@/services/rides';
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
    } catch (error) {
      console.warn('Search rides failed:', error);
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

      <ScrollView
        contentContainerStyle={styles.feed}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={handleRefresh}
            tintColor={Palette.primary}
          />
        }
        showsVerticalScrollIndicator={false}>
        {isLoading ? (
          <View style={[styles.stateCard, Shadow.card]}>
            <ActivityIndicator size="large" color={Palette.primary} />
            <Text style={styles.stateTitle}>Searching live rides...</Text>
            <Text style={styles.stateDesc}>Checking Firestore for matching car &amp; bike pools.</Text>
          </View>
        ) : rankedRides.length === 0 ? (
          <View style={[styles.stateCard, Shadow.card]}>
            <View style={styles.emptyIcon}>
              <MaterialIcons name="directions-car" size={28} color={Palette.primary} />
            </View>
            <Text style={styles.stateTitle}>No rides match your filters yet</Text>
            <Text style={styles.stateDesc}>
              No hardcoded sample rides are shown here. Publish a car or bike pool ride in Firebase
              to see live results appear immediately.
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
              onPress={() =>
                router.push({
                  pathname: '/ride-details',
                  params: { rideId: ride.id },
                })
              }
            />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
