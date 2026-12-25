import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { BrandText } from '@/components/ui/BrandWordmark';
import { IosScrollView } from '@/components/ui/IosScrollView';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { signOut } from '@/services/auth';
import { isExpoGoAndroid, showLocalBannerNotification } from '@/services/push-notifications';
import { updateUserProfile } from '@/services/users';
import { TravelRole } from '@/types/models';
import { getFriendlyErrorMessage } from '@/utils/errors';

type SettingKey =
  | 'liveTripSharingEnabled'
  | 'defaultBikePool'
  | 'otpAlerts'
  | 'chatAlerts'
  | 'routeAlerts'
  | 'travelRole'
  | 'ridePreferences';

const ROLES: { id: TravelRole; label: string; desc: string }[] = [
  { id: 'passenger', label: 'Passenger', desc: 'My Trips opens on Upcoming bookings first.' },
  { id: 'pooler', label: 'Pooler', desc: 'My Trips opens on your Published rides first.' },
  { id: 'both', label: 'Both', desc: 'Full access — Upcoming bookings shown first.' },
];

const RIDE_PREF_OPTIONS = [
  'Light Chat',
  'Acoustic Music',
  'No Smoking',
  'Cash on Completion',
];

function SectionHeading({ title, color }: { title: string; color: string }) {
  return (
    <Text
      style={{
        fontFamily: FontFamily.bold,
        fontSize: 11,
        letterSpacing: 0.8,
        textTransform: 'uppercase',
        color,
        marginTop: Spacing.sm,
        paddingHorizontal: 4,
      }}>
      {title}
    </Text>
  );
}

