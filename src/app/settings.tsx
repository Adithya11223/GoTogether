import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { signOut } from '@/services/auth';
import { updateUserProfile } from '@/services/users';
import { TravelRole } from '@/types/models';

const ROLES: { id: TravelRole; label: string }[] = [
  { id: 'passenger', label: 'Passenger' },
  { id: 'pooler', label: 'Pooler' },
  { id: 'both', label: 'Both' },
];

export default function SettingsScreen() {
  const { user, profile, refreshProfile, exitGuestMode } = useAuth();
  const [saving, setSaving] = useState(false);

  const activeRole: TravelRole = profile?.travelRole ?? 'both';
  const appSettings = profile?.appSettings ?? {};

  const updateSetting = async (patch: Parameters<typeof updateUserProfile>[1]) => {
    if (!user || saving) return;
    setSaving(true);
    try {
      await updateUserProfile(user.uid, patch);
      await refreshProfile();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to save setting.');
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      exitGuestMode();
      router.replace('/landing');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to sign out.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader title="Settings" />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* App Preferences (matches Stitch Settings) */}
        <View style={[styles.card, Shadow.card]}>
          <Text style={styles.cardTitle}>App preferences</Text>

          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Auto-share 2 km+ live trips</Text>
              <Text style={styles.sub}>Notify trusted contacts at pickup</Text>
            </View>
            <Switch
              value={Boolean(profile?.liveTripSharingEnabled)}
              onValueChange={(v) => updateSetting({ liveTripSharingEnabled: v })}
              trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
              thumbColor={Palette.surfaceCard}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Default to Bike Pool mode</Text>
              <Text style={styles.sub}>Highlight 1-pillion helmet rides</Text>
            </View>
            <Switch
              value={Boolean(appSettings.defaultBikePool)}
              onValueChange={(v) =>
                updateSetting({ appSettings: { ...appSettings, defaultBikePool: v } })
              }
              trackColor={{ false: Palette.surfaceMuted, true: Palette.amberBike }}
              thumbColor={Palette.surfaceCard}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Direct cash settlement</Text>
              <Text style={styles.sub}>Pay and collect cash on completion</Text>
            </View>
            <MaterialIcons name="check-circle" size={22} color={Palette.primary} />
          </View>
        </View>

        {/* Notifications (matches Stitch Settings) */}
        <View style={[styles.card, Shadow.card]}>
          <Text style={styles.cardTitle}>Notifications</Text>

          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Boarding OTP &amp; pickup alerts</Text>
              <Text style={styles.sub}>Updates for active trips</Text>
            </View>
            <Switch
              value={appSettings.otpAlerts ?? true}
              onValueChange={(v) =>
                updateSetting({ appSettings: { ...appSettings, otpAlerts: v } })
              }
              trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
              thumbColor={Palette.surfaceCard}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Pool chat messages</Text>
              <Text style={styles.sub}>Alerts when riders send messages</Text>
            </View>
            <Switch
              value={appSettings.chatAlerts ?? true}
              onValueChange={(v) =>
                updateSetting({ appSettings: { ...appSettings, chatAlerts: v } })
              }
              trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
              thumbColor={Palette.surfaceCard}
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.switchRow}>
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>Route alerts &amp; fare drops</Text>
              <Text style={styles.sub}>New intercity car &amp; bike rides</Text>
            </View>
            <Switch
              value={appSettings.routeAlerts ?? false}
              onValueChange={(v) =>
                updateSetting({ appSettings: { ...appSettings, routeAlerts: v } })
              }
              trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
              thumbColor={Palette.surfaceCard}
            />
          </View>
        </View>

        {/* App Permissions */}
        <Pressable
          onPress={() => router.push('/permissions')}
          style={[styles.card, styles.linkRow, Shadow.card]}>
          <View style={styles.permIcon}>
            <MaterialIcons name="admin-panel-settings" size={22} color={Palette.primary} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>App Permissions</Text>
            <Text style={styles.sub}>Location, Photos, Camera &amp; Microphone</Text>
          </View>
          <MaterialIcons name="chevron-right" size={22} color={Palette.onSurfaceVariant} />
        </Pressable>

        {/* Travel Role */}
        <View style={[styles.card, Shadow.card]}>
          <Text style={styles.cardTitle}>Travel Role</Text>
          <View style={styles.roleRow}>
            {ROLES.map((role) => {
              const selected = activeRole === role.id;
              return (
                <Pressable
                  key={role.id}
                  disabled={saving}
                  onPress={() => updateSetting({ travelRole: role.id })}
                  style={[styles.roleChip, selected && styles.roleChipActive]}>
                  <Text style={[styles.roleText, selected && styles.roleTextActive]}>
                    {role.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {user ? (
          <View style={[styles.card, Shadow.card]}>
            <Text style={styles.cardTitle}>Account</Text>
            <Text style={styles.sub}>Signed in as {profile?.email || user.email}</Text>
            <SecondaryButton
              label="Sign Out"
              onPress={handleSignOut}
              leftIcon={<MaterialIcons name="logout" size={18} color={Palette.error} />}
            />
          </View>
        ) : null}

        <Text style={styles.versionText}>GoTogether v1.0.0 • Made for Indian Highways</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1, paddingRight: Spacing.sm },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.lg, gap: Spacing.md },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  rowTitle: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  sub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  divider: { height: 1, backgroundColor: Palette.outlineVariant },
  roleRow: { flexDirection: 'row', gap: Spacing.sm },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  permIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roleChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  roleChipActive: { backgroundColor: Palette.primary, borderColor: Palette.primary },
  roleText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurfaceVariant },
  roleTextActive: { color: Palette.onPrimary },
  versionText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
    paddingVertical: Spacing.sm,
  },
});
