import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { IosScrollView } from '@/components/ui/IosScrollView';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { ThemeToggleButton } from '@/components/ui/ThemeToggleButton';
import { AppPalette, FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { signOut } from '@/services/auth';
import { getUserReviews } from '@/services/reviews';
import { uploadImageAsync } from '@/services/storage';
import { ensurePermission } from '@/services/permissions';
import { getUserVehicles, syncUserPhotoAcrossApp, updateUserProfile } from '@/services/users';
import type { Review } from '@/types/models';
import { setCachedUserPhoto } from '@/utils/user-photo-cache';
import { formatZodError, userProfileUpdateSchema } from '@/utils/validators';

const RIDE_PREF_OPTIONS = [
  'Light Chat',
  'Acoustic Music',
  'No Smoking',
  'Cash on Completion',
];

const MENU_ITEMS: {
  label: string;
  sub: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  route: '/profile-vehicles' | '/verification-status' | '/safety-sos' | '/settings';
  tint: string;
  bg: string;
}[] = [
  {
    label: 'My Vehicles',
    sub: 'Manage saved cars, SUVs & bikes',
    icon: 'directions-car',
    route: '/profile-vehicles',
    tint: Palette.primary,
    bg: Palette.primaryContainer,
  },
  {
    label: 'Verification Status',
    sub: 'Upload Aadhaar / DL documents',
    icon: 'verified-user',
    route: '/verification-status',
    tint: Palette.onSuccessContainer,
    bg: Palette.successContainer,
  },
  {
    label: 'Safety Center & SOS',
    sub: 'Quick dial 112/108 & trusted contacts',
    icon: 'shield',
    route: '/safety-sos',
    tint: Palette.error,
    bg: Palette.errorContainer,
  },
  {
    label: 'Settings',
    sub: 'Travel role, privacy & account',
    icon: 'settings',
    route: '/settings',
    tint: Palette.onSurfaceMuted,
    bg: Palette.surfaceMuted,
  },
];

export default function ProfileTabScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user, profile, exitGuestMode, refreshProfile } = useAuth();
  const [vehicleCount, setVehicleCount] = useState(0);
  const [recentReviews, setRecentReviews] = useState<Review[]>([]);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const openEditProfile = () => {
    setEditName(profile?.fullName || user?.displayName || '');
    setEditBio(profile?.bio || '');
    setEditPhone(profile?.phoneNumber || '');
    setEditModalOpen(true);
  };

  const handleSaveProfile = async () => {
    if (!user) return;
    const validation = userProfileUpdateSchema.safeParse({
      fullName: editName.trim(),
      bio: editBio.trim(),
      phoneNumber: editPhone.trim() || undefined,
    });
    if (!validation.success) {
      Alert.alert('Check profile details', formatZodError(validation.error));
      return;
    }

    setIsSavingProfile(true);
    try {
      await updateUserProfile(user.uid, validation.data);
      await refreshProfile();
      setEditModalOpen(false);
    } catch (err) {
      Alert.alert('Could not save profile', err instanceof Error ? err.message : 'Try again.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      Promise.all([
        getUserVehicles(user.uid).catch(() => []),
        getUserReviews(user.uid, 3).catch(() => []),
      ]).then(([list, reviews]) => {
        setVehicleCount(list.length);
        setRecentReviews(reviews);
      });
    }, [user])
  );

  const handleChangeAvatar = async () => {
    if (!user) return;
    const allowed = await ensurePermission('photos');
    if (!allowed) return;

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
      base64: true,
    });
    if (res.canceled || !res.assets[0]?.uri) return;
    const asset = res.assets[0];

    setIsUploadingAvatar(true);
    try {
      const photoURL = await uploadImageAsync({
        uri: asset.uri,
        storagePath: `avatars/${user.uid}/${Date.now()}.jpg`,
        purpose: 'avatar',
        base64: asset.base64 ?? undefined,
        mimeType: asset.mimeType ?? undefined,
      });
      await updateUserProfile(user.uid, { photoURL });
      setCachedUserPhoto(user.uid, photoURL);
      syncUserPhotoAcrossApp(user.uid, photoURL).catch(() => {});
      await refreshProfile();
      Alert.alert('Profile photo updated', 'Your new photo is now live across GoTogether.');
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleTogglePref = async (pref: string) => {
    if (!user) return;
    const current = profile?.ridePreferences ?? [];
    const next = current.includes(pref)
      ? current.filter((item) => item !== pref)
      : [...current, pref];
    try {
      await updateUserProfile(user.uid, { ridePreferences: next });
      await refreshProfile();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to save preference.');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      exitGuestMode();
      router.replace('/landing');
    } catch (error) {
      Alert.alert(
        'Sign out failed',
        error instanceof Error ? error.message : 'Unable to sign out right now.'
      );
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Profile</Text>
          <Text style={styles.subtitle}>Account, vehicles &amp; safety</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
          <ThemeToggleButton size={40} />
          {user ? (
            <Pressable
              onPress={() => router.push('/settings')}
              accessibilityLabel="Open Settings"
              style={[styles.gearBtn, Shadow.card]}>
              <MaterialIcons name="settings" size={20} color={Palette.onSurface} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <IosScrollView
        contentContainerStyle={styles.scrollContent}>
        <View style={[styles.profileCard, Shadow.card]}>
          <Pressable
            disabled={!user || isUploadingAvatar}
            onPress={handleChangeAvatar}
            style={styles.avatarWrap}>
            <Avatar
              uid={user?.uid}
              uri={profile?.photoURL}
              name={profile?.fullName || user?.displayName || 'GT'}
              size={84}
            />
            {user ? (
              <View style={styles.editBadge}>
                {isUploadingAvatar ? (
                  <ActivityIndicator size="small" color={Palette.onPrimary} />
                ) : (
                  <MaterialIcons name="camera-alt" size={13} color={Palette.onPrimary} />
                )}
              </View>
            ) : null}
          </Pressable>

          {user ? (
            <>
              <View style={styles.nameBlock}>
                <View style={styles.nameRow}>
                  <Text style={styles.name}>
                    {profile?.fullName || user.displayName || 'GoTogether Member'}
                  </Text>
                  {profile?.isVerified ? (
                    <MaterialIcons name="verified-user" size={18} color={Palette.primary} />
                  ) : null}
                </View>
                <Text style={styles.email}>{profile?.email || user.email}</Text>
                <Text style={styles.idTag}>
                  ID: {profile?.privateId || `GT-${user.uid.slice(0, 6).toUpperCase()}`}
                </Text>
                {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
                <Pressable onPress={openEditProfile} style={styles.editProfileBtn}>
                  <MaterialIcons name="edit" size={14} color={Palette.primary} />
                  <Text style={styles.editProfileText}>Edit Profile</Text>
                </Pressable>
              </View>

              <View style={styles.statsRow}>
                <View style={styles.statBox}>
                  <Text style={styles.statVal}>{vehicleCount}</Text>
                  <Text style={styles.statLabel}>Vehicles</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statVal}>{profile?.totalRidesCompleted ?? 0}</Text>
                  <Text style={styles.statLabel}>Trips</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statVal}>
                    {profile?.rating !== null && profile?.rating !== undefined
                      ? `${profile.rating.toFixed(1)} ★`
                      : 'New'}
                  </Text>
                  <Text style={styles.statLabel}>Rating</Text>
                </View>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.name}>Browsing as Guest</Text>
              <Text style={styles.email}>
                Sign in or create an account to save vehicles, verify your ID, and book rides.
              </Text>
              <PrimaryButton
                label="Sign In"
                onPress={() => router.push('/login')}
                style={styles.fullWidth}
              />
              <SecondaryButton
                label="Create Account"
                onPress={() => router.push('/register')}
                style={styles.fullWidth}
              />
            </>
          )}
        </View>

        {user ? (
          <>
            {/* Verified Identity Card (matches Stitch User Profile) */}
            <View style={[styles.sectionCard, Shadow.card]}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Verified Identity</Text>
                <Pressable onPress={() => router.push('/verification-status')}>
                  <Text style={styles.manageLink}>Manage</Text>
                </Pressable>
              </View>
              <View style={styles.chipsWrap}>
                <View
                  style={[
                    styles.idChip,
                    profile?.isGovernmentIdVerified && styles.idChipDone,
                  ]}>
                  <MaterialIcons
                    name={profile?.isGovernmentIdVerified ? 'verified-user' : 'schedule'}
                    size={14}
                    color={
                      profile?.isGovernmentIdVerified
                        ? Palette.onSuccessContainer
                        : Palette.onSurfaceVariant
                    }
                  />
                  <Text style={styles.idChipText}>
                    Aadhaar {profile?.isGovernmentIdVerified ? 'Verified' : 'Pending'}
                  </Text>
                </View>
                <View
                  style={[
                    styles.idChip,
                    profile?.isDriverLicenseVerified && styles.idChipDone,
                  ]}>
                  <MaterialIcons
                    name={profile?.isDriverLicenseVerified ? 'badge' : 'schedule'}
                    size={14}
                    color={
                      profile?.isDriverLicenseVerified
                        ? Palette.onSuccessContainer
                        : Palette.onSurfaceVariant
                    }
                  />
                  <Text style={styles.idChipText}>
                    DL {profile?.isDriverLicenseVerified ? 'Verified' : 'Pending'}
                  </Text>
                </View>
                <View style={[styles.idChip, Boolean(profile?.phoneNumber) && styles.idChipDone]}>
                  <MaterialIcons
                    name={profile?.phoneNumber ? 'check-circle' : 'phone-iphone'}
                    size={14}
                    color={
                      profile?.phoneNumber
                        ? Palette.onSuccessContainer
                        : Palette.onSurfaceVariant
                    }
                  />
                  <Text style={styles.idChipText}>
                    Phone {profile?.phoneNumber ? 'Verified' : 'Pending'}
                  </Text>
                </View>
              </View>
            </View>

            {/* Ride Preferences Chips (matches Stitch User Profile) */}
            <View style={[styles.sectionCard, Shadow.card]}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Ride Preferences</Text>
                <Text style={styles.menuSub}>Tap to toggle</Text>
              </View>
              <View style={styles.chipsWrap}>
                {RIDE_PREF_OPTIONS.map((pref) => {
                  const active = (profile?.ridePreferences ?? []).includes(pref);
                  return (
                    <Pressable
                      key={pref}
                      onPress={() => handleTogglePref(pref)}
                      style={[styles.prefChip, active && styles.prefChipActive]}>
                      <Text style={[styles.prefChipText, active && styles.prefChipTextActive]}>
                        {pref}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={[styles.sectionCard, Shadow.card]}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>
                  My Reviews ({profile?.ratingCount ?? recentReviews.length})
                </Text>
                <Pressable
                  onPress={() =>
                    router.push({ pathname: '/pooler-profile', params: { uid: user.uid } })
                  }>
                  <Text style={styles.manageLink}>See all</Text>
                </Pressable>
              </View>
              {recentReviews.length === 0 ? (
                <Text style={styles.menuSub}>
                  Ratings and feedback from completed trips will appear here.
                </Text>
              ) : (
                recentReviews.map((review) => (
                  <View key={review.id} style={styles.reviewMini}>
                    <View style={styles.sectionHeader}>
                      <Text style={styles.menuTitle}>{review.reviewerSnapshot.fullName}</Text>
                      <Text style={styles.reviewMiniStar}>{review.rating} ★</Text>
                    </View>
                    <Text style={styles.menuSub}>{review.routeLabel}</Text>
                    {review.comment ? <Text style={styles.reviewMiniComment}>{review.comment}</Text> : null}
                  </View>
                ))
              )}
            </View>

            <View style={[styles.menuCard, Shadow.card]}>
              {MENU_ITEMS.map((item, idx) => (
                <Pressable
                  key={item.route}
                  onPress={() => router.push(item.route)}
                  style={[styles.menuRow, idx > 0 && styles.menuBorder]}>
                  <View style={[styles.menuIcon, { backgroundColor: item.bg }]}>
                    <MaterialIcons name={item.icon} size={20} color={item.tint} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={styles.menuTitle}>{item.label}</Text>
                    <Text style={styles.menuSub}>{item.sub}</Text>
                  </View>
                  <MaterialIcons name="chevron-right" size={20} color={Palette.onSurfaceVariant} />
                </Pressable>
              ))}
            </View>

            <SecondaryButton
              label="Sign Out"
              onPress={handleSignOut}
              leftIcon={<MaterialIcons name="logout" size={18} color={Palette.onSurface} />}
            />
          </>
        ) : (
          <Pressable
            onPress={() => router.push('/safety-sos')}
            style={[styles.menuCard, Shadow.card]}>
            <View style={styles.menuRow}>
              <View style={[styles.menuIcon, { backgroundColor: Palette.errorContainer }]}>
                <MaterialIcons name="shield" size={20} color={Palette.error} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.menuTitle}>Safety Center &amp; SOS</Text>
                <Text style={styles.menuSub}>Quick dial 112 / 108 emergency services</Text>
              </View>
              <MaterialIcons name="chevron-right" size={20} color={Palette.onSurfaceVariant} />
            </View>
          </Pressable>
        )}
      </IosScrollView>

      {/* Edit Profile Modal (syncs public profile + owner-only private/account) */}
      <Modal
        visible={editModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setEditModalOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.sectionHeader}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <Pressable onPress={() => setEditModalOpen(false)} accessibilityLabel="Close edit profile">
                <MaterialIcons name="close" size={22} color={Palette.onSurfaceVariant} />
              </Pressable>
            </View>

            <View style={styles.modalField}>
              <Text style={styles.modalLabel}>Full Name</Text>
              <TextInput
                value={editName}
                onChangeText={setEditName}
                placeholder="Your full name"
                placeholderTextColor={Palette.onSurfaceVariant}
                style={styles.modalInput}
              />
            </View>

            <View style={styles.modalField}>
              <Text style={styles.modalLabel}>Phone Number (Private)</Text>
              <TextInput
                value={editPhone}
                onChangeText={setEditPhone}
                placeholder="Enter mobile number"
                placeholderTextColor={Palette.onSurfaceVariant}
                keyboardType="phone-pad"
                style={styles.modalInput}
              />
              <Text style={styles.menuSub}>
                Used for direct phone calls with your matched co-traveller.
              </Text>
            </View>

            <View style={styles.modalField}>
              <Text style={styles.modalLabel}>Short Bio</Text>
              <TextInput
                value={editBio}
                onChangeText={setEditBio}
                placeholder="e.g. Daily highway commuter, loves calm rides"
                placeholderTextColor={Palette.onSurfaceVariant}
                multiline
                maxLength={280}
                style={[styles.modalInput, styles.modalTextArea]}
              />
            </View>

            <PrimaryButton
              label="Save Changes"
              onPress={handleSaveProfile}
              loading={isSavingProfile}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
    gap: 2,
  },
  gearBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  manageLink: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.primary },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  idChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
  },
  idChipDone: { backgroundColor: Palette.successContainer },
  idChipText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSurface },
  prefChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  prefChipActive: { backgroundColor: Palette.primaryContainer, borderColor: Palette.primary },
  prefChipText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceMuted },
  prefChipTextActive: { color: Palette.onPrimaryContainer },
  title: { fontFamily: FontFamily.bold, fontSize: 24, color: Palette.onSurface },
  subtitle: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingBottom: Spacing.navClearance,
    gap: Spacing.lg,
  },
  profileCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  avatarWrap: { position: 'relative' },
  avatar: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 2,
    borderColor: Palette.primaryContainer,
  },
  avatarFallback: { backgroundColor: Palette.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: FontFamily.bold, fontSize: 26, color: Palette.onPrimaryContainer },
  editBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Palette.primary,
    borderWidth: 2,
    borderColor: Palette.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameBlock: { alignItems: 'center', gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontFamily: FontFamily.bold, fontSize: 20, color: Palette.onSurface, textAlign: 'center' },
  email: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant, textAlign: 'center' },
  idTag: { fontFamily: FontFamily.monoSemiBold, fontSize: 11, color: Palette.primary, marginTop: 2 },
  bio: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 18,
    color: Palette.onSurfaceMuted,
    textAlign: 'center',
    marginTop: 4,
  },
  editProfileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
    marginTop: Spacing.xs,
  },
  editProfileText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onPrimaryContainer },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Palette.surfaceCard,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  modalTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface },
  modalField: { gap: 4 },
  modalLabel: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  modalInput: {
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
  },
  modalTextArea: { minHeight: 80, textAlignVertical: 'top' },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, width: '100%', paddingTop: Spacing.xs },
  statBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
  },
  statVal: { fontFamily: FontFamily.bold, fontSize: 17, color: Palette.onSurface },
  statLabel: { fontFamily: FontFamily.regular, fontSize: 11, color: Palette.onSurfaceVariant },
  menuCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    overflow: 'hidden',
  },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md },
  menuBorder: { borderTopWidth: 1, borderTopColor: Palette.outlineVariant },
  menuIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  menuTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  menuSub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  reviewMini: {
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    gap: 2,
  },
  reviewMiniStar: { fontFamily: FontFamily.bold, fontSize: 12, color: Palette.onAmberContainer },
  reviewMiniComment: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurface },
  fullWidth: { alignSelf: 'stretch' },
});
