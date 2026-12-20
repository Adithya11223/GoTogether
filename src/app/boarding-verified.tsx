import { MaterialIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { getBookingById } from '@/services/rides';
import { Booking } from '@/types/models';
import { hapticSuccess } from '@/utils/haptics';
import { useAppSound } from '@/utils/sounds';

export default function BoardingVerifiedScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(bookingId));
  const playPublished = useAppSound('poolPublished');
  const playedRef = useRef(false);

  useEffect(() => {
    if (isLoading || !booking || playedRef.current) return;
    playedRef.current = true;
    hapticSuccess();
    playPublished();
  }, [isLoading, booking, playPublished]);

  useEffect(() => {
    if (!bookingId) return;
    let mounted = true;
    getBookingById(bookingId)
      .then((b) => {
        if (mounted) setBooking(b);
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [bookingId]);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Palette.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Boarding Verified"
        rightElement={
          <View style={styles.activeBadge}>
            <Text style={styles.activeText}>Trip Active</Text>
          </View>
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={[styles.heroCard, Shadow.card]}>
          <View style={styles.checkCircle}>
            <MaterialIcons name="check-circle" size={34} color={Palette.onSuccessContainer} />
          </View>
          {booking?.boardingOtp ? (
            <View style={styles.pinBadge}>
              <Text style={styles.pinBadgeText}>PIN {booking.boardingOtp} Verified</Text>
            </View>
          ) : null}
          <Text style={styles.headline}>
            {booking ? `${booking.passengerSnapshot.fullName} Onboard` : 'Passenger Onboard'}
          </Text>
          <Text style={styles.subCenter}>
            Pickup is verified and the trip is now active. Collect cash directly upon arrival.
          </Text>
        </View>

        {booking ? (
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.summaryRow}>
              <Text style={styles.subText}>Seats</Text>
              <Text style={styles.valBold}>
                {booking.seatsBooked} {booking.seatsBooked === 1 ? 'Seat' : 'Seats'}
              </Text>
            </View>
            <View style={styles.cashBox}>
              <Text style={styles.cashLabel}>Cash Due at Drop-off</Text>
              <Text style={styles.cashVal}>₹{booking.totalPrice.toLocaleString('en-IN')}.00</Text>
            </View>
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton
          label="Back to My Trips"
          onPress={() => router.replace('/(tabs)/trips')}
          leftIcon={<MaterialIcons name="directions-car" size={18} color={Palette.onPrimary} />}
        />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  activeBadge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
  },
  activeText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSuccessContainer },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingTop: Spacing.lg, paddingBottom: Spacing.xl, gap: Spacing.lg },
  heroCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  checkCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Palette.successContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBadge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
  },
  pinBadgeText: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onSuccessContainer },
  headline: { fontFamily: FontFamily.bold, fontSize: 22, color: Palette.onSurface, textAlign: 'center' },
  subCenter: { fontFamily: FontFamily.regular, fontSize: 14, lineHeight: 20, color: Palette.onSurfaceVariant, textAlign: 'center' },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
  },
  subText: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant },
  valBold: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  cashBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.primaryContainer,
  },
  cashLabel: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onPrimaryContainer },
  cashVal: { fontFamily: FontFamily.bold, fontSize: 16, color: Palette.onPrimaryContainer },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
