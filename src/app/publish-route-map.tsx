import { MaterialIcons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RouteMapView } from '@/components/ui/RouteMapView';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { usePublish } from '@/providers/PublishProvider';
import { safeBack } from '@/utils/navigation';

function formatDuration(minutes: number): string {
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export default function PublishRouteMapScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const {
    selectedVehicle,
    originPoint,
    destinationPoint,
    routeOptions,
    selectedRouteId,
    setSelectedRouteId,
  } = usePublish();

  const isBike = selectedVehicle?.type === 'bike';
  const activeRoute =
    routeOptions.find((r) => r.id === selectedRouteId) ?? routeOptions[0] ?? null;

  return (
    <View style={styles.root}>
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

      <SafeAreaView style={styles.topOverlay} edges={['top']} pointerEvents="box-none">
        <View style={styles.topBar}>
          <Pressable
            onPress={() => safeBack('/publish-step-1')}
            accessibilityLabel="Back to route step"
            style={[styles.circleBtn, Shadow.card]}>
            <MaterialIcons name="arrow-back" size={20} color={Palette.onSurface} />
          </Pressable>
          <View style={[styles.routePill, Shadow.card]}>
            <View style={[styles.dot, { backgroundColor: isBike ? Palette.amberBike : Palette.primary }]} />
            <Text style={styles.routePillText} numberOfLines={1}>
              {originPoint && destinationPoint
                ? `${originPoint.city} → ${destinationPoint.city}`
                : 'Route Preview'}
            </Text>
          </View>
          <View style={styles.spacer} />
        </View>
      </SafeAreaView>

      <SafeAreaView style={styles.bottomOverlay} edges={['bottom']}>
        <View style={[styles.sheet, Shadow.nav]}>
          <View style={styles.sheetTop}>
            <View style={styles.sheetInfo}>
              <Text style={styles.routeTitle}>
                {activeRoute?.label || 'Tap a route line to select'}
              </Text>
              <Text style={styles.routeMeta}>
                {activeRoute
                  ? `${activeRoute.distanceKm} km • ${formatDuration(activeRoute.durationMin)}`
                  : 'OpenStreetMap live road routing'}
              </Text>
            </View>
            {activeRoute ? (
              <View style={styles.selectedPill}>
                <Text style={styles.selectedText}>Selected</Text>
              </View>
            ) : null}
          </View>

          <PrimaryButton label="Confirm Route" onPress={() => safeBack('/publish-step-1')} />
        </View>
      </SafeAreaView>
    </View>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  root: { flex: 1, backgroundColor: Palette.surfaceMuted },
  topOverlay: { position: 'absolute', top: 0, left: 0, right: 0 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.sm,
    gap: Spacing.sm,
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
  routePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    maxWidth: '68%',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  routePillText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurface },
  spacer: { width: 40 },
  bottomOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: Palette.surfaceCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
  },
  sheet: { padding: Spacing.lg, gap: Spacing.md },
  sheetTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  sheetInfo: { flex: 1, gap: 2 },
  routeTitle: { fontFamily: FontFamily.semiBold, fontSize: 17, color: Palette.onSurface },
  routeMeta: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant },
  selectedPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  selectedText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onPrimaryContainer },
});
