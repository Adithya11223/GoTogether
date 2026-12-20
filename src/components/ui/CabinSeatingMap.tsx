import { MaterialIcons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Avatar } from '@/components/ui/Avatar';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import type { Booking, Ride } from '@/types/models';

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
          { id: 'Driver', label: 'Host', isDriver: true },
          { id: 'A1', label: 'A1' },
        ]
      : [
          { id: 'A1', label: 'A1' },
          { id: 'Driver', label: 'Host', isDriver: true },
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
        { id: 'B1', label: seatStyle === 'captain' ? 'B1 • Cap' : 'B1' },
        { id: 'B2', label: seatStyle === 'captain' ? 'B2 • Cap' : 'B2' },
      ],
      [
        { id: 'C1', label: 'C1' },
        { id: 'C2', label: 'C2' },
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

function firstName(fullName?: string): string {
  const clean = (fullName || '').trim();
  if (!clean) return 'Guest';
  return clean.split(/\s+/)[0];
}

interface CabinSeatingMapProps {
  ride: Ride;
  bookings: Booking[];
  hostUid?: string;
  hostName: string;
  hostPhotoURL?: string;
  onSelectPassenger?: (passengerId: string) => void;
}

/**
 * Visual seating chart for the Pooler/Host inside Manage Ride & Trip Summary.
 * Shows exactly which confirmed/completed passenger sits in each seat (`A1`, `B1`, etc.).
 */
export function CabinSeatingMap({
  ride,
  bookings,
  hostUid,
  hostName,
  hostPhotoURL,
  onSelectPassenger,
}: CabinSeatingMapProps) {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const isBike = ride.vehicleType === 'bike';

  const activeBookings = useMemo(
    () => bookings.filter((b) => b.status === 'confirmed' || b.status === 'completed'),
    [bookings]
  );

  // Map seatId -> booking occupant
  const seatOccupant = useMemo(() => {
    const map = new Map<string, Booking>();
    for (const b of activeBookings) {
      if (b.seatLabels && b.seatLabels.length > 0) {
        for (const s of b.seatLabels) {
          map.set(s, b);
        }
      }
    }
    return map;
  }, [activeBookings]);

  const capacity = ride.totalSeatingCapacity ?? Math.max(5, ride.totalSeats + 1);
  const seatStyle = ride.seatStyle ?? (capacity === 6 ? 'captain' : 'bench');
  const drivingSide = ride.drivingSide ?? 'rhd';
  const rows = useMemo(
    () => buildCabinRows(capacity, seatStyle, drivingSide),
    [capacity, seatStyle, drivingSide]
  );

  if (isBike) {
    const pillion = activeBookings[0];
    return (
      <View style={[styles.card, Shadow.card]}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Seating Chart</Text>
          <View style={styles.pill}>
            <Text style={styles.pillText}>{pillion ? '1/1 Filled' : 'Open'}</Text>
          </View>
        </View>
        <View style={styles.bikeRow}>
          <View style={[styles.seatCard, styles.hostSeat]}>
            <Avatar uid={hostUid || ride.driverId} uri={hostPhotoURL} name={hostName} size={32} />
            <Text style={styles.hostCode}>Rider</Text>
            <Text style={styles.hostSub} numberOfLines={1}>
              You
            </Text>
          </View>
          <MaterialIcons name="arrow-forward" size={18} color={Palette.onSurfaceVariant} />
          {pillion ? (
            <Pressable
              onPress={() => onSelectPassenger?.(pillion.passengerId)}
              style={[styles.seatCard, styles.takenSeat]}>
              <Avatar
                uid={pillion.passengerId}
                uri={pillion.passengerSnapshot.photoURL}
                name={pillion.passengerSnapshot.fullName}
                size={32}
              />
              <Text style={styles.seatCode}>Pillion</Text>
              <Text style={styles.occupantName} numberOfLines={1}>
                {firstName(pillion.passengerSnapshot.fullName)}
              </Text>
            </Pressable>
          ) : (
            <View style={[styles.seatCard, styles.openSeat]}>
              <MaterialIcons name="event-seat" size={22} color={Palette.onSurfaceVariant} />
              <Text style={styles.openCode}>Pillion</Text>
              <Text style={styles.openSub}>Open</Text>
            </View>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.card, Shadow.card]}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Seating Chart</Text>
        <View style={styles.pill}>
          <Text style={styles.pillText}>
            {ride.totalSeats - ride.availableSeats}/{ride.totalSeats} Booked
          </Text>
        </View>
      </View>

      <View style={styles.cabin}>
        <View style={styles.frontBar}>
          <Text style={styles.frontText}>FRONT • {drivingSide === 'lhd' ? 'LHD' : 'RHD'}</Text>
        </View>

        {rows.map((row, rIdx) => (
          <View key={`row-${rIdx}`} style={styles.seatRow}>
            {row.map((seat) => {
              if (seat.isDriver) {
                return (
                  <View key={seat.id} style={[styles.seatCard, styles.hostSeat]}>
                    <Avatar uid={hostUid || ride.driverId} uri={hostPhotoURL} name={hostName} size={28} />
                    <Text style={styles.hostCode}>Host</Text>
                    <Text style={styles.hostSub} numberOfLines={1}>
                      You
                    </Text>
                  </View>
                );
              }

              const occupant = seatOccupant.get(seat.id);
              const isLockedFallback = !occupant && (ride.bookedSeatIds ?? []).includes(seat.id);

              if (occupant) {
                return (
                  <Pressable
                    key={seat.id}
                    onPress={() => onSelectPassenger?.(occupant.passengerId)}
                    style={[styles.seatCard, styles.takenSeat]}>
                    <View style={styles.avatarWrap}>
                      <Avatar
                        uid={occupant.passengerId}
                        uri={occupant.passengerSnapshot.photoURL}
                        name={occupant.passengerSnapshot.fullName}
                        size={28}
                      />
                      {occupant.boardingVerifiedAt ? (
                        <View style={styles.boardedDot} />
                      ) : null}
                    </View>
                    <Text style={styles.seatCode}>{seat.id}</Text>
                    <Text style={styles.occupantName} numberOfLines={1}>
                      {firstName(occupant.passengerSnapshot.fullName)}
                    </Text>
                  </Pressable>
                );
              }

              if (isLockedFallback) {
                return (
                  <View key={seat.id} style={[styles.seatCard, styles.takenSeat]}>
                    <MaterialIcons name="lock" size={18} color={Palette.primary} />
                    <Text style={styles.seatCode}>{seat.id}</Text>
                    <Text style={styles.occupantName}>Booked</Text>
                  </View>
                );
              }

              return (
                <View key={seat.id} style={[styles.seatCard, styles.openSeat]}>
                  <MaterialIcons name="event-seat" size={18} color={Palette.onSurfaceVariant} />
                  <Text style={styles.openCode}>{seat.label}</Text>
                  <Text style={styles.openSub}>Open</Text>
                </View>
              );
            })}
          </View>
        ))}
      </View>

      <Text style={styles.hint}>
        Tap any occupied seat to view that passenger&apos;s profile. Green dot = OTP boarded.
      </Text>
    </View>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  title: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  pill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  pillText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  cabin: {
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  frontBar: {
    alignItems: 'center',
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  frontText: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    letterSpacing: 1,
    color: Palette.onSurfaceVariant,
  },
  seatRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  bikeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  seatCard: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    paddingHorizontal: 4,
    borderRadius: Radius.md,
    gap: 2,
    minHeight: 78,
  },
  hostSeat: {
    backgroundColor: Palette.primary,
  },
  hostCode: {
    fontFamily: FontFamily.bold,
    fontSize: 10,
    color: Palette.onPrimary,
  },
  hostSub: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Palette.onPrimary,
  },
  takenSeat: {
    backgroundColor: Palette.primaryContainer,
    borderWidth: 1.5,
    borderColor: Palette.primary,
  },
  avatarWrap: { position: 'relative' },
  boardedDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Palette.success,
    borderWidth: 1.5,
    borderColor: Palette.surfaceCard,
  },
  seatCode: {
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 10,
    color: Palette.onPrimaryContainer,
  },
  occupantName: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    color: Palette.onSurface,
  },
  openSeat: {
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    borderStyle: 'dashed',
  },
  openCode: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: Palette.onSurfaceVariant,
  },
  openSub: {
    fontFamily: FontFamily.regular,
    fontSize: 10,
    color: Palette.onSurfaceVariant,
  },
  hint: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
});
