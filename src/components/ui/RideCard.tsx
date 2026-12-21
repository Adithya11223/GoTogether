import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import React, { useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { Ride } from '@/types/models';
import type { RideMatchResult } from '@/utils/ride-matching';

interface RideCardProps {
  ride: Ride;
  match?: RideMatchResult;
  matchScore?: number;
  showMatchBadge?: boolean;
  liveDriverRating?: number | null;
  liveDriverRatingCount?: number;
  onPress: () => void;
  onLongPress?: () => void;
}

function formatDuration(minutes?: number): string {
  if (!minutes || minutes <= 0) return 'Direct';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function RideCard({
  ride,
  match,
  matchScore,
  showMatchBadge,
  liveDriverRating,
  liveDriverRatingCount,
  onPress,
  onLongPress,
}: RideCardProps) {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const [coverFailed, setCoverFailed] = useState(false);
  const isBike = ride.vehicleType === 'bike';
  const isCorridorMatch = Boolean(match && match.matchType !== 'exact');
  const displayPrice = isCorridorMatch && match ? match.suggestedFare : ride.pricePerSeat;
  const departureLabel = format(
    new Date(isCorridorMatch && match?.estimatedPickupTime ? match.estimatedPickupTime : ride.departureTime),
    'hh:mm a'
  );
  const arrivalLabel =
    isCorridorMatch && match?.estimatedDropTime
      ? format(new Date(match.estimatedDropTime), 'hh:mm a')
      : ride.estimatedArrivalTime
        ? format(new Date(ride.estimatedArrivalTime), 'hh:mm a')
        : 'Est.';
  const helmetIncluded = Boolean(
    ride.preferences?.helmetProvided || ride.vehicleSnapshot.extraHelmetProvided
  );
  const effectiveRating =
    liveDriverRating !== undefined ? liveDriverRating : ride.driverSnapshot.rating;
  const ratingLabel =
    effectiveRating !== null && effectiveRating !== undefined
      ? liveDriverRatingCount && liveDriverRatingCount > 0
        ? `${effectiveRating.toFixed(1)} ★ (${liveDriverRatingCount})`
        : `${effectiveRating.toFixed(1)} ★`
      : 'New';
  const vehicleLine = [
    ratingLabel,
    `${ride.vehicleSnapshot.make} ${ride.vehicleSnapshot.model}`.trim(),
    isBike && helmetIncluded ? 'Helmet' : null,
  ]
    .filter(Boolean)
    .join(' • ');

  const availableCount =
    match?.availableSeatsForSegment !== undefined
      ? match.availableSeatsForSegment
      : ride.availableSeats;

  const seatsLabel = isBike
    ? '1 pillion'
    : `${availableCount} ${availableCount === 1 ? 'seat' : 'seats'} left`;

  const metaLine = [
    ride.estimatedDistanceKm
      ? `${Math.round(isCorridorMatch && match?.matchedSegmentKm ? match.matchedSegmentKm : ride.estimatedDistanceKm)} km`
      : null,
    ride.instantBooking ? 'Instant' : null,
  ]
    .filter(Boolean)
    .join(' • ');

  const matchPillText =
    showMatchBadge && match
      ? [
          match.matchLabel,
          match.detourMinutes !== undefined && match.detourMinutes > 0
            ? `+${match.detourMinutes} min detour`
            : match.pickupDetourKm > 0.3
              ? `+${match.pickupDetourKm.toFixed(1)} km pickup`
              : null,
          matchScore !== undefined ? `${matchScore}% match` : null,
        ]
          .filter(Boolean)
          .join(' • ')
      : null;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={320}
      accessibilityRole="button"
      style={({ pressed }) => [styles.card, Shadow.card, pressed && styles.pressed]}>
      {/* Real uploaded vehicle photo, falling back to default car/bike preview */}
      <View style={styles.coverWrap}>
        <Image
          source={
            ride.vehicleSnapshot.photoURL && !coverFailed
              ? { uri: ride.vehicleSnapshot.photoURL }
              : isBike
                ? require('@/assets/images/vehicle-bike.jpg')
                : require('@/assets/images/vehicle-car.jpg')
          }
          onError={() => setCoverFailed(true)}
          style={styles.coverImg}
          resizeMode="cover"
        />
      </View>

      {/* Top Mode Badge + Price */}
      <View style={styles.topRow}>
        <View style={styles.badgeGroup}>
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
          {metaLine ? <Text style={styles.metaText}>{metaLine}</Text> : null}
        </View>
        <Text style={styles.price}>
          {ride.currency === 'INR' ? '₹' : `${ride.currency} `}
          {displayPrice.toLocaleString('en-IN')}
        </Text>
      </View>

      {matchPillText ? (
        <View style={styles.matchPill}>
          <MaterialIcons name="route" size={13} color={Palette.onPrimaryContainer} />
          <Text style={styles.matchPillText} numberOfLines={1}>
            {matchPillText}
          </Text>
        </View>
      ) : null}

      {/* Timeline */}
      <View style={styles.timelineRow}>
        <View style={styles.stopCol}>
          <Text style={styles.time}>{departureLabel}</Text>
          <Text style={styles.place} numberOfLines={1}>
            {ride.origin.name || ride.origin.city}
          </Text>
        </View>

        <View style={styles.lineWrap}>
          <View style={[styles.dot, isBike ? styles.dotAmber : styles.dotPrimary]} />
          <View style={styles.line} />
          <Text style={styles.duration}>{formatDuration(ride.estimatedDurationMin)}</Text>
          <View style={styles.line} />
          <View style={[styles.dot, isBike ? styles.dotAmber : styles.dotMint]} />
        </View>

        <View style={[styles.stopCol, styles.stopColRight]}>
          <Text style={styles.time}>{arrivalLabel}</Text>
          <Text style={styles.place} numberOfLines={1}>
            {ride.destination.name || ride.destination.city}
          </Text>
        </View>
      </View>

      {ride.routeSummary ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: Spacing.sm,
            paddingVertical: 5,
            borderRadius: Radius.full,
            backgroundColor: Palette.surfaceMuted,
            alignSelf: 'flex-start',
            maxWidth: '100%',
          }}>
          <MaterialIcons
            name="alt-route"
            size={13}
            color={isBike ? Palette.amberBike : Palette.primary}
          />
          <Text
            style={{
              fontFamily: FontFamily.semiBold,
              fontSize: 11,
              color: Palette.onSurfaceVariant,
              flexShrink: 1,
            }}
            numberOfLines={1}>
            Via {ride.routeSummary} • Tap to view map
          </Text>
        </View>
      ) : null}

      {/* Driver Footer */}
      <View style={styles.footer}>
        <View style={styles.driverRow}>
          <Avatar
            uid={ride.driverId}
            uri={ride.driverSnapshot.photoURL}
            name={ride.driverSnapshot.fullName}
            size={40}
          />
          <View style={styles.driverInfo}>
            <View style={styles.nameRow}>
              <Text style={styles.driverName} numberOfLines={1}>
                {ride.driverSnapshot.fullName}
              </Text>
              {ride.driverSnapshot.isVerified ? (
                <MaterialIcons name="verified-user" size={16} color={Palette.primary} />
              ) : null}
            </View>
            <Text style={styles.vehicleText} numberOfLines={1}>
              {vehicleLine}
            </Text>
          </View>
        </View>

        <Text style={[styles.seatsText, isBike ? styles.seatsAmber : styles.seatsGreen]}>
          {seatsLabel}
        </Text>
      </View>
    </Pressable>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  pressed: {
    borderColor: Palette.primary,
    transform: [{ scale: 0.99 }],
  },
  coverWrap: {
    width: '100%',
    height: 128,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    backgroundColor: Palette.surfaceMuted,
  },
  coverImg: {
    width: '100%',
    height: '100%',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  badgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexShrink: 1,
  },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  carBadge: {
    backgroundColor: Palette.primaryContainer,
  },
  bikeBadge: {
    backgroundColor: Palette.amberBike,
  },
  modeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    lineHeight: 14,
  },
  carText: {
    color: Palette.onPrimaryContainer,
  },
  bikeText: {
    color: Palette.onAmberBike,
  },
  matchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  matchPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    lineHeight: 14,
    color: Palette.onPrimaryContainer,
  },
  metaText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.onSurfaceVariant,
  },
  price: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    lineHeight: 26,
    color: Palette.primary,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  stopCol: {
    maxWidth: 112,
  },
  stopColRight: {
    alignItems: 'flex-end',
  },
  time: {
    fontFamily: FontFamily.semiBold,
    fontSize: 16,
    lineHeight: 22,
    color: Palette.onSurface,
  },
  place: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.onSurfaceVariant,
  },
  lineWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotPrimary: {
    backgroundColor: Palette.primary,
  },
  dotMint: {
    backgroundColor: Palette.mintHighlight,
  },
  dotAmber: {
    backgroundColor: Palette.amberBike,
  },
  line: {
    flex: 1,
    height: 1,
    backgroundColor: Palette.outline,
  },
  duration: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    lineHeight: 14,
    color: Palette.onSurfaceVariant,
  },
  footer: {
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  driverRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minWidth: 0,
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
  avatarInitials: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: Palette.onPrimaryContainer,
  },
  driverInfo: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  driverName: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    lineHeight: 20,
    color: Palette.onSurface,
    flexShrink: 1,
  },
  vehicleText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.onSurfaceVariant,
  },
  seatsText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    lineHeight: 16,
  },
  seatsGreen: {
    color: Palette.success,
  },
  seatsAmber: {
    color: Palette.warning,
  },
});
