import { MaterialIcons } from '@expo/vector-icons';
import { Href, router } from 'expo-router';
import React, { useState, useMemo } from 'react';
import {
  Alert,
  Image,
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

import { BrandText } from '@/components/ui/BrandWordmark';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import { requestPasswordReset, sendVerificationEmail, signInWithEmail } from '@/services/auth';
import { getUserProfile } from '@/services/users';
import { getFriendlyFirebaseError } from '@/utils/error-messages';

export default function LoginScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { enterGuestMode } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async () => {
    setErrorMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg('Enter your email address and password.');
      return;
    }

    setIsSubmitting(true);
    try {
      const signedInUser = await signInWithEmail(email, password);
      const userProfile = await getUserProfile(signedInUser.uid).catch(() => null);
      if (userProfile?.isSuspended) {
        router.replace('/account-blocked' as Href);
        return;
      }
      if (!signedInUser.emailVerified) {
        sendVerificationEmail(signedInUser).catch(() => {});
        router.replace({
          pathname: '/otp-verification',
          params: { email: signedInUser.email || email.trim(), sent: '1', source: 'login' },
        });
        return;
      }
      router.replace('/(tabs)');
    } catch (error) {
      setErrorMsg(getFriendlyFirebaseError(error, 'Unable to sign in right now.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDigiLockerInfo = () => {
    Alert.alert(
      'DigiLocker Sign-In',
      'DigiLocker verification will be available after you sign in and verify your ID from Profile.',
      [
        { text: 'Browse as Guest', onPress: () => { enterGuestMode(); router.replace('/(tabs)'); } },
        { text: 'OK', style: 'cancel' },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.heroSection}>
            <View style={[styles.logoCard, Shadow.card]}>
              <Image
                source={require('@/assets/images/gotogether-icon.png')}
                style={styles.logo}
                resizeMode="cover"
              />
            </View>
            <View style={styles.heroText}>
              <Text style={styles.title}>Welcome back</Text>
              <Text style={styles.subtitle}>
                Sign in to book or publish intercity car &amp; bike rides
              </Text>
            </View>
          </View>

          <View style={[styles.card, Shadow.card]}>
            <View style={styles.passwordGroup}>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Email Address</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="you@example.com"
                  placeholderTextColor={Palette.onSurfaceVariant}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={styles.input}
                />
              </View>

              <View style={styles.fieldGroup}>
                <View style={styles.labelRow}>
                  <Text style={styles.label}>Password</Text>
                  <Pressable
                    onPress={async () => {
                      if (!email.trim()) {
                        setErrorMsg('Enter your email address first to reset your password.');
                        return;
                      }
                      try {
                        await requestPasswordReset(email);
                        Alert.alert(
                          'Reset Email Sent',
                          `Check ${email.trim()} for a password reset link.`
                        );
                      } catch (err) {
                        setErrorMsg(
                          getFriendlyFirebaseError(err, 'Unable to send reset email.')
                        );
                      }
                    }}>
                    <Text style={styles.forgotLink}>Forgot password?</Text>
                  </Pressable>
                </View>
                <View style={styles.phoneInputWrap}>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Enter password"
                    placeholderTextColor={Palette.onSurfaceVariant}
                    secureTextEntry={!showPassword}
                    style={[styles.inputInner, styles.flex]}
                  />
                  <Pressable
                    onPress={() => setShowPassword((prev) => !prev)}
                    accessibilityLabel="Toggle password visibility">
                    <MaterialIcons
                      name={showPassword ? 'visibility-off' : 'visibility'}
                      size={20}
                      color={Palette.onSurfaceVariant}
                    />
                  </Pressable>
                </View>
              </View>

              <Text style={styles.helperText}>
                Email verification keeps every account real and protects your rides.
              </Text>
            </View>

            {errorMsg ? (
              <View style={styles.errorBox}>
                <MaterialIcons name="error-outline" size={16} color={Palette.error} />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            <PrimaryButton
              label="Sign In"
              onPress={handleSubmit}
              loading={isSubmitting}
              rightIcon={<MaterialIcons name="arrow-forward" size={18} color={Palette.onPrimary} />}
            />

            <View style={styles.orRow}>
              <View style={styles.orLine} />
              <Text style={styles.orText}>or continue with</Text>
              <View style={styles.orLine} />
            </View>

            <SecondaryButton
              label="Continue with DigiLocker ID"
              muted
              onPress={handleDigiLockerInfo}
              leftIcon={<MaterialIcons name="verified-user" size={18} color={Palette.primary} />}
            />
          </View>

          <View style={styles.footer}>
            <View style={styles.registerPrompt}>
              <BrandText style={styles.footerText}>New to GoTogether?</BrandText>
              <Pressable onPress={() => router.push('/register')}>
                <Text style={styles.registerLink}>Create account</Text>
              </Pressable>
            </View>

            <View style={styles.trustPill}>
              <MaterialIcons name="shield" size={14} color={Palette.primary} />
              <Text style={styles.trustText}>Verified Poolers • Direct Cash Settlement</Text>
            </View>
          </View>
        </ScrollView>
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
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.xl,
    gap: Spacing.xl,
  },
  heroSection: {
    alignItems: 'center',
    gap: Spacing.md,
    paddingTop: Spacing.sm,
  },
  logoCard: {
    width: 108,
    height: 108,
    borderRadius: Radius.xl,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    padding: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  heroText: {
    alignItems: 'center',
    gap: Spacing.xs,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.3,
    color: Palette.onSurface,
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.lg,
  },
  toggleRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    padding: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  toggleItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.full,
  },
  toggleItemActive: {
    backgroundColor: Palette.surfaceCard,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 1,
  },
  toggleText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.onSurfaceVariant,
  },
  toggleTextActive: {
    color: Palette.onSurface,
  },
  passwordGroup: {
    gap: Spacing.md,
  },
  fieldGroup: {
    gap: Spacing.xs,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.onSurfaceVariant,
  },
  forgotLink: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.primary,
  },
  phoneInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    minHeight: 48,
  },
  countryCode: {
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 14,
    color: Palette.onSurfaceVariant,
  },
  dividerV: {
    width: 1,
    height: 20,
    backgroundColor: Palette.outlineVariant,
  },
  phoneInput: {
    flex: 1,
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 14,
    color: Palette.onSurface,
    paddingVertical: 10,
  },
  input: {
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
    minHeight: 48,
  },
  inputInner: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
    paddingVertical: 10,
  },
  helperText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.onSurfaceVariant,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Palette.errorContainer,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  errorText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.onErrorContainer,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: Palette.outlineVariant,
  },
  orText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  footer: {
    alignItems: 'center',
    gap: Spacing.md,
  },
  registerPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  footerText: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurfaceVariant,
  },
  registerLink: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.primary,
  },
  trustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  trustText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onPrimaryContainer,
  },
});
