import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import {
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
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { signOut } from '@/services/auth';
import { getLatestUnblockRequest, submitUnblockRequest } from '@/services/unblock';
import type { UnblockRequest } from '@/types/models';
import { getFriendlyErrorMessage } from '@/utils/errors';

export default function AccountBlockedScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user, profile } = useAuth();

  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadingStatus, setLoadingStatus] = useState(Boolean(user?.uid));
  const [existingReq, setExistingReq] = useState<UnblockRequest | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;
    let mounted = true;
    getLatestUnblockRequest(user.uid)
      .then((req) => {
        if (mounted) setExistingReq(req);
      })
      .finally(() => {
        if (mounted) setLoadingStatus(false);
      });
    return () => {
      mounted = false;
    };
  }, [user?.uid]);

  // If admin unblocks while user is viewing this screen, automatically redirect into app!
  useEffect(() => {
    if (user && profile && profile.isSuspended === false && !loadingStatus) {
      router.replace('/(tabs)');
    }
  }, [user, profile, loadingStatus]);

  const handleRequestUnblock = async () => {
    if (!user) {
      setErrorMsg('Please sign in again from the Login screen to submit an unblock request.');
      return;
    }
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);
    try {
      const res = await submitUnblockRequest({
        userId: user.uid,
        fullName: profile?.fullName || user.displayName || 'GoTogether Member',
        privateId: profile?.privateId,
        email: profile?.email || user.email || undefined,
        phoneNumber: profile?.phoneNumber,
        reason,
      });
      setExistingReq(res.request);
      setSuccessMsg(
        res.alreadyPending
          ? 'Your unblock request is already pending review with Synergy Admin.'
          : 'Your unblock request has been sent to Synergy Admin. You will get a notification once reviewed.'
      );
      setReason('');
    } catch (err) {
      setErrorMsg(
        getFriendlyErrorMessage(err, 'Could not submit your request. Please try again later.')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleBackToLogin = async () => {
    try {
      await signOut();
    } catch {
      // ignore
    }
    router.replace('/login');
  };

  const isPending = existingReq?.status === 'pending';

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.iconCircle}>
              <MaterialIcons name="block" size={32} color={Palette.error} />
            </View>

            <Text style={styles.title}>Account Temporarily Blocked</Text>
            <Text style={styles.subtitle}>
              Your GoTogether account has been temporarily blocked by Synergy Admin and you have
              been logged out. You cannot access rides or chats until your account is unblocked.
            </Text>

            {profile?.suspendedReason ? (
              <View style={styles.reasonCard}>
                <Text style={styles.reasonLabel}>Admin Note</Text>
                <Text style={styles.reasonText}>{profile.suspendedReason}</Text>
              </View>
            ) : null}

            {successMsg || isPending ? (
              <View style={styles.successBox}>
                <MaterialIcons name="check-circle" size={18} color={Palette.onSuccessContainer} />
                <Text style={styles.successText}>
                  {successMsg ||
                    'Your unblock request is already pending review with Synergy Admin. We will notify you once reviewed.'}
                </Text>
              </View>
            ) : (
              <View style={styles.formWrap}>
                <Text style={styles.label}>Message for Synergy Admin (optional)</Text>
                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  placeholder="Explain why your account should be unblocked..."
                  placeholderTextColor={Palette.onSurfaceVariant}
                  multiline
                  maxLength={380}
                  style={styles.input}
                />

                {errorMsg ? (
                  <View style={styles.errorBox}>
                    <MaterialIcons name="error-outline" size={16} color={Palette.error} />
                    <Text style={styles.errorText}>{errorMsg}</Text>
                  </View>
                ) : null}

                <PrimaryButton
                  label="Put your request for unblock"
                  onPress={handleRequestUnblock}
                  loading={busy}
                  leftIcon={<MaterialIcons name="send" size={18} color={Palette.onPrimary} />}
                />
              </View>
            )}

            <SecondaryButton
              label="Back to Login"
              muted
              onPress={handleBackToLogin}
              style={styles.fullWidth}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: Palette.surface },
    flex: { flex: 1 },
    scrollContent: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: Spacing.pageX,
      paddingVertical: Spacing.xl,
    },
    card: {
      backgroundColor: Palette.surfaceCard,
      borderRadius: Radius.xl,
      borderWidth: 1,
      borderColor: Palette.outlineVariant,
      padding: Spacing.xl,
      alignItems: 'center',
      gap: Spacing.md,
    },
    iconCircle: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: Palette.errorContainer,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontFamily: FontFamily.bold,
      fontSize: 21,
      color: Palette.onSurface,
      textAlign: 'center',
    },
    subtitle: {
      fontFamily: FontFamily.regular,
      fontSize: 13,
      lineHeight: 20,
      color: Palette.onSurfaceVariant,
      textAlign: 'center',
    },
    reasonCard: {
      width: '100%',
      backgroundColor: Palette.errorContainer,
      borderRadius: Radius.md,
      padding: Spacing.md,
      gap: 4,
    },
    reasonLabel: {
      fontFamily: FontFamily.semiBold,
      fontSize: 11,
      color: Palette.error,
      textTransform: 'uppercase',
    },
    reasonText: {
      fontFamily: FontFamily.regular,
      fontSize: 13,
      color: Palette.onSurface,
    },
    formWrap: { width: '100%', gap: Spacing.sm, marginTop: Spacing.xs },
    label: {
      fontFamily: FontFamily.semiBold,
      fontSize: 12,
      color: Palette.onSurface,
    },
    input: {
      minHeight: 84,
      borderRadius: Radius.md,
      borderWidth: 1,
      borderColor: Palette.outlineVariant,
      backgroundColor: Palette.surface,
      padding: Spacing.md,
      fontFamily: FontFamily.regular,
      fontSize: 13,
      color: Palette.onSurface,
      textAlignVertical: 'top',
    },
    successBox: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.sm,
      backgroundColor: Palette.successContainer,
      borderRadius: Radius.md,
      padding: Spacing.md,
    },
    successText: {
      flex: 1,
      fontFamily: FontFamily.semiBold,
      fontSize: 13,
      lineHeight: 18,
      color: Palette.onSuccessContainer,
    },
    errorBox: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      backgroundColor: Palette.errorContainer,
      borderRadius: Radius.md,
      padding: Spacing.sm,
    },
    errorText: {
      flex: 1,
      fontFamily: FontFamily.regular,
      fontSize: 12,
      color: Palette.error,
    },
    fullWidth: { alignSelf: 'stretch' },
  });
