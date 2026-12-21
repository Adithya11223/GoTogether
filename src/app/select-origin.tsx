import { MaterialIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { usePublish } from '@/providers/PublishProvider';
import { useSearch } from '@/providers/SearchProvider';
import { isGoogleMapsConfigured, searchPlaces } from '@/services/location-search';
import { ensurePermission } from '@/services/permissions';
import { LocationPoint } from '@/types/models';
import { computeGeohash } from '@/utils/ride-matching';

export default function SelectOriginScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { field, target } = useLocalSearchParams<{
    field?: 'origin' | 'destination';
    target?: 'search' | 'publish';
  }>();
  const isDestination = field === 'destination';
  const isPublish = target === 'publish';

  const {
    origin,
    destination,
    originPoint,
    destinationPoint,
    recentLocations,
    setOrigin,
    setDestination,
    setOriginPoint,
    setDestinationPoint,
  } = useSearch();
  const publish = usePublish();

  const initialPoint = isPublish
    ? isDestination
      ? publish.destinationPoint
      : publish.originPoint
    : isDestination
      ? destinationPoint
      : originPoint;

  const [query, setQuery] = useState(
    isPublish
      ? initialPoint?.name || initialPoint?.city || ''
      : isDestination
        ? destination
        : origin
  );
  const [selectedPoint, setSelectedPoint] = useState<LocationPoint | null>(initialPoint);
  const [suggestions, setSuggestions] = useState<LocationPoint[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [gpsSubtitle, setGpsSubtitle] = useState('Detect your exact GPS location');
  const [gpsSelected, setGpsSelected] = useState(false);
  const [gpsBias, setGpsBias] = useState<{ latitude: number; longitude: number } | undefined>(
    undefined
  );

  // Quietly grab last known GPS position (if already granted) to bias nearby place search
  useEffect(() => {
    let active = true;
    Location.getLastKnownPositionAsync()
      .then((pos) => {
        if (active && pos?.coords) {
          setGpsBias({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Debounced live autocomplete biased to user's real GPS position
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSearching(true);
      setSearchError(null);
      try {
        const results = await searchPlaces(trimmed, controller.signal, gpsBias);
        if (!controller.signal.aborted) {
          setSuggestions(results);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setSearchError('Could not fetch live suggestions. Check your internet connection.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, gpsBias]);

  const handleUseCurrentLocation = async () => {
    setIsLocating(true);
    try {
      const allowed = await ensurePermission('location');
      if (!allowed) {
        return;
      }

      // High-accuracy GPS lock first; graceful fallback to Balanced if indoors/slow
      let position: Location.LocationObject;
      try {
        position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
      } catch {
        position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
      }
      setGpsBias({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });

      const [place] = await Location.reverseGeocodeAsync({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      });

      const city = place?.city || place?.subregion || place?.region || 'Current Location';
      const streetPart = [place?.streetNumber, place?.street].filter(Boolean).join(' ').trim();
      const landmark = place?.name && place.name !== streetPart ? place.name : '';
      const area = place?.district || place?.subregion || '';

      const name =
        [streetPart || landmark || area, city]
          .filter(Boolean)
          .filter((v, i, a) => a.indexOf(v) === i)
          .join(', ') || city;

      const address = [landmark, streetPart, area, city, place?.region, place?.postalCode]
        .filter(Boolean)
        .filter((v, i, a) => a.indexOf(v) === i)
        .join(', ');

      const accuracyMeters =
        typeof position.coords.accuracy === 'number'
          ? ` (±${Math.round(position.coords.accuracy)} m)`
          : '';

      const point: LocationPoint = {
        name,
        city,
        address: address || name,
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        geohash: computeGeohash(position.coords.latitude, position.coords.longitude),
      };

      setQuery(name);
      setSelectedPoint(point);
      setGpsSubtitle(`Exact GPS${accuracyMeters} • ${name}`);
      setGpsSelected(true);
    } catch (error) {
      Alert.alert(
        'Location unavailable',
        error instanceof Error ? error.message : 'Could not fetch your current location.'
      );
    } finally {
      setIsLocating(false);
    }
  };

  const applySelection = (point: LocationPoint) => {
    if (isPublish) {
      if (isDestination) {
        publish.setDestinationPoint(point);
      } else {
        publish.setOriginPoint(point);
      }
      router.back();
      return;
    }
    if (isDestination) {
      setDestinationPoint(point);
    } else {
      setOriginPoint(point);
    }
    router.back();
  };

  const handleConfirm = () => {
    if (selectedPoint) {
      applySelection(selectedPoint);
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) {
      Alert.alert(
        isDestination ? 'Select destination' : 'Select pickup point',
        'Search and pick a location from the list for accurate route matching.'
      );
      return;
    }
    if (suggestions.length > 0) {
      applySelection(suggestions[0]);
      return;
    }
    if (isDestination) {
      setDestination(trimmed);
    } else {
      setOrigin(trimmed);
    }
    router.back();
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title={isDestination ? 'Going To' : 'Leaving From'}
        subtitle={
          isGoogleMapsConfigured ? 'Powered by Google Places' : 'Free OpenStreetMap search'
        }
        rightElement={
          <View style={styles.minBadge}>
            <Text style={styles.minBadgeText}>Min 2 km</Text>
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Search Input Card */}
        <View style={[styles.searchCard, Shadow.card]}>
          <View style={styles.inputWrap}>
            <MaterialIcons
              name={isDestination ? 'place' : 'trip-origin'}
              size={20}
              color={isDestination ? Palette.mintHighlight : Palette.primary}
            />
            <TextInput
              value={query}
              onChangeText={(text) => {
                setQuery(text);
                setSelectedPoint(null);
                setGpsSelected(false);
                if (text.trim().length < 2) {
                  setSuggestions([]);
                  setSearchError(null);
                  setIsSearching(false);
                }
              }}
              placeholder={
                isDestination
                  ? 'Search city, village, mandal, or landmark'
                  : 'Search city, village, mandal, or PIN code'
              }
              placeholderTextColor={Palette.onSurfaceVariant}
              autoFocus
              style={styles.input}
            />
            {isSearching ? (
              <ActivityIndicator size="small" color={Palette.primary} />
            ) : query ? (
              <Pressable
                onPress={() => {
                  setQuery('');
                  setSelectedPoint(null);
                  setSuggestions([]);
                  setSearchError(null);
                  setIsSearching(false);
                }}
                accessibilityLabel="Clear search">
                <MaterialIcons name="close" size={18} color={Palette.onSurfaceVariant} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Use Current Location */}
        {!isDestination ? (
          <Pressable
            onPress={handleUseCurrentLocation}
            disabled={isLocating}
            style={[styles.gpsCard, Shadow.card]}>
            <View style={styles.gpsLeft}>
              <View style={styles.gpsIcon}>
                {isLocating ? (
                  <ActivityIndicator size="small" color={Palette.onPrimary} />
                ) : (
                  <MaterialIcons name="my-location" size={20} color={Palette.onPrimary} />
                )}
              </View>
              <View style={styles.gpsText}>
                <Text style={styles.gpsTitle}>Use Current Location</Text>
                <Text style={styles.gpsSub} numberOfLines={1}>
                  {gpsSubtitle}
                </Text>
              </View>
            </View>
            <View style={[styles.gpsBadge, gpsSelected && styles.gpsBadgeSelected]}>
              <Text style={[styles.gpsBadgeText, gpsSelected && styles.gpsBadgeTextSelected]}>
                {gpsSelected ? 'Selected' : 'Detect'}
              </Text>
            </View>
          </Pressable>
        ) : null}

        {/* Live Search Suggestions */}
        {query.trim().length >= 2 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Matching Locations</Text>
            <View style={[styles.listCard, Shadow.card]}>
              {searchError ? (
                <View style={styles.emptyRow}>
                  <Text style={styles.errorText}>{searchError}</Text>
                </View>
              ) : isSearching && suggestions.length === 0 ? (
                <View style={styles.emptyRow}>
                  <ActivityIndicator size="small" color={Palette.primary} />
                  <Text style={styles.listSub}>Searching places...</Text>
                </View>
              ) : suggestions.length === 0 ? (
                <View style={styles.emptyRow}>
                  <Text style={styles.listSub}>
                    No exact match found for &ldquo;{query.trim()}&rdquo;. Try adding a city name.
                  </Text>
                </View>
              ) : (
                suggestions.map((point, idx) => {
                  const isSelected = selectedPoint?.placeId === point.placeId && Boolean(point.placeId);
                  return (
                    <Pressable
                      key={`${point.placeId ?? point.address}-${idx}`}
                      onPress={() => applySelection(point)}
                      style={[styles.listRow, idx > 0 && styles.listBorder]}>
                      <View
                        style={[
                          styles.listIcon,
                          isSelected && { backgroundColor: Palette.primaryContainer },
                        ]}>
                        <MaterialIcons
                          name="place"
                          size={18}
                          color={isSelected ? Palette.onPrimaryContainer : Palette.primary}
                        />
                      </View>
                      <View style={styles.listText}>
                        <Text style={styles.listTitle} numberOfLines={1}>
                          {point.name}
                        </Text>
                        <Text style={styles.listSub} numberOfLines={2}>
                          {point.address}
                        </Text>
                      </View>
                      <MaterialIcons
                        name={isSelected ? 'check-circle' : 'chevron-right'}
                        size={18}
                        color={isSelected ? Palette.primary : Palette.onSurfaceVariant}
                      />
                    </Pressable>
                  );
                })
              )}
            </View>
          </View>
        ) : null}

        {/* Recent Locations (Session-only, zero hardcoded user data) */}
        {recentLocations.length > 0 && query.trim().length < 2 ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Recent Searches</Text>
            <View style={[styles.listCard, Shadow.card]}>
              {recentLocations.map((item, idx) => (
                <Pressable
                  key={`${item.address}-${idx}`}
                  onPress={() => applySelection(item)}
                  style={[styles.listRow, idx > 0 && styles.listBorder]}>
                  <View style={styles.listIcon}>
                    <MaterialIcons name="history" size={18} color={Palette.onSurfaceVariant} />
                  </View>
                  <View style={styles.listText}>
                    <Text style={styles.listTitle} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text style={styles.listSub} numberOfLines={1}>
                      {item.address}
                    </Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={18} color={Palette.onSurfaceVariant} />
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {/* Helpful Tip */}
        {query.trim().length < 2 ? (
          <View style={styles.tipCard}>
            <MaterialIcons name="tips-and-updates" size={18} color={Palette.primary} />
            <Text style={styles.tipText}>
              Type at least 2 letters for any city, village, mandal, hamlet, landmark, or PIN code
              with exact road-level GPS matching.
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton
          label={
            query.trim()
              ? `Confirm ${isDestination ? 'Drop' : 'Pickup'}: ${query.trim()}`
              : `Confirm ${isDestination ? 'Destination' : 'Pickup'}`
          }
          onPress={handleConfirm}
          leftIcon={<MaterialIcons name="check" size={18} color={Palette.onPrimary} />}
        />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.surface,
  },
  minBadge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
  },
  minBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurfaceMuted,
  },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  searchCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    minHeight: 48,
  },
  input: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
    paddingVertical: 10,
  },
  gpsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    backgroundColor: Palette.primaryContainer,
    borderWidth: 1,
    borderColor: Palette.outline,
  },
  gpsLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minWidth: 0,
  },
  gpsIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsText: {
    flex: 1,
    minWidth: 0,
  },
  gpsTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.onPrimaryContainer,
  },
  gpsSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onPrimaryContainer,
    opacity: 0.85,
  },
  gpsBadge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceCard,
  },
  gpsBadgeSelected: {
    backgroundColor: Palette.successContainer,
  },
  gpsBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.primary,
  },
  gpsBadgeTextSelected: {
    color: Palette.onSuccessContainer,
  },
  section: {
    gap: Spacing.sm,
  },
  sectionTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.onSurface,
  },
  listCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
  },
  listBorder: {
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
  },
  listIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listText: {
    flex: 1,
    minWidth: 0,
  },
  listTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.onSurface,
  },
  listSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  emptyRow: {
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.xs,
  },
  errorText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.error,
    textAlign: 'center',
  },
  tipCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.primaryContainer,
  },
  tipText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.onPrimaryContainer,
  },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
