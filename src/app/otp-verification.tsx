import { MaterialIcons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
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

const OTP_LENGTH = 6;

export default function OtpVerificationScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { phone } = useLocalSearchParams<{ phone?: string }>();
  const [digits, setDigits] = useState<string[]>(Array(OTP_LENGTH).fill(''));
  const [cooldown, setCooldown] = useState(30);
  const [statusMessage, setStatusMessage] = useState("Didn't receive it?");
  const inputs = useRef<(React.ComponentRef<typeof TextInput> | null)[]>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleChangeDigit = (value: string, index: number) => {
    const clean = value.replace(/[^0-9]/g, '').slice(-1);
    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      return next;
    });
    if (clean && index < OTP_LENGTH - 1) {
      inputs.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (key: string, index: number) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      inputs.current[index - 1]?.focus();
    }
  };

  const handleResend = () => {
    setCooldown(30);
    setStatusMessage(phone ? `New OTP requested for ${phone}` : 'New 6-digit OTP requested');
  };

  const handleVerify = () => {
    const code = digits.join('');
    if (code.length < OTP_LENGTH) {
      Alert.alert('Incomplete code', 'Please enter all 6 digits of your verification code.');
      return;
    }
    Alert.alert(
      'Phone Auth Setup Needed',
      'Enable Phone Authentication in Firebase Console (with a native dev build for SMS verification) to verify real OTP codes. For now, you can sign in using Email & Password.',
      [
        { text: 'Use Email Sign In', onPress: () => router.replace('/login') },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="OTP Verification"
        subtitle="Verify your mobile number"
        showLogo
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <View style={[styles.iconCircle, Shadow.card]}>
              <MaterialIcons name="sms" size={30} color={Palette.onPrimaryContainer} />
            </View>
            <Text style={styles.headline}>Enter 6-digit code</Text>
            <View style={styles.subRow}>
              <Text style={styles.subtext}>
                Sent via SMS to{' '}
                <Text style={styles.phoneText}>{phone || 'your mobile number'}</Text>
              </Text>
              <Pressable onPress={() => router.back()}>
                <Text style={styles.editLink}>Edit</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.otpCard, Shadow.card]}>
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
                  accessibilityLabel={`OTP digit ${index + 1}`}
                  style={[styles.otpBox, digit ? styles.otpBoxFilled : null]}
                />
              ))}
            </View>

            <View style={styles.resendRow}>
              <Text style={styles.resendStatus}>{statusMessage}</Text>
              <Pressable onPress={handleResend} disabled={cooldown > 0}>
                <Text style={[styles.resendBtn, cooldown > 0 && styles.resendDisabled]}>
                  {cooldown > 0
                    ? `Resend OTP (00:${String(cooldown).padStart(2, '0')})`
                    : 'Resend OTP'}
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.privacyCard}>
            <MaterialIcons name="lock" size={20} color={Palette.primary} />
            <Text style={styles.privacyText}>
              Your mobile number is never shared with other travelers. In-app calls use your private
              GoTogether ID.
            </Text>
          </View>
        </ScrollView>

        <View style={styles.stickyFooter}>
          <PrimaryButton
            label="Verify & Continue"
            onPress={handleVerify}
            leftIcon={<MaterialIcons name="verified" size={18} color={Palette.onPrimary} />}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.surface,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  hero: {
    alignItems: 'center',
    gap: Spacing.sm,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    lineHeight: 26,
    color: Palette.onSurface,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  subtext: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurfaceVariant,
  },
  phoneText: {
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 13,
    color: Palette.onSurface,
  },
  editLink: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.primary,
  },
  otpCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  boxRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  otpBox: {
    flex: 1,
    height: 52,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1.5,
    borderColor: Palette.outlineVariant,
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 20,
    color: Palette.onSurface,
  },
  otpBoxFilled: {
    borderColor: Palette.primary,
    borderWidth: 2,
    backgroundColor: Palette.surfaceCard,
  },
  resendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
  },
  resendStatus: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
    flex: 1,
  },
  resendBtn: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.primary,
  },
  resendDisabled: {
    opacity: 0.65,
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Palette.primaryContainer,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  privacyText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.onPrimaryContainer,
  },
  stickyFooter: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
