import { MaterialIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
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
import { getBookingById, verifyBoardingOtp } from '@/services/rides';
import { Booking } from '@/types/models';

const PIN_LENGTH = 4;

export default function VerifyBoardingOtpScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(bookingId));
  const [digits, setDigits] = useState<string[]>(Array(PIN_LENGTH).fill(''));
  const [isVerifying, setIsVerifying] = useState(false);
  const inputs = useRef<(React.ComponentRef<typeof TextInput> | null)[]>([]);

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

  const handleChangeDigit = (value: string, index: number) => {
    const clean = value.replace(/[^0-9]/g, '').slice(-1);
    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      return next;
    });
    if (clean && index < PIN_LENGTH - 1) {
      inputs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (key: string, index: number) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      inputs.current[index - 1]?.focus();
    }
  };

  const handleVerify = async () => {
    if (!booking) return;
    const pin = digits.join('');
    if (pin.length !== PIN_LENGTH) {
      Alert.alert('Enter 4 digits', 'Ask the passenger for their 4-digit boarding PIN.');
      return;
    }

    setIsVerifying(true);
    try {
      await verifyBoardingOtp(booking.id, pin);
      router.replace({
        pathname: '/boarding-verified',
        params: { bookingId: booking.id },
      });
    } catch (err) {
      Alert.alert(
        'Verification failed',
        err instanceof Error ? err.message : 'Incorrect OTP code.'
      );
    } finally {
      setIsVerifying(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Verify Boarding OTP" />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Palette.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!booking) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Verify Boarding OTP" />
        <View style={styles.center}>
          <Text style={styles.subText}>Booking not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Verify Boarding OTP"
        rightElement={
          <View style={styles.refPill}>
            <Text style={styles.refText}>#GT-{booking.id.slice(0, 4).toUpperCase()}</Text>
          </View>
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.rowBetween}>
              <View style={styles.flex}>
                <Text style={styles.passengerName}>{booking.passengerSnapshot.fullName}</Text>
                <Text style={styles.subText}>
                  {booking.seatsBooked} {booking.seatsBooked === 1 ? 'seat' : 'seats'} • ₹
                  {booking.totalPrice.toLocaleString('en-IN')} Cash
                </Text>
              </View>
              <View style={styles.confirmedPill}>
                <Text style={styles.confirmedText}>Confirmed</Text>
              </View>
            </View>
          </View>

          <View style={[styles.pinCard, Shadow.card]}>
            <View style={styles.pinIcon}>
              <MaterialIcons name="pin" size={24} color={Palette.onPrimaryContainer} />
            </View>
            <Text style={styles.headline}>Enter 4-Digit Boarding PIN</Text>
            <Text style={styles.subCenter}>
              Ask {booking.passengerSnapshot.fullName} for the 4-digit PIN displayed on their
              booking confirmation screen.
            </Text>

            <View style={styles.boxRow}>
              {digits.map((digit, index) => (
                <TextInput
                  key={index}
                  ref={(el) => {
                    inputs.current[index] = el;
                  }}
                  value={digit}
                  onChangeText={(value) => handleChangeDigit(value, index)}
                  onKeyPress={({ nativeEvent }) => handleKeyPress(nativeEvent.key, index)}
                  keyboardType="number-pad"
                  maxLength={1}
                  textAlign="center"
                  style={[styles.otpBox, digit ? styles.otpBoxFilled : null]}
                />
              ))}
            </View>

            <View style={styles.noteBox}>
              <MaterialIcons name="verified-user" size={18} color={Palette.onPrimaryContainer} />
              <Text style={styles.noteText}>
                Verifying this PIN confirms safe pickup. Collect ₹
                {booking.totalPrice.toLocaleString('en-IN')} cash directly at drop-off.
              </Text>
            </View>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton
            label="Verify & Start Ride"
            loading={isVerifying}
            onPress={handleVerify}
            leftIcon={<MaterialIcons name="verified" size={18} color={Palette.onPrimary} />}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  refPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
  },
  refText: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onSurfaceMuted },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingTop: Spacing.lg, paddingBottom: Spacing.xl, gap: Spacing.lg },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  passengerName: { fontFamily: FontFamily.semiBold, fontSize: 16, color: Palette.onSurface },
  subText: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  confirmedPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
  },
  confirmedText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSuccessContainer },
  pinCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  pinIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface },
  subCenter: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 19, color: Palette.onSurfaceVariant, textAlign: 'center' },
  boxRow: { flexDirection: 'row', gap: Spacing.sm, width: '100%', maxWidth: 260, paddingVertical: 4 },
  otpBox: {
    flex: 1,
    height: 56,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1.5,
    borderColor: Palette.outline,
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 22,
    color: Palette.onSurface,
  },
  otpBoxFilled: { borderColor: Palette.primary, borderWidth: 2, backgroundColor: Palette.surfaceCard },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.xs,
    backgroundColor: Palette.primaryContainer,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  noteText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 17, color: Palette.onPrimaryContainer },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
