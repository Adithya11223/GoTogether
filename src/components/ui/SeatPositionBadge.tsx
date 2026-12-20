import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { AppPalette, FontFamily, Radius } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { describeSeatPositions, SeatLayoutOptions } from '@/utils/seating';

interface SeatPositionBadgeProps extends SeatLayoutOptions {
  seatLabels?: string[];
  perspective?: 'driver' | 'passenger';
  /** Optional prefix such as "Your seat:" in passenger views. */
  prefix?: string;
}

/**
 * Compact visual seat indicator with a tiny top-down cabin diagram and plain-English label
 * (e.g. "Front • Beside you", "Back • Left", "Middle • Right", "Pillion • Behind you")
 * so drivers and passengers instantly know where someone is sitting without decoding B1/B2/B3.
 */
export function SeatPositionBadge({
  seatLabels,
  vehicleType,
  totalSeatingCapacity,
  seatStyle,
  drivingSide,
  perspective = 'driver',
  prefix,
}: SeatPositionBadgeProps) {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const info = useMemo(
    () =>
      describeSeatPositions(
        seatLabels,
        { vehicleType, totalSeatingCapacity, seatStyle, drivingSide },
        perspective
      ),
    [seatLabels, vehicleType, totalSeatingCapacity, seatStyle, drivingSide, perspective]
  );

  if (!info) return null;

  const selectedSet = new Set(info.seatIds);
  const highlightFront = info.isBesideDriver;

  return (
    <View
      style={[
        styles.pill,
        highlightFront ? styles.pillFront : styles.pillDefault,
      ]}>
      {/* Mini top-down seat map */}
      <View
        style={[
          styles.miniCabin,
          info.isBike && styles.miniBike,
          highlightFront && styles.miniCabinFront,
        ]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants">
        {info.rows.map((row, rIdx) => (
          <View key={`r-${rIdx}`} style={styles.miniRow}>
            {row.ids.map((id, cIdx) => {
              const isDriver = row.driverCol === cIdx;
              const isPassengerSeat = !isDriver && selectedSet.has(id.toUpperCase());
              return (
                <View
                  key={id}
                  style={[
                    styles.miniSeat,
                    info.isBike && styles.miniBikeSeat,
                    isDriver && styles.miniDriver,
                    isPassengerSeat &&
                      (highlightFront ? styles.miniSelectedFront : styles.miniSelected),
                  ]}
                />
              );
            })}
          </View>
        ))}
      </View>

      <Text
        style={[
          styles.label,
          highlightFront ? styles.labelFront : styles.labelDefault,
        ]}
        numberOfLines={1}>
        {prefix ? `${prefix} ${info.label}` : info.label}
      </Text>
    </View>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: Radius.full,
    borderWidth: 1,
    maxWidth: '100%',
  },
  pillDefault: {
    backgroundColor: Palette.primaryContainer,
    borderColor: '#A7DDD3',
  },
  pillFront: {
    backgroundColor: Palette.amberContainer,
    borderColor: '#F3C892',
  },
  miniCabin: {
    paddingHorizontal: 2.5,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    gap: 1.5,
  },
  miniCabinFront: {
    borderColor: '#E5B06B',
  },
  miniBike: {
    borderRadius: 6,
    paddingHorizontal: 3,
    paddingVertical: 2,
  },
  miniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1.5,
  },
  miniSeat: {
    width: 4.5,
    height: 4.5,
    borderRadius: 1.5,
    backgroundColor: Palette.outlineVariant,
  },
  miniBikeSeat: {
    width: 6,
    height: 5,
    borderRadius: 2.5,
  },
  miniDriver: {
    backgroundColor: Palette.onSurface,
  },
  miniSelected: {
    backgroundColor: Palette.primary,
  },
  miniSelectedFront: {
    backgroundColor: Palette.amberBike,
  },
  label: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10.5,
    flexShrink: 1,
  },
  labelDefault: {
    color: Palette.onPrimaryContainer,
  },
  labelFront: {
    color: Palette.onAmberContainer,
  },
});
