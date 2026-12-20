import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState, useMemo } from 'react';
import {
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
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import { signUpWithEmail } from '@/services/auth';
import { TravelRole } from '@/types/models';
import { getFriendlyFirebaseError } from '@/utils/error-messages';

const ROLE_OPTIONS: {
  id: TravelRole;
  label: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
}[] = [
  { id: 'passenger', label: 'Passenger', icon: 'person' },
  { id: 'pooler', label: 'Pooler', icon: 'directions-car' },
  { id: 'both', label: 'Both', icon: 'sync-alt' },
];

export default function RegisterScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { refreshProfile } = useAuth();
  const [role, setRole] = useState<TravelRole>('both');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleRegister = async () => {
    setErrorMsg(null);
    const trimmedName = fullName.trim();
    const digits = phone.replace(/\D/g, '');
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setErrorMsg('Enter your full name as per Aadhaar / DL.');
      return;
    }
    if (digits.length > 0 && digits.length !== 10) {
      setErrorMsg('Enter a valid 10-digit mobile number.');
      return;
    }
    if (!trimmedEmail) {
      setErrorMsg('Enter your email address.');
      return;
    }
    if (password.length < 8) {
      setErrorMsg('Password must be at least 8 characters.');
      return;
    }
    if (!acceptedTerms) {
      setErrorMsg('Please agree to the community safety guidelines.');
      return;
    }

    setIsSubmitting(true);
    try {
      await signUpWithEmail({
        fullName: trimmedName,
        email: trimmedEmail,
        password,
        phoneNumber: digits ? `+91${digits}` : undefined,
        travelRole: role,
      });
      await refreshProfile();
      router.replace({
        pathname: '/otp-verification',
        params: { email: trimmedEmail, sent: '1', source: 'signup' },
      });
    } catch (error) {
      setErrorMsg(
        getFriendlyFirebaseError(error, 'Unable to create your account right now.')
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Create Account"
        subtitle="Join GoTogether in 30 seconds"
        showLogo
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* Role Selection */}
          <View style={styles.section}>
            <BrandText style={styles.sectionLabel}>How will you use GoTogether?</BrandText>
            <View style={styles.roleGrid}>
              {ROLE_OPTIONS.map((option) => {
                const selected = role === option.id;
                return (
                  <Pressable
                    key={option.id}
                    onPress={() => setRole(option.id)}
                    style={[styles.roleBtn, selected && styles.roleBtnActive]}>
                    <MaterialIcons
                      name={option.icon}
                      size={20}
                      color={selected ? Palette.onPrimaryContainer : Palette.onSurfaceVariant}
                    />
                    <Text style={[styles.roleText, selected && styles.roleTextActive]}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Form Card */}
          <View style={[styles.card, Shadow.card]}>
            <Text style={styles.cardTitle}>Personal Details</Text>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Full Name (as per Aadhaar / DL)</Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Enter your full name"
                placeholderTextColor={Palette.onSurfaceVariant}
                style={styles.input}
              />
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Mobile Number</Text>
                <Text style={styles.hintAccent}>Optional for now</Text>
              </View>
              <View style={styles.phoneInputWrap}>
                <Text style={styles.countryCode}>+91</Text>
                <View style={styles.dividerV} />
                <TextInput
                  value={phone}
                  onChangeText={(text) => setPhone(text.replace(/[^0-9\s]/g, '').slice(0, 12))}
                  placeholder="10-digit mobile number"
                  placeholderTextColor={Palette.onSurfaceVariant}
                  keyboardType="phone-pad"
                  style={styles.phoneInput}
                />
              </View>
            </View>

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
              <Text style={styles.label}>Create Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Minimum 8 characters"
                placeholderTextColor={Palette.onSurfaceVariant}
                secureTextEntry
                style={styles.input}
              />
            </View>
          </View>

          {/* Privacy & Terms */}
          <Pressable
            onPress={() => setAcceptedTerms((prev) => !prev)}
            style={styles.termsCard}>
            <View style={[styles.checkbox, acceptedTerms && styles.checkboxChecked]}>
              {acceptedTerms ? (
                <MaterialIcons name="check" size={14} color={Palette.onPrimary} />
              ) : null}
            </View>
            <BrandText style={styles.termsText}>
              {"I agree to GoTogether's community safety guidelines. My phone number stays private and calls use my unique GoTogether ID."}
            </BrandText>
          </Pressable>

          {errorMsg ? (
            <View style={styles.errorBox}>
              <MaterialIcons name="error-outline" size={16} color={Palette.error} />
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          <View style={styles.loginPrompt}>
            <Text style={styles.footerText}>Already have an account?</Text>
            <Pressable onPress={() => router.push('/login')}>
              <Text style={styles.loginLink}>Sign in</Text>
            </Pressable>
          </View>
        </ScrollView>

        <View style={styles.stickyFooter}>
          <PrimaryButton
            label="Create Account"
            onPress={handleRegister}
            loading={isSubmitting}
            rightIcon={<MaterialIcons name="arrow-forward" size={18} color={Palette.onPrimary} />}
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
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  section: {
    gap: Spacing.xs,
  },
  sectionLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: Palette.onSurface,
  },
  roleGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  roleBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.xs,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  roleBtnActive: {
    backgroundColor: Palette.primaryContainer,
    borderWidth: 2,
    borderColor: Palette.primary,
  },
  roleText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  roleTextActive: {
    color: Palette.onPrimaryContainer,
  },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.onSurface,
  },
  fieldGroup: {
    gap: 4,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  hintAccent: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.primary,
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
  termsCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Palette.primaryContainer,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: Palette.primary,
    backgroundColor: Palette.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checkboxChecked: {
    backgroundColor: Palette.primary,
  },
  termsText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.onPrimaryContainer,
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
    color: Palette.onErrorContainer,
  },
  loginPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerText: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurfaceVariant,
  },
  loginLink: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.primary,
  },
  stickyFooter: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
