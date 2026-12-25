import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandText } from '@/components/ui/BrandWordmark';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import {
  refreshEmailVerified,
  sendVerificationEmail,
  signOut,
} from '@/services/auth';
import { getFriendlyFirebaseError } from '@/utils/error-messages';

export default function EmailVerificationScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user, refreshProfile } = useAuth();
  const { email: emailParam, sent } = useLocalSearchParams<{
    email?: string;
    sent?: string;
    source?: string;
  }>();

  const targetEmail = (emailParam || user?.email || '').trim();
  const [cooldown, setCooldown] = useState(sent === '1' ? 60 : 0);
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [statusMessage, setStatusMessage] = useState(
    sent === '1'
      ? 'We sent a verification link to your inbox.'
      : 'Tap resend below if you need a fresh verification link.'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleCheckVerified = async () => {
    setErrorMsg(null);
    setChecking(true);
    try {
      const verified = await refreshEmailVerified();
      if (verified) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        await refreshProfile().catch(() => {});
        router.replace('/(tabs)');
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        setErrorMsg(
          'Email not verified yet. Open the link we sent to your email (also check Spam/Junk), then tap again.'
        );
      }
    } catch (err) {
      setErrorMsg(getFriendlyFirebaseError(err, 'Unable to check verification status right now.'));
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setErrorMsg(null);
    setResending(true);
    try {
      await sendVerificationEmail(user);
      setCooldown(60);
      setStatusMessage(
        targetEmail
          ? `New verification link sent to ${targetEmail}.`
          : 'New verification link sent.'
      );
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (err) {
      setErrorMsg(getFriendlyFirebaseError(err, 'Could not resend verification email.'));
    } finally {
      setResending(false);
    }
  };

  const handleSwitchAccount = () => {
    Alert.alert(
      'Use a different email?',
      'You will be signed out so you can sign in or create an account with another email.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Sign Out',
          style: 'destructive',
          onPress: async () => {
            await signOut().catch(() => {});
            router.replace('/login');
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Verify Your Email"
        subtitle="Real email verification"
        showLogo
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={[styles.iconCircle, Shadow.card]}>
            <MaterialIcons name="mark-email-unread" size={34} color={Palette.primary} />
          </View>
          <Text style={styles.headline}>Check your email inbox</Text>
          <Text style={styles.subtext}>
            We sent a free 1-tap verification link to{' '}
            <Text style={styles.emailHighlight}>{targetEmail || 'your email address'}</Text>.
          </Text>
        </View>

        <View style={[styles.card, Shadow.card]}>
          <View style={styles.stepRow}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepNum}>1</Text>
            </View>
            <Text style={styles.stepText}>Open your email app (Gmail / Outlook / etc.)</Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepNum}>2</Text>
            </View>
            <BrandText style={styles.stepText}>
              Tap the verification link from GoTogether (check Spam/Junk if missing)
            </BrandText>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepNum}>3</Text>
            </View>
            <Text style={styles.stepText}>Come back and tap &quot;I&apos;ve Verified — Continue&quot;</Text>
          </View>

          <View style={styles.statusBox}>
            <MaterialIcons name="info-outline" size={16} color={Palette.primary} />
            <Text style={styles.statusText}>{statusMessage}</Text>
          </View>

          <Pressable
            disabled={cooldown > 0 || resending}
            onPress={handleResend}
            style={styles.resendBtn}>
            <Text style={[styles.resendText, (cooldown > 0 || resending) && styles.resendDisabled]}>
              {resending
                ? 'Sending...'
                : cooldown > 0
                  ? `Resend email in 00:${String(cooldown).padStart(2, '0')}`
                  : 'Resend verification email'}
            </Text>
          </Pressable>
        </View>

        {errorMsg ? (
          <View style={styles.errorBox}>
            <MaterialIcons name="error-outline" size={16} color={Palette.error} />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        <View style={styles.privacyCard}>
          <MaterialIcons name="lock" size={20} color={Palette.primary} />
          <BrandText style={styles.privacyText}>
            Your email stays private and is never shown publicly. Mobile numbers are only shared
            with your matched co-traveller to coordinate pickups.
          </BrandText>
        </View>
      </ScrollView>

      <View style={styles.stickyFooter}>
        <PrimaryButton
          label="I've Verified — Continue"
          loading={checking}
          onPress={handleCheckVerified}
          leftIcon={<MaterialIcons name="verified" size={18} color={Palette.onPrimary} />}
        />
        <SecondaryButton
          label="Use a Different Email"
          muted
          onPress={handleSwitchAccount}
        />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) =>
  StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Palette.surface,
    },
    scrollContent: {
      paddingHorizontal: Spacing.pageX,
      paddingVertical: Spacing.xl,
      gap: Spacing.lg,
    },
    hero: {
      alignItems: 'center',
      gap: Spacing.sm,
      paddingTop: Spacing.sm,
    },
    iconCircle: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: Palette.primaryContainer,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: Spacing.xs,
    },
    headline: {
      fontFamily: FontFamily.bold,
      fontSize: 22,
      lineHeight: 28,
      color: Palette.onSurface,
      textAlign: 'center',
    },
    subtext: {
      fontFamily: FontFamily.regular,
      fontSize: 14,
      lineHeight: 20,
      color: Palette.onSurfaceVariant,
      textAlign: 'center',
      maxWidth: 320,
    },
    emailHighlight: {
      fontFamily: FontFamily.semiBold,
      color: Palette.onSurface,
    },
    card: {
      backgroundColor: Palette.surfaceCard,
      borderRadius: Radius.lg,
      borderWidth: 1,
      borderColor: Palette.outlineVariant,
      padding: Spacing.lg,
      gap: Spacing.md,
    },
    stepRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    stepBadge: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: Palette.primaryContainer,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepNum: {
      fontFamily: FontFamily.bold,
      fontSize: 12,
      color: Palette.onPrimaryContainer,
    },
    stepText: {
      flex: 1,
      fontFamily: FontFamily.regular,
      fontSize: 13,
      lineHeight: 19,
      color: Palette.onSurface,
    },
    statusBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      backgroundColor: Palette.surfaceMuted,
      borderRadius: Radius.md,
      padding: Spacing.sm,
    },
    statusText: {
      flex: 1,
      fontFamily: FontFamily.regular,
      fontSize: 12,
      lineHeight: 17,
      color: Palette.onSurfaceVariant,
    },
    resendBtn: {
      alignSelf: 'center',
      paddingVertical: Spacing.xs,
      paddingHorizontal: Spacing.md,
    },
    resendText: {
      fontFamily: FontFamily.semiBold,
      fontSize: 13,
      color: Palette.primary,
    },
    resendDisabled: {
      color: Palette.onSurfaceVariant,
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.xs,
      backgroundColor: Palette.errorContainer,
      borderRadius: Radius.md,
      padding: Spacing.md,
    },
    errorText: {
      flex: 1,
      fontFamily: FontFamily.semiBold,
      fontSize: 12,
      lineHeight: 18,
      color: Palette.onErrorContainer,
    },
    privacyCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      padding: Spacing.md,
      borderRadius: Radius.lg,
      backgroundColor: Palette.surfaceMuted,
      borderWidth: 1,
      borderColor: Palette.outlineVariant,
    },
    privacyText: {
      flex: 1,
      fontFamily: FontFamily.regular,
      fontSize: 12,
      lineHeight: 18,
      color: Palette.onSurfaceVariant,
    },
    stickyFooter: {
      paddingHorizontal: Spacing.pageX,
      paddingTop: Spacing.sm,
      paddingBottom: Spacing.md,
      gap: Spacing.sm,
      borderTopWidth: 1,
      borderTopColor: Palette.outlineVariant,
      backgroundColor: Palette.surface,
    },
  });