export default function SettingsScreen() {
  const { colors: Palette, isDark, toggleTheme } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user, profile, refreshProfile, exitGuestMode } = useAuth();
  const [savingKeys, setSavingKeys] = useState<Partial<Record<SettingKey, boolean>>>({});
  const [optimistic, setOptimistic] = useState<Partial<Record<SettingKey, unknown>>>({});
  const [savedNotice, setSavedNotice] = useState(false);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const appSettings = profile?.appSettings ?? {};
  const isSignedOut = !user;

  const liveSharingVal =
    optimistic.liveTripSharingEnabled !== undefined
      ? Boolean(optimistic.liveTripSharingEnabled)
      : Boolean(profile?.liveTripSharingEnabled);
  const defaultBikeVal =
    optimistic.defaultBikePool !== undefined
      ? Boolean(optimistic.defaultBikePool)
      : Boolean(appSettings.defaultBikePool);
  const otpAlertsVal =
    optimistic.otpAlerts !== undefined
      ? Boolean(optimistic.otpAlerts)
      : (appSettings.otpAlerts ?? true);
  const chatAlertsVal =
    optimistic.chatAlerts !== undefined
      ? Boolean(optimistic.chatAlerts)
      : (appSettings.chatAlerts ?? true);
  const routeAlertsVal =
    optimistic.routeAlerts !== undefined
      ? Boolean(optimistic.routeAlerts)
      : (appSettings.routeAlerts ?? false);
  const activeRole: TravelRole =
    (optimistic.travelRole as TravelRole | undefined) ?? profile?.travelRole ?? 'both';
  const activeRidePrefs: string[] =
    (optimistic.ridePreferences as string[] | undefined) ?? profile?.ridePreferences ?? [];

  const activeRoleMeta = ROLES.find((r) => r.id === activeRole) ?? ROLES[2];

  const verificationLabel =
    profile?.isGovernmentIdVerified && profile?.isDriverLicenseVerified
      ? 'Aadhaar & DL verified'
      : profile?.isGovernmentIdVerified
        ? 'Aadhaar verified • DL pending'
        : profile?.isDriverLicenseVerified
          ? 'DL verified • Aadhaar pending'
          : 'Not verified yet';

  const trustedCount = profile?.trustedContacts?.length ?? 0;

  const updateSetting = async (
    key: SettingKey,
    optimisticValue: unknown,
    patch: Parameters<typeof updateUserProfile>[1]
  ) => {
    if (!user) {
      Alert.alert('Sign in required', 'Sign in to save your GoTogether preferences.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign In', onPress: () => router.push('/login') },
      ]);
      return;
    }
    if (savingKeys[key]) return;

    setSavingKeys((prev) => ({ ...prev, [key]: true }));
    setOptimistic((prev) => ({ ...prev, [key]: optimisticValue }));

    try {
      await updateUserProfile(user.uid, patch);
      await refreshProfile();
      setSavedNotice(true);
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = setTimeout(() => setSavedNotice(false), 1800);
    } catch (err) {
      Alert.alert('Unable to save', getFriendlyErrorMessage(err, 'Unable to save setting.'));
    } finally {
      setSavingKeys((prev) => ({ ...prev, [key]: false }));
      setOptimistic((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleToggleRidePref = (pref: string) => {
    const next = activeRidePrefs.includes(pref)
      ? activeRidePrefs.filter((item) => item !== pref)
      : [...activeRidePrefs, pref];
    updateSetting('ridePreferences', next, { ridePreferences: next });
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      exitGuestMode();
      router.replace('/landing');
    } catch (err) {
      Alert.alert('Sign out failed', getFriendlyErrorMessage(err, 'Unable to sign out.'));
    }
  };

  const isAnySaving = Object.values(savingKeys).some(Boolean);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Settings"
        subtitle="Everything organized by category"
        rightElement={
          <View style={styles.statusSlot}>
            {isAnySaving ? (
              <View style={styles.savingPill}>
                <ActivityIndicator size="small" color={Palette.primary} />
                <Text style={styles.savingText}>Saving...</Text>
              </View>
            ) : savedNotice ? (
              <View style={styles.savedPill}>
                <MaterialIcons name="check" size={13} color={Palette.onSuccessContainer} />
                <Text style={styles.savedText}>Saved</Text>
              </View>
            ) : null}
          </View>
        }
      />

      <IosScrollView contentContainerStyle={styles.scrollContent}>
        {/* 1. ACCOUNT & IDENTITY */}
        <SectionHeading title="Account & Identity" color={Palette.onSurfaceVariant} />
        <View style={[styles.card, Shadow.card]}>
          {isSignedOut ? (
            <View style={styles.guestBlock}>
              <Text style={styles.rowTitle}>Sign in to customize Settings</Text>
              <Text style={styles.sub}>
                Sync your Bike Pool default, live trip sharing, alert filters, and travel role
                across devices.
              </Text>
              <PrimaryButton label="Sign In" onPress={() => router.push('/login')} />
            </View>
          ) : (
            <>
              <Pressable onPress={() => router.push('/(tabs)/profile')} style={styles.navRow}>
                <Avatar
                  uid={user.uid}
                  uri={profile?.photoURL}
                  name={profile?.fullName || user.displayName || 'GT'}
                  size={44}
                />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {profile?.fullName || user.displayName || 'GoTogether Member'}
                  </Text>
                  <Text style={styles.sub} numberOfLines={1}>
                    {profile?.privateId || `GT-${user.uid.slice(0, 6).toUpperCase()}`} •{' '}
                    {profile?.email || user.email}
                  </Text>
                </View>
                <MaterialIcons name="chevron-right" size={20} color={Palette.onSurfaceVariant} />
              </Pressable>

              <View style={styles.divider} />

              <Pressable
                onPress={() => router.push('/verification-status')}
                style={styles.navRow}>
                <View style={[styles.iconBadge, { backgroundColor: Palette.successContainer }]}>
                  <MaterialIcons
                    name="verified-user"
                    size={18}
                    color={Palette.onSuccessContainer}
                  />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>Identity Verification</Text>
                  <Text style={styles.sub}>{verificationLabel}</Text>
                </View>
                <MaterialIcons name="chevron-right" size={20} color={Palette.onSurfaceVariant} />
              </Pressable>

              <View style={styles.divider} />

              <Pressable onPress={() => router.push('/profile-vehicles')} style={styles.navRow}>
                <View style={[styles.iconBadge, { backgroundColor: Palette.primaryContainer }]}>
                  <MaterialIcons name="directions-car" size={18} color={Palette.primary} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>My Vehicles</Text>
                  <Text style={styles.sub}>Add, edit or manage your cars &amp; bikes</Text>
                </View>
                <MaterialIcons name="chevron-right" size={20} color={Palette.onSurfaceVariant} />
              </Pressable>
            </>
          )}
        </View>

        {/* 2. APPEARANCE */}
        <SectionHeading title="Appearance" color={Palette.onSurfaceVariant} />
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.switchRow}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: isDark ? Palette.amberContainer : Palette.primaryContainer },
              ]}>
              <MaterialIcons
                name={isDark ? 'dark-mode' : 'light-mode'}
                size={18}
                color={isDark ? Palette.amberBike : Palette.primary}
              />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Dark mode</Text>
              <Text style={styles.sub}>
                {isDark ? 'Dark theme active • Saved on device' : 'Light theme active • Tap moon on any tab'}
              </Text>
            </View>
            <Switch
              value={isDark}
              onValueChange={toggleTheme}
              trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
              thumbColor={Palette.surfaceCard}
            />
          </View>
        </View>

        {/* 3. RIDE PREFERENCES */}
        <SectionHeading title="Ride Preferences" color={Palette.onSurfaceVariant} />
        <View style={[styles.card, Shadow.card]}>
          <View style={[styles.block, savingKeys.travelRole && styles.rowSaving]}>
            <View style={styles.titleWithSpinner}>
              <Text style={styles.rowTitle}>Travel Role</Text>
              {savingKeys.travelRole ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : null}
            </View>
            <View style={styles.roleRow}>
              {ROLES.map((role) => {
                const selected = activeRole === role.id;
                return (
                  <Pressable
                    key={role.id}
                    disabled={isSignedOut || Boolean(savingKeys.travelRole)}
                    onPress={() =>
                      updateSetting('travelRole', role.id, { travelRole: role.id })
                    }
                    style={[styles.roleChip, selected && styles.roleChipActive]}>
                    <Text style={[styles.roleText, selected && styles.roleTextActive]}>
                      {role.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.sub}>{activeRoleMeta.desc}</Text>
          </View>

          <View style={styles.divider} />

          <View style={[styles.switchRow, savingKeys.defaultBikePool && styles.rowSaving]}>
            <View style={[styles.iconBadge, { backgroundColor: Palette.amberContainer }]}>
              <MaterialIcons name="two-wheeler" size={18} color={Palette.onAmberContainer} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Default to Bike Pool mode</Text>
              <Text style={styles.sub}>
                {savingKeys.defaultBikePool
                  ? 'Updating preference...'
                  : defaultBikeVal
                    ? 'Explore opens filtered to Bike Pool'
                    : 'Highlight 1-pillion helmet rides'}
              </Text>
            </View>
            <View style={styles.controlWrap}>
              {savingKeys.defaultBikePool ? (
                <ActivityIndicator size="small" color={Palette.amberBike} />
              ) : null}
              <Switch
                disabled={isSignedOut || Boolean(savingKeys.defaultBikePool)}
                value={defaultBikeVal}
                onValueChange={(v) =>
                  updateSetting('defaultBikePool', v, {
                    appSettings: { ...appSettings, defaultBikePool: v },
                  })
                }
                trackColor={{ false: Palette.surfaceMuted, true: Palette.amberBike }}
                thumbColor={Palette.surfaceCard}
              />
            </View>
          </View>

          <View style={styles.divider} />

          <View style={[styles.block, savingKeys.ridePreferences && styles.rowSaving]}>
            <View style={styles.titleWithSpinner}>
              <Text style={styles.rowTitle}>On-trip comfort preferences</Text>
              {savingKeys.ridePreferences ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : null}
            </View>
            <Text style={styles.sub}>Shown on your profile to co-travellers</Text>
            <View style={styles.chipsWrap}>
              {RIDE_PREF_OPTIONS.map((pref) => {
                const active = activeRidePrefs.includes(pref);
                return (
                  <Pressable
                    key={pref}
                    disabled={Boolean(savingKeys.ridePreferences)}
                    onPress={() => handleToggleRidePref(pref)}
                    style={[styles.prefChip, active && styles.prefChipActive]}>
                    <Text style={[styles.prefChipText, active && styles.prefChipTextActive]}>
                      {pref}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.divider} />

          <Pressable
            onPress={() =>
              Alert.alert(
                'Direct Cash Settlement',
                'GoTogether charges ₹0.00 platform fee and stores zero card/UPI details. Passengers pay the agreed fare directly in cash upon trip completion.'
              )
            }
            style={styles.navRow}>
            <View style={[styles.iconBadge, { backgroundColor: Palette.primaryContainer }]}>
              <MaterialIcons name="payments" size={18} color={Palette.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Direct cash settlement</Text>
              <Text style={styles.sub}>₹0 fee • Pay &amp; collect cash on completion</Text>
            </View>
            <MaterialIcons name="check-circle" size={20} color={Palette.primary} />
          </Pressable>
        </View>

        {/* 3. NOTIFICATIONS & ALERTS */}
        <SectionHeading title="Notifications & Alerts" color={Palette.onSurfaceVariant} />
        <View style={[styles.card, Shadow.card]}>
          <View style={[styles.switchRow, savingKeys.otpAlerts && styles.rowSaving]}>
            <View style={[styles.iconBadge, { backgroundColor: Palette.primaryContainer }]}>
              <MaterialIcons name="pin" size={18} color={Palette.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Boarding OTP &amp; pickup alerts</Text>
              <Text style={styles.sub}>
                {savingKeys.otpAlerts
                  ? 'Updating alert setting...'
                  : otpAlertsVal
                    ? 'Bookings, OTP & active trip updates'
                    : 'Muted • Hidden from bell & list'}
              </Text>
            </View>
            <View style={styles.controlWrap}>
              {savingKeys.otpAlerts ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : null}
              <Switch
                disabled={isSignedOut || Boolean(savingKeys.otpAlerts)}
                value={otpAlertsVal}
                onValueChange={(v) =>
                  updateSetting('otpAlerts', v, {
                    appSettings: { ...appSettings, otpAlerts: v },
                  })
                }
                trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
                thumbColor={Palette.surfaceCard}
              />
            </View>
          </View>

          <View style={styles.divider} />

          <View style={[styles.switchRow, savingKeys.chatAlerts && styles.rowSaving]}>
            <View style={[styles.iconBadge, { backgroundColor: Palette.primaryContainer }]}>
              <MaterialIcons name="chat-bubble-outline" size={18} color={Palette.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Pool chat messages</Text>
              <Text style={styles.sub}>
                {savingKeys.chatAlerts
                  ? 'Updating alert setting...'
                  : chatAlertsVal
                    ? 'Alerts when riders message you'
                    : 'Muted • Hidden from bell & list'}
              </Text>
            </View>
            <View style={styles.controlWrap}>
              {savingKeys.chatAlerts ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : null}
              <Switch
                disabled={isSignedOut || Boolean(savingKeys.chatAlerts)}
                value={chatAlertsVal}
                onValueChange={(v) =>
                  updateSetting('chatAlerts', v, {
                    appSettings: { ...appSettings, chatAlerts: v },
                  })
                }
                trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
                thumbColor={Palette.surfaceCard}
              />
            </View>
          </View>

          <View style={styles.divider} />

          <View style={[styles.switchRow, savingKeys.routeAlerts && styles.rowSaving]}>
            <View style={[styles.iconBadge, { backgroundColor: Palette.amberContainer }]}>
              <MaterialIcons
                name="notifications-active"
                size={18}
                color={Palette.onAmberContainer}
              />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Route alerts &amp; fare drops</Text>
              <Text style={styles.sub}>
                {savingKeys.routeAlerts
                  ? 'Updating alert setting...'
                  : routeAlertsVal
                    ? 'Active • Shown on Explore'
                    : 'New intercity car & bike ride alerts'}
              </Text>
            </View>
            <View style={styles.controlWrap}>
              {savingKeys.routeAlerts ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : null}
              <Switch
                disabled={isSignedOut || Boolean(savingKeys.routeAlerts)}
                value={routeAlertsVal}
                onValueChange={(v) =>
                  updateSetting('routeAlerts', v, {
                    appSettings: { ...appSettings, routeAlerts: v },
                  })
                }
                trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
                thumbColor={Palette.surfaceCard}
              />
            </View>
          </View>

          <View style={styles.divider} />

          <Pressable
            onPress={() => {
              showLocalBannerNotification({
                id: `test_${Date.now()}`,
                userId: user?.uid ?? 'local',
                category: 'trips',
                type: 'booking_confirmed',
                title: 'GoTogether Alerts Ready',
                body: 'Booking, OTP, and chat alerts will appear here & on your lock screen.',
                isRead: false,
                createdAt: Date.now(),
              });
              Alert.alert(
                'Test notification sent',
                isExpoGoAndroid
                  ? 'Check your Notification Center & lock screen banner. (Closed-app remote push works on the installed Android APK after deploying send-push.)'
                  : 'Check your Notification Center & lock screen banner!'
              );
            }}
            style={styles.navRow}>
            <View style={[styles.iconBadge, { backgroundColor: Palette.successContainer }]}>
              <MaterialIcons
                name="notification-add"
                size={18}
                color={Palette.onSuccessContainer}
              />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Send test banner</Text>
              <Text style={styles.sub}>Preview lock screen &amp; notification center alert</Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={Palette.onSurfaceVariant} />
          </Pressable>
        </View>

        {/* 4. SAFETY & PRIVACY */}
        <SectionHeading title="Safety & Privacy" color={Palette.onSurfaceVariant} />
        <View style={[styles.card, Shadow.card]}>
          <View style={[styles.switchRow, savingKeys.liveTripSharingEnabled && styles.rowSaving]}>
            <View style={[styles.iconBadge, { backgroundColor: Palette.successContainer }]}>
              <MaterialIcons
                name="share-location"
                size={18}
                color={Palette.onSuccessContainer}
              />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Auto-share 2 km+ live trips</Text>
              <Text style={styles.sub}>
                {savingKeys.liveTripSharingEnabled
                  ? 'Updating live sharing...'
                  : liveSharingVal
                    ? trustedCount > 0
                      ? `Active • ${trustedCount} trusted ${trustedCount === 1 ? 'contact' : 'contacts'} ready`
                      : 'Active • Add a trusted contact below'
                    : 'Auto-start live tracking link on trips'}
              </Text>
            </View>
            <View style={styles.controlWrap}>
              {savingKeys.liveTripSharingEnabled ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : null}
              <Switch
                disabled={isSignedOut || Boolean(savingKeys.liveTripSharingEnabled)}
                value={liveSharingVal}
                onValueChange={(v) =>
                  updateSetting('liveTripSharingEnabled', v, { liveTripSharingEnabled: v })
                }
                trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
                thumbColor={Palette.surfaceCard}
              />
            </View>
          </View>

          <View style={styles.divider} />

          <Pressable onPress={() => router.push('/safety-sos')} style={styles.navRow}>
            <View style={[styles.iconBadge, { backgroundColor: Palette.errorContainer }]}>
              <MaterialIcons name="shield" size={18} color={Palette.error} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Safety Center &amp; SOS</Text>
              <Text style={styles.sub}>
                {trustedCount > 0
                  ? `${trustedCount} trusted ${trustedCount === 1 ? 'contact' : 'contacts'} • 112 / 108 dialers`
                  : 'Add trusted contacts • 112 / 108 dialers'}
              </Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={Palette.onSurfaceVariant} />
          </Pressable>

          <View style={styles.divider} />

          <Pressable onPress={() => router.push('/permissions')} style={styles.navRow}>
            <View style={[styles.iconBadge, { backgroundColor: Palette.primaryContainer }]}>
              <MaterialIcons name="admin-panel-settings" size={18} color={Palette.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>App Permissions</Text>
              <Text style={styles.sub}>Location, Photos &amp; Camera</Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={Palette.onSurfaceVariant} />
          </Pressable>

          <View style={styles.divider} />

          <Pressable
            onPress={() => {
              Linking.openURL('mailto:synergiofficial2026@gmail.com').catch(() => {});
            }}
            style={styles.navRow}>
            <View style={[styles.iconBadge, { backgroundColor: Palette.primaryContainer }]}>
              <MaterialIcons name="help-outline" size={18} color={Palette.primary} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Help &amp; Support</Text>
              <Text style={styles.sub}>synergiofficial2026@gmail.com</Text>
            </View>
            <MaterialIcons name="open-in-new" size={18} color={Palette.onSurfaceVariant} />
          </Pressable>
        </View>

        {/* 5. SIGN OUT */}
        {user ? (
          <View style={styles.signOutWrap}>
            <SecondaryButton
              label="Sign Out"
              onPress={handleSignOut}
              leftIcon={<MaterialIcons name="logout" size={18} color={Palette.error} />}
            />
          </View>
        ) : null}

        <BrandText style={styles.versionText}>GoTogether v1.0.0 • Made for Indian Highways</BrandText>
      </IosScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1, minWidth: 0 },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xxl,
    gap: Spacing.sm,
  },
  sectionHeading: {
    fontFamily: FontFamily.bold,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: Palette.onSurfaceVariant,
    marginTop: Spacing.sm,
    paddingHorizontal: 4,
  },
  statusSlot: {
    minWidth: 82,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  savingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  savingText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.primary,
  },
  savedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
  },
  savedText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.onSuccessContainer,
  },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: Spacing.xs,
  },
  guestBlock: {
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
  },
  block: {
    paddingVertical: Spacing.sm,
    gap: Spacing.xs,
  },
  titleWithSpinner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  rowSaving: {
    opacity: 0.52,
  },
  controlWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowTitle: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  sub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  divider: { height: 1, backgroundColor: Palette.outlineVariant },
  roleRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: 4 },
  roleChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  roleChipActive: { backgroundColor: Palette.primary, borderColor: Palette.primary },
  roleText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurfaceVariant },
  roleTextActive: { color: Palette.onPrimary },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginTop: 4 },
  prefChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  prefChipActive: {
    backgroundColor: Palette.primaryContainer,
    borderColor: Palette.primary,
  },
  prefChipText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  prefChipTextActive: { color: Palette.onPrimaryContainer },
  signOutWrap: { marginTop: Spacing.md },
  versionText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
    paddingVertical: Spacing.sm,
  },
});
