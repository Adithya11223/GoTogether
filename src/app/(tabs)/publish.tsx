import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';

export default function PublishTabScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user, profile } = useAuth();

  const hasGovId = Boolean(profile?.isGovernmentIdVerified);
  const hasDl = Boolean(profile?.isDriverLicenseVerified);
  const canPublish = hasGovId && hasDl;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Publish a Ride</Text>
        <Text style={styles.subtitle}>Share empty car seats or offer a bike pillion ride</Text>
      </View>

      <View style={styles.body}>
        {user && !canPublish ? (
          <View style={[styles.card, Shadow.card]}>
            <View style={[styles.modeCircle, { backgroundColor: Palette.amberContainer }]}>
              <MaterialIcons name="verified-user" size={28} color={Palette.onAmberContainer} />
            </View>
            <Text style={styles.cardTitle}>Verification Required to Publish</Text>
            <Text style={styles.cardDesc}>
              For passenger safety, hosts must verify both Government ID (Aadhaar) and Driving
              License before publishing a ride. Passengers booking seats do not need to verify any
              document.
            </Text>

            <View style={styles.checklist}>
              <View style={styles.checkRow}>
                <MaterialIcons
                  name={hasGovId ? 'check-circle' : 'schedule'}
                  size={20}
                  color={hasGovId ? Palette.success : Palette.amberBike}
                />
                <Text style={styles.checkLabel}>Government ID (Aadhaar)</Text>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: hasGovId
                        ? Palette.successContainer
                        : Palette.amberContainer,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color: hasGovId
                          ? Palette.onSuccessContainer
                          : Palette.onAmberContainer,
                      },
                    ]}>
                    {hasGovId ? 'Verified' : 'Required'}
                  </Text>
                </View>
              </View>

              <View style={styles.divider} />

              <View style={styles.checkRow}>
                <MaterialIcons
                  name={hasDl ? 'check-circle' : 'schedule'}
                  size={20}
                  color={hasDl ? Palette.success : Palette.amberBike}
                />
                <Text style={styles.checkLabel}>Driving License (DL)</Text>
                <View
                  style={[
                    styles.statusPill,
                    {
                      backgroundColor: hasDl ? Palette.successContainer : Palette.amberContainer,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color: hasDl ? Palette.onSuccessContainer : Palette.onAmberContainer,
                      },
                    ]}>
                    {hasDl ? 'Verified' : 'Required'}
                  </Text>
                </View>
              </View>
            </View>

            <PrimaryButton
              label="Verify Documents Now"
              onPress={() => router.push('/verification-status')}
              style={styles.fullWidth}
              rightIcon={<MaterialIcons name="arrow-forward" size={18} color={Palette.onPrimary} />}
            />
            <SecondaryButton
              label="Browse & Book Rides Instead"
              onPress={() => router.push('/(tabs)')}
              style={styles.fullWidth}
              leftIcon={<MaterialIcons name="search" size={18} color={Palette.onSurface} />}
            />
          </View>
        ) : (
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.iconRow}>
              <View style={[styles.modeCircle, { backgroundColor: Palette.primaryContainer }]}>
                <MaterialIcons name="directions-car" size={26} color={Palette.primary} />
              </View>
              <View style={[styles.modeCircle, { backgroundColor: Palette.amberContainer }]}>
                <MaterialIcons name="two-wheeler" size={26} color={Palette.amberBike} />
              </View>
            </View>
            <Text style={styles.cardTitle}>
              {user ? 'Ready to share your next trip?' : 'Sign in to publish a ride'}
            </Text>
            <Text style={styles.cardDesc}>
              {user
                ? 'Choose your car or bike, pick your exact route, and publish live for passengers along your highway.'
                : 'Sign in and verify your Aadhaar & Driving License to publish rides. Just booking a seat? No documents needed.'}
            </Text>
            <PrimaryButton
              label={user ? 'Choose Vehicle & Publish' : 'Sign In'}
              onPress={() => router.push(user ? '/publish-select-vehicle' : '/login')}
              style={styles.fullWidth}
              rightIcon={<MaterialIcons name="arrow-forward" size={18} color={Palette.onPrimary} />}
            />
            {user ? (
              <SecondaryButton
                label="Add a New Vehicle"
                onPress={() => router.push('/add-vehicle')}
                style={styles.fullWidth}
                leftIcon={<MaterialIcons name="add" size={18} color={Palette.onSurface} />}
              />
            ) : null}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: Palette.surface },
    header: {
      paddingHorizontal: Spacing.pageX,
      paddingTop: Spacing.lg,
      paddingBottom: Spacing.md,
      gap: 2,
    },
    title: { fontFamily: FontFamily.bold, fontSize: 24, lineHeight: 30, color: Palette.onSurface },
    subtitle: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant },
    body: { flex: 1, paddingHorizontal: Spacing.pageX, paddingTop: Spacing.lg },
    card: {
      backgroundColor: Palette.surfaceCard,
      borderRadius: Radius.xl,
      borderWidth: 1,
      borderColor: Palette.outlineVariant,
      padding: Spacing.xl,
      alignItems: 'center',
      gap: Spacing.md,
    },
    iconRow: { flexDirection: 'row', gap: Spacing.md },
    modeCircle: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cardTitle: {
      fontFamily: FontFamily.bold,
      fontSize: 18,
      color: Palette.onSurface,
      textAlign: 'center',
    },
    cardDesc: {
      fontFamily: FontFamily.regular,
      fontSize: 14,
      lineHeight: 20,
      color: Palette.onSurfaceVariant,
      textAlign: 'center',
    },
    checklist: {
      alignSelf: 'stretch',
      borderRadius: Radius.lg,
      backgroundColor: Palette.surfaceMuted,
      borderWidth: 1,
      borderColor: Palette.outlineVariant,
      padding: Spacing.md,
      gap: Spacing.sm,
    },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
    },
    checkLabel: {
      flex: 1,
      fontFamily: FontFamily.semiBold,
      fontSize: 13,
      color: Palette.onSurface,
    },
    statusPill: {
      paddingHorizontal: Spacing.sm,
      paddingVertical: 3,
      borderRadius: Radius.full,
    },
    statusText: {
      fontFamily: FontFamily.semiBold,
      fontSize: 11,
    },
    divider: {
      height: 1,
      backgroundColor: Palette.outlineVariant,
    },
    fullWidth: { alignSelf: 'stretch' },
  });
