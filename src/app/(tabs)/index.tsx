import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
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
import { IosScrollView } from '@/components/ui/IosScrollView';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { ThemeToggleButton } from '@/components/ui/ThemeToggleButton';
import { AppPalette, FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useSearch } from '@/providers/SearchProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { computeDrivingRoute, RouteResult } from '@/services/location-search';
import { shouldShowNotification, subscribeToNotifications } from '@/services/notifications';
import { getActiveRoutesSummary, PopularRouteSummary } from '@/services/rides';
import { VehicleType } from '@/types/models';
import { logError } from '@/utils/errors';
import { meetsMinRideDistance, MIN_RIDE_DISTANCE_KM } from '@/utils/ride-matching';

function getGreetingPrefix(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

const MODE_OPTIONS: {
  id: VehicleType | 'all';
  label: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  activeColor?: string;
}[] = [
  { id: 'all', label: 'All', icon: 'explore' },
  { id: 'car', label: 'Car Pool', icon: 'directions-car', activeColor: Palette.primary },
  { id: 'bike', label: 'Bike Pool', icon: 'two-wheeler', activeColor: Palette.amberBike },
];

export default function HomeExploreScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { profile, user } = useAuth();
  const {
    origin,
    destination,
    originPoint,
    destinationPoint,
    vehicleMode,
    selectedDate,
    passengers,
    setOrigin,
    setDestination,
    setOriginPoint,
    setDestinationPoint,
    setVehicleMode,
  } = useSearch();

  const [activeRoutes, setActiveRoutes] = useState<PopularRouteSummary[]>([]);
  const [failedRoutePhotos, setFailedRoutePhotos] = useState<Set<string>>(() => new Set());
  const [routesLoading, setRoutesLoading] = useState(true);
  const [routesError, setRoutesError] = useState<unknown>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const appliedBikePrefRef = useRef<boolean | undefined>(undefined);
  const [routeEstimateEntry, setRouteEstimateEntry] = useState<{
    key: string;
    result: RouteResult;
  } | null>(null);

  // Sync "Default to Bike Pool mode" from Settings whenever it loads or changes
  const defaultBikePool = profile?.appSettings?.defaultBikePool;
  useEffect(() => {
    if (defaultBikePool === undefined) return;
    if (appliedBikePrefRef.current === defaultBikePool) return;
    appliedBikePrefRef.current = defaultBikePool;
    setVehicleMode(defaultBikePool ? 'bike' : 'all');
  }, [defaultBikePool, setVehicleMode]);

  useEffect(() => {
    if (!user) {
      return;
    }
    const unsub = subscribeToNotifications(
      user.uid,
      (list) =>
        setUnreadNotifications(
          list.filter((n) => !n.isRead && shouldShowNotification(n, profile?.appSettings)).length
        ),
      () => {}
    );
    return unsub;
  }, [user, profile?.appSettings]);

  const routeKey =
    originPoint && destinationPoint
      ? `${originPoint.latitude},${originPoint.longitude}->${destinationPoint.latitude},${destinationPoint.longitude}`
      : null;

  useEffect(() => {
    if (!originPoint || !destinationPoint || !routeKey) {
      return;
    }
    let active = true;
    computeDrivingRoute(originPoint, destinationPoint).then((result) => {
      if (active) setRouteEstimateEntry({ key: routeKey, result });
    });
    return () => {
      active = false;
    };
  }, [originPoint, destinationPoint, routeKey]);

  const routeEstimate =
    routeKey && routeEstimateEntry?.key === routeKey ? routeEstimateEntry.result : null;

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const list = await getActiveRoutesSummary(6);
        if (mounted) {
          setActiveRoutes(list);
          setRoutesError(null);
        }
      } catch (err) {
        logError('Explore.activeRoutes', err);
        if (mounted) setRoutesError(err);
      } finally {
        if (mounted) setRoutesLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const firstName =
    profile?.fullName?.trim().split(/\s+/)[0] ||
    user?.displayName?.trim().split(/\s+/)[0] ||
    null;
  const greeting = firstName ? `${getGreetingPrefix()}, ${firstName}` : getGreetingPrefix();

  const handleSearch = () => {
    if (routeEstimate && !meetsMinRideDistance(routeEstimate.distanceKm)) {
      Alert.alert(
        `Minimum ${MIN_RIDE_DISTANCE_KM} km required`,
        `This trip is only ${routeEstimate.distanceKm} km. Please choose a pickup or drop point at least ${MIN_RIDE_DISTANCE_KM} km apart.`
      );
      return;
    }
    router.push('/search-results');
  };

  const handleSelectPopularRoute = (route: PopularRouteSummary) => {
    setOriginPoint(null);
    setDestinationPoint(null);
    setOrigin(route.originCity);
    setDestination(route.destinationCity);
    setVehicleMode('all');
    router.push('/search-results');
  };

  const handleBikeHighlight = () => {
    setVehicleMode('bike');
    router.push('/search-results');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <IosScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled">
        {/* Greeting Header */}
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Text style={styles.greeting}>{greeting}</Text>
            <Text style={styles.heading}>Where to next?</Text>
          </View>
          <View style={styles.headerActions}>
            <ThemeToggleButton size={40} />
            <Pressable
              onPress={() => router.push('/notifications')}
              accessibilityLabel="Notifications"
              style={[styles.iconButton, Shadow.card]}>
              <MaterialIcons name="notifications-none" size={20} color={Palette.onSurface} />
              {user && unreadNotifications > 0 ? <View style={styles.bellDot} /> : null}
            </Pressable>
            <Pressable
              onPress={() => router.push('/(tabs)/profile')}
              accessibilityLabel="Open Profile">
              <Avatar
                uid={user?.uid}
                uri={profile?.photoURL}
                name={profile?.fullName || user?.displayName || 'GT'}
                size={42}
              />
            </Pressable>
          </View>
        </View>

        {/* Segmented Mode Toggle Pill */}
        <SegmentedControl<VehicleType | 'all'>
          value={vehicleMode}
          onChange={setVehicleMode}
          options={MODE_OPTIONS.map((opt) => ({
            id: opt.id,
            label: opt.label,
            icon: opt.icon,
            iconColor:
              opt.id === 'car'
                ? Palette.primary
                : opt.id === 'bike'
                  ? Palette.amberBike
                  : undefined,
          }))}
        />

        {/* Floating Search Card */}
        <View style={[styles.searchCard, Shadow.card]}>
          <View style={styles.routeBox}>
            <Pressable
              onPress={() =>
                router.push({ pathname: '/select-origin', params: { field: 'origin' } })
              }
              style={styles.routeRow}>
              <View style={[styles.dot, { backgroundColor: Palette.primary }]} />
              <View style={styles.routeField}>
                <Text style={styles.fieldLabel}>From</Text>
                <Text
                  style={[styles.fieldValue, !origin && styles.fieldPlaceholder]}
                  numberOfLines={1}>
                  {origin || 'Select pickup city or point'}
                </Text>
              </View>
              <MaterialIcons name="my-location" size={18} color={Palette.primary} />
            </Pressable>

            <View style={styles.routeDivider} />

            <Pressable
              onPress={() =>
                router.push({ pathname: '/select-origin', params: { field: 'destination' } })
              }
              style={styles.routeRow}>
              <View style={[styles.dot, { backgroundColor: Palette.mintHighlight }]} />
              <View style={styles.routeField}>
                <Text style={styles.fieldLabel}>Going to</Text>
                <Text
                  style={[styles.fieldValue, !destination && styles.fieldPlaceholder]}
                  numberOfLines={1}>
                  {destination || 'Select destination city or point'}
                </Text>
              </View>
              <MaterialIcons name="place" size={18} color={Palette.mintHighlight} />
            </Pressable>
          </View>

          {routeEstimate ? (
            <View
              style={[
                styles.distanceBar,
                !meetsMinRideDistance(routeEstimate.distanceKm) && styles.distanceBarWarn,
              ]}>
              <MaterialIcons
                name={
                  meetsMinRideDistance(routeEstimate.distanceKm)
                    ? 'route'
                    : 'warning-amber'
                }
                size={15}
                color={
                  meetsMinRideDistance(routeEstimate.distanceKm)
                    ? Palette.onPrimaryContainer
                    : Palette.onErrorContainer
                }
              />
              <Text
                style={[
                  styles.distanceBarText,
                  !meetsMinRideDistance(routeEstimate.distanceKm) && styles.distanceBarTextWarn,
                ]}>
                {meetsMinRideDistance(routeEstimate.distanceKm)
                  ? `Exact road distance: ${routeEstimate.distanceKm} km • ~${
                      routeEstimate.durationMin >= 60
                        ? `${Math.floor(routeEstimate.durationMin / 60)}h ${routeEstimate.durationMin % 60}m`
                        : `${routeEstimate.durationMin}m`
                    }`
                  : `Too short (${routeEstimate.distanceKm} km) • Minimum ${MIN_RIDE_DISTANCE_KM} km required`}
              </Text>
            </View>
          ) : null}

          <View style={styles.metaGrid}>
            <Pressable
              onPress={() => router.push('/select-date')}
              style={styles.metaPill}>
              <MaterialIcons name="calendar-today" size={18} color={Palette.onSurfaceVariant} />
              <View style={styles.metaTextCol}>
                <Text style={styles.fieldLabel}>Date</Text>
                <Text style={styles.metaValue}>{format(selectedDate, 'dd MMM')}</Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() => router.push('/select-passengers')}
              style={styles.metaPill}>
              <MaterialIcons name="person" size={18} color={Palette.onSurfaceVariant} />
              <View style={styles.metaTextCol}>
                <Text style={styles.fieldLabel}>Passengers</Text>
                <Text style={styles.metaValue}>
                  {passengers} {passengers === 1 ? 'Seat' : 'Seats'}
                </Text>
              </View>
            </Pressable>
          </View>

          <PrimaryButton
            label="Search Rides"
            onPress={handleSearch}
            leftIcon={<MaterialIcons name="search" size={18} color={Palette.onPrimary} />}
          />
        </View>

        {/* Active Routes from Firestore */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
              <Text style={styles.sectionTitle}>Active routes</Text>
              {profile?.appSettings?.routeAlerts ? (
                <View style={styles.routeAlertPill}>
                  <MaterialIcons name="notifications-active" size={11} color={Palette.primary} />
                  <Text style={styles.routeAlertText}>Alerts on</Text>
                </View>
              ) : null}
            </View>
            <Pressable onPress={handleSearch}>
              <Text style={styles.seeAll}>See all</Text>
            </Pressable>
          </View>

          {routesLoading ? (
            <View style={[styles.emptyRouteCard, Shadow.card]}>
              <GoTogetherLoader
                variant="inline"
                icon={vehicleMode === 'bike' ? 'bike' : 'car'}
                label="Finding live routes..."
              />
            </View>
          ) : routesError ? (
            <ErrorStateCard
              error={routesError}
              title="Could not load live routes"
              onRetry={() => {
                setRoutesLoading(true);
                setRoutesError(null);
                getActiveRoutesSummary(6)
                  .then((list) => setActiveRoutes(list))
                  .catch((err) => {
                    logError('Explore.activeRoutes.retry', err);
                    setRoutesError(err);
                  })
                  .finally(() => setRoutesLoading(false));
              }}
            />
          ) : activeRoutes.length === 0 ? (
            <View style={[styles.emptyRouteCard, Shadow.card]}>
              <View style={styles.emptyIconWrap}>
                <MaterialIcons name="route" size={22} color={Palette.primary} />
              </View>
              <Text style={styles.emptyRouteTitle}>No live rides published yet</Text>
              <Text style={styles.emptyRouteDesc}>
                Once poolers publish car or bike rides, active routes will appear here
                automatically.
              </Text>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.routesScroll}>
              {activeRoutes.map((route) => {
                const routeKeyId = `${route.originCity}-${route.destinationCity}`;
                const useUploadedPhoto =
                  Boolean(route.photoURL) && !failedRoutePhotos.has(routeKeyId);
                return (
                <Pressable
                  key={routeKeyId}
                  onPress={() => handleSelectPopularRoute(route)}
                  style={[styles.routeCard, Shadow.card]}>
                  <View style={styles.routeImageWrap}>
                    <Image
                      source={
                        useUploadedPhoto
                          ? { uri: route.photoURL! }
                          : route.hasBike && !route.hasCar
                            ? require('@/assets/images/vehicle-bike.jpg')
                            : require('@/assets/images/vehicle-car.jpg')
                      }
                      onError={() => {
                        if (useUploadedPhoto) {
                          setFailedRoutePhotos((prev) => {
                            const next = new Set(prev);
                            next.add(routeKeyId);
                            return next;
                          });
                        }
                      }}
                      style={styles.routeImage}
                      resizeMode="cover"
                    />
                    {route.distanceKm ? (
                      <View style={styles.distanceBadge}>
                        <Text style={styles.distanceText}>{Math.round(route.distanceKm)} km</Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.routeCardBody}>
                    <Text style={styles.routeCardTitle} numberOfLines={1}>
                      {route.originCity} → {route.destinationCity}
                    </Text>
                    <View style={styles.routeCardMeta}>
                      <Text style={styles.routeCardSub}>
                        {route.hasCar && route.hasBike
                          ? 'Car & Bike Pool'
                          : route.hasBike
                            ? 'Bike Pool'
                            : 'Car Pool'}
                      </Text>
                      <Text style={styles.routeCardPrice}>
                        From ₹{route.minPrice.toLocaleString('en-IN')}
                      </Text>
                    </View>
                  </View>
                </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>

        {/* Bike Pool Highlight Card */}
        <Pressable
          onPress={handleBikeHighlight}
          style={[styles.bikeHighlight, Shadow.card]}>
          <Image
            source={require('@/assets/images/vehicle-bike.jpg')}
            style={styles.bikeImage}
            resizeMode="cover"
          />
          <View style={styles.bikeContent}>
            <View style={styles.bikeTitleRow}>
              <Text style={styles.bikeTitle} numberOfLines={1}>
                Bike Pool • 1 Pillion
              </Text>
              <View style={styles.bikeBadge}>
                <Text style={styles.bikeBadgeText}>2 km+</Text>
              </View>
            </View>
            <Text style={styles.bikeDesc}>
              Skip traffic on city &amp; highway trips with verified riders and helmet included.
            </Text>
          </View>
        </Pressable>
      </IosScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.surface,
  },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.navClearance,
    gap: Spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
  },
  headerText: {
    flex: 1,
  },
  greeting: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.onSurfaceVariant,
  },
  heading: {
    fontFamily: FontFamily.bold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.2,
    color: Palette.onSurface,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Palette.error,
    borderWidth: 1.5,
    borderColor: Palette.surfaceCard,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  avatarFallback: {
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.onPrimaryContainer,
  },
  modeToggle: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: Spacing.sm,
    borderRadius: Radius.full,
  },
  modeTabActive: {
    backgroundColor: Palette.surfaceCard,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 1,
  },
  modeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  modeTextActive: {
    color: Palette.onSurface,
  },
  searchCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  routeBox: {
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    overflow: 'hidden',
  },
  routeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
  routeDivider: {
    height: 1,
    backgroundColor: Palette.outlineVariant,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  routeField: {
    flex: 1,
    minWidth: 0,
  },
  fieldLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.onSurfaceVariant,
  },
  fieldValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    lineHeight: 20,
    color: Palette.onSurface,
  },
  fieldPlaceholder: {
    fontFamily: FontFamily.regular,
    color: Palette.onSurfaceVariant,
  },
  distanceBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.md,
    backgroundColor: Palette.primaryContainer,
  },
  distanceBarWarn: {
    backgroundColor: Palette.errorContainer,
  },
  distanceBarText: {
    flex: 1,
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onPrimaryContainer,
  },
  distanceBarTextWarn: {
    color: Palette.onErrorContainer,
  },
  metaGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  metaPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  metaTextCol: {
    flex: 1,
  },
  metaValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    lineHeight: 20,
    color: Palette.onSurface,
  },
  section: {
    gap: Spacing.md,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 17,
    lineHeight: 24,
    color: Palette.onSurface,
  },
  seeAll: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.primary,
  },
  routeAlertPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  routeAlertText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: Palette.onPrimaryContainer,
  },
  routesScroll: {
    gap: Spacing.md,
    paddingRight: Spacing.pageX,
  },
  routeCard: {
    width: 228,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    overflow: 'hidden',
  },
  routeImageWrap: {
    height: 112,
    position: 'relative',
  },
  routeImage: {
    width: '100%',
    height: '100%',
  },
  distanceBadge: {
    position: 'absolute',
    top: Spacing.sm,
    left: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceCard,
  },
  distanceText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.onSurface,
  },
  routeCardBody: {
    padding: Spacing.md,
    gap: 4,
  },
  routeCardTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.onSurface,
  },
  routeCardMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  routeCardSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  routeCardPrice: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.primary,
  },
  emptyRouteCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  emptyIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyRouteTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.onSurface,
  },
  emptyRouteDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 18,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  bikeHighlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  bikeImage: {
    width: 64,
    height: 64,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  bikeContent: {
    flex: 1,
    gap: 4,
  },
  bikeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  bikeTitle: {
    flex: 1,
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.onSurface,
  },
  bikeBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Palette.amberContainer,
  },
  bikeBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.onAmberContainer,
  },
  bikeDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.onSurfaceVariant,
  },
});
