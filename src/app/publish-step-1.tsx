import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useState, useMemo } from 'react';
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

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RouteMapView } from '@/components/ui/RouteMapView';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { usePublish } from '@/providers/PublishProvider';
import { computeAlternativeRoutes } from '@/services/location-search';
import { safeBack } from '@/utils/navigation';
import { meetsMinRideDistance, MIN_RIDE_DISTANCE_KM } from '@/utils/ride-matching';

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export default function PublishStep1Screen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const {
    selectedVehicle,
    originPoint,
    destinationPoint,
    routeOptions,
    selectedRouteId,
    setRouteOptions,
    setSelectedRouteId,
  } = usePublish();

  const [isLoadingRoutes, setIsLoadingRoutes] = useState(false);

  const isBike = selectedVehicle?.type === 'bike';

  useEffect(() => {
    if (!originPoint || !destinationPoint) {
      return;
    }
    let active = true;
    (async () => {
      setIsLoadingRoutes(true);
      try {
        const routes = await computeAlternativeRoutes(originPoint, destinationPoint);
        if (!active) return;
        setRouteOptions(routes);
        setSelectedRouteId(routes[0]?.id ?? null);
      } finally {
        if (active) setIsLoadingRoutes(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [originPoint, destinationPoint, setRouteOptions, setSelectedRouteId]);

  const activeRoute =
    routeOptions.find((r) => r.id === selectedRouteId) ?? routeOptions[0] ?? null;

  const handleNext = () => {
    if (!originPoint || !destinationPoint) {
      Alert.alert('Select route', 'Choose both your pickup and destination locations first.');
      return;
    }
    if (!activeRoute) {
      Alert.alert('Calculating route', 'Wait a moment for your driving route to finish loading.');
      return;
    }
    if (!meetsMinRideDistance(activeRoute.distanceKm)) {
      Alert.alert(
        `Minimum ${MIN_RIDE_DISTANCE_KM} km required`,
        `This route is only ${activeRoute.distanceKm} km. Trips on GoTogether must be at least ${MIN_RIDE_DISTANCE_KM} km.`
      );
      return;
    }
    router.push('/publish-step-2');
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      {/* Interactive OpenStreetMap Canvas */}
      <View style={styles.mapWrap}>
        <RouteMapView
          origin={originPoint}
          destination={destinationPoint}
          routes={routeOptions.map((r) => ({
            id: r.id,
            polyline: r.polyline,
            color: isBike ? Palette.amberBike : Palette.primary,
            label: r.label,
          }))}
          activeRouteId={activeRoute?.id}
          onSelectRoute={setSelectedRouteId}
        />

        {/* Floating Header Overlay */}
        <View style={styles.floatingHeader}>
          <Pressable
            onPress={() => safeBack('/publish-select-vehicle')}
            accessibilityLabel="Back to vehicle selection"
            style={[styles.circleBtn, Shadow.card]}>
            <MaterialIcons name="arrow-back" size={20} color={Palette.onSurface} />
          </Pressable>

          <View style={[styles.stepPill, Shadow.card]}>
            <Text style={styles.stepText}>Step 1 of 2</Text>
            <View style={styles.progressBar}>
              <View style={styles.progressActive} />
              <View style={styles.progressInactive} />
            </View>
          </View>

          <Pressable
            onPress={() => router.push('/publish-route-map')}
            accessibilityLabel="Expand full-screen map"
            style={[styles.circleBtn, Shadow.card]}>
            <MaterialIcons name="open-in-full" size={18} color={Palette.onSurface} />
          </Pressable>
        </View>
      </View>

      {/* Bottom Sheet Form */}
      <ScrollView
        style={styles.sheet}
        contentContainerStyle={styles.sheetContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Choose your route</Text>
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
        </View>

        {/* Origin & Destination Selectors */}
        <View style={[styles.routeBox, Shadow.card]}>
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/select-origin',
                params: { field: 'origin', target: 'publish' },
              })
            }
            style={styles.routeRow}>
            <View style={[styles.dot, { backgroundColor: Palette.primary }]} />
            <View style={styles.routeField}>
              <Text style={styles.fieldLabel}>Leaving from</Text>
              <Text
                style={[styles.fieldValue, !originPoint && styles.fieldPlaceholder]}
                numberOfLines={1}>
                {originPoint?.name || 'Pick starting city or landmark'}
              </Text>
            </View>
            <MaterialIcons name="chevron-right" size={18} color={Palette.onSurfaceVariant} />
          </Pressable>

          <View style={styles.divider} />

          <Pressable
            onPress={() =>
              router.push({
                pathname: '/select-origin',
                params: { field: 'destination', target: 'publish' },
              })
            }
            style={styles.routeRow}>
            <View style={[styles.dot, { backgroundColor: Palette.mintHighlight }]} />
            <View style={styles.routeField}>
              <Text style={styles.fieldLabel}>Going to</Text>
              <Text
                style={[styles.fieldValue, !destinationPoint && styles.fieldPlaceholder]}
                numberOfLines={1}>
                {destinationPoint?.name || 'Pick destination city or landmark'}
              </Text>
            </View>
            <MaterialIcons name="chevron-right" size={18} color={Palette.onSurfaceVariant} />
          </Pressable>
        </View>

        {/* Alternative Routes */}
        {isLoadingRoutes ? (
          <View style={[styles.infoCard, Shadow.card]}>
            <ActivityIndicator color={Palette.primary} />
            <Text style={styles.infoText}>Finding best road routes via OpenStreetMap...</Text>
          </View>
        ) : routeOptions.length > 0 ? (
          <View style={styles.optionsList}>
            <Text style={styles.sectionLabel}>Preference path</Text>
            {routeOptions.map((route) => {
              const selected = route.id === activeRoute?.id;
              const tooShort = !meetsMinRideDistance(route.distanceKm);
              return (
                <Pressable
                  key={route.id}
                  onPress={() => setSelectedRouteId(route.id)}
                  style={[
                    styles.routeOption,
                    Shadow.card,
                    selected && styles.routeOptionActive,
                    tooShort && styles.routeOptionWarn,
                  ]}>
                  <View style={styles.optionLeft}>
                    <View style={styles.optionTagRow}>
                      <Text style={styles.optionLabel} numberOfLines={1}>
                        {route.label}
                      </Text>
                      <View style={styles.tagPill}>
                        <Text style={styles.tagText}>{route.tag}</Text>
                      </View>
                    </View>
                    <Text style={[styles.optionMeta, tooShort && { color: Palette.error }]}>
                      {tooShort
                        ? `${route.distanceKm} km • Below 2 km minimum`
                        : `${route.distanceKm} km • ${formatDuration(route.durationMin)}`}
                    </Text>
                  </View>
                  <MaterialIcons
                    name={selected ? 'check-circle' : 'radio-button-unchecked'}
                    size={22}
                    color={selected ? Palette.primary : Palette.outline}
                  />
                </Pressable>
              );
            })}
          </View>
        ) : (
          <View style={styles.hintCard}>
            <MaterialIcons name="info-outline" size={18} color={Palette.primary} />
            <Text style={styles.hintText}>
              Pick both origin &amp; destination above to preview the exact road path and enable
              en-route passenger matching.
            </Text>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton
          label="Continue to Schedule & Price"
          disabled={!originPoint || !destinationPoint || isLoadingRoutes}
          onPress={handleNext}
          rightIcon={<MaterialIcons name="arrow-forward" size={18} color={Palette.onPrimary} />}
        />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  mapWrap: { height: 320, position: 'relative', backgroundColor: Palette.surfaceMuted },
  floatingHeader: {
    position: 'absolute',
    top: Spacing.md,
    left: Spacing.pageX,
    right: Spacing.pageX,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  stepText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurface },
  progressBar: { flexDirection: 'row', gap: 4 },
  progressActive: { width: 18, height: 6, borderRadius: 3, backgroundColor: Palette.primary },
  progressInactive: { width: 10, height: 6, borderRadius: 3, backgroundColor: Palette.outline },
  sheet: { flex: 1, marginTop: -20, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: Palette.surface },
  sheetContent: { paddingHorizontal: Spacing.pageX, paddingTop: Spacing.lg, paddingBottom: Spacing.xl, gap: Spacing.md },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  title: { fontFamily: FontFamily.bold, fontSize: 20, color: Palette.onSurface },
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
  routeBox: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    overflow: 'hidden',
  },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md },
  divider: { height: 1, backgroundColor: Palette.outlineVariant },
  dot: { width: 10, height: 10, borderRadius: 5 },
  routeField: { flex: 1, minWidth: 0 },
  fieldLabel: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  fieldValue: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  fieldPlaceholder: { fontFamily: FontFamily.regular, color: Palette.onSurfaceVariant },
  optionsList: { gap: Spacing.sm },
  sectionLabel: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurface },
  routeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  routeOptionActive: { borderWidth: 2, borderColor: Palette.primary },
  routeOptionWarn: { borderColor: Palette.error },
  optionLeft: { flex: 1, gap: 4, minWidth: 0 },
  optionTagRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  optionLabel: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface, flexShrink: 1 },
  tagPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  tagText: { fontFamily: FontFamily.semiBold, fontSize: 10, color: Palette.onPrimaryContainer },
  optionMeta: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  infoText: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant },
  hintCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    backgroundColor: Palette.primaryContainer,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  hintText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 17, color: Palette.onPrimaryContainer },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
