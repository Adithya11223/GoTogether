import { MaterialIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { BrandText } from '@/components/ui/BrandWordmark';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import { usePublish } from '@/providers/PublishProvider';
import { getDriverRides } from '@/services/rides';
import { getUserVehicles } from '@/services/users';
import { Vehicle } from '@/types/models';

export default function PublishSelectVehicleScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user, profile } = useAuth();
  const { selectedVehicle, setSelectedVehicle } = usePublish();

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [activeRideByVehicle, setActiveRideByVehicle] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);

  const loadData = useCallback(async () => {
    if (!user) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    try {
      const [userVehicles, driverRides] = await Promise.all([
        getUserVehicles(user.uid),
        getDriverRides(user.uid),
      ]);
      const busyMap: Record<string, string> = {};
      for (const r of driverRides) {
        if (r.status === 'active' || r.status === 'full' || r.status === 'in_progress') {
          busyMap[r.vehicleId] = r.id;
        }
      }
      for (const v of userVehicles) {
        if (v.activeRideId && !busyMap[v.id]) {
          busyMap[v.id] = v.activeRideId;
        }
      }
      setVehicles(userVehicles);
      setActiveRideByVehicle(busyMap);

      // Auto-select first available vehicle if none selected yet
      if (!selectedVehicle || busyMap[selectedVehicle.id]) {
        const firstFree = userVehicles.find((v) => !busyMap[v.id]) ?? null;
        setSelectedVehicle(firstFree);
      }
    } catch (err) {
      console.warn('Failed to load vehicles:', err);
    } finally {
      setIsLoading(false);
    }
  }, [user, selectedVehicle, setSelectedVehicle]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const hasGovId = Boolean(profile?.isGovernmentIdVerified);
  const hasDl = Boolean(profile?.isDriverLicenseVerified);
  const canPublish = hasGovId && hasDl;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Publish a Ride"
        subtitle="Select which vehicle you're driving"
        rightElement={
          canPublish ? (
            <View style={styles.verifiedBadge}>
              <MaterialIcons name="verified-user" size={14} color={Palette.onSuccessContainer} />
              <Text style={styles.verifiedText}>Verified</Text>
            </View>
          ) : undefined
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {user && !canPublish ? (
          <Pressable
            onPress={() => router.push('/verification-status')}
            style={[
              styles.addCard,
              { backgroundColor: Palette.amberContainer, borderColor: Palette.amberBike },
            ]}>
            <View style={styles.addLeft}>
              <MaterialIcons name="verified-user" size={22} color={Palette.onAmberContainer} />
              <View style={styles.flex}>
                <Text style={[styles.addTitle, { color: Palette.onAmberContainer }]}>
                  Verify Aadhaar &amp; DL to Publish
                </Text>
                <Text style={[styles.addSub, { color: Palette.onAmberContainer }]}>
                  {!hasGovId && !hasDl
                    ? 'Government ID & Driving License required for hosts.'
                    : !hasGovId
                      ? 'Government ID (Aadhaar) verification required.'
                      : 'Driving License verification required.'}
                </Text>
              </View>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={Palette.onAmberContainer} />
          </Pressable>
        ) : null}
        {user ? (
          <View style={styles.memberStrip}>
            <View style={styles.memberLeft}>
              <Avatar
                uid={user.uid}
                uri={profile?.photoURL}
                name={profile?.fullName || user.displayName || 'GT'}
                size={40}
              />
              <View style={styles.memberInfo}>
                <Text style={styles.memberName} numberOfLines={1}>
                  {profile?.fullName || user.displayName || 'GoTogether Member'}
                </Text>
                <Text style={styles.memberSub}>
                  {vehicles.length} {vehicles.length === 1 ? 'vehicle' : 'vehicles'} saved
                </Text>
              </View>
            </View>
            <View style={styles.readyBadge}>
              <Text style={styles.readyText}>Ready</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Your Registered Vehicles</Text>
            <Text style={styles.sectionCount}>{vehicles.length} saved</Text>
          </View>

          {!user ? (
            <View style={[styles.emptyCard, Shadow.card]}>
              <Text style={styles.emptyTitle}>Sign in to publish a ride</Text>
              <Text style={styles.emptyDesc}>
                Add your car or bike once, then share intercity or 2 km+ rides anytime.
              </Text>
              <PrimaryButton label="Sign In" onPress={() => router.push('/login')} />
            </View>
          ) : isLoading ? (
            <View style={[styles.emptyCard, Shadow.card]}>
              <ActivityIndicator color={Palette.primary} />
              <Text style={styles.emptyDesc}>Loading your vehicles...</Text>
            </View>
          ) : vehicles.length === 0 ? (
            <View style={[styles.emptyCard, Shadow.card]}>
              <View style={styles.emptyIcon}>
                <MaterialIcons name="directions-car" size={26} color={Palette.primary} />
              </View>
              <Text style={styles.emptyTitle}>No vehicles added yet</Text>
              <BrandText style={styles.emptyDesc}>
                Register your car, SUV, or bike to publish your first ride on GoTogether.
              </BrandText>
            </View>
          ) : (
            <View style={styles.list}>
              {vehicles.map((vehicle) => {
                const activeRideId = activeRideByVehicle[vehicle.id];
                const blocked = Boolean(activeRideId);
                const isBike = vehicle.type === 'bike';
                const selected = selectedVehicle?.id === vehicle.id && !blocked;

                return (
                  <Pressable
                    key={vehicle.id}
                    disabled={blocked}
                    onPress={() => setSelectedVehicle(vehicle)}
                    style={[
                      styles.vehicleCard,
                      Shadow.card,
                      selected && styles.vehicleCardSelected,
                      blocked && styles.vehicleCardBlocked,
                    ]}>
                    <Image
                      source={
                        vehicle.photoURL
                          ? { uri: vehicle.photoURL }
                          : isBike
                            ? require('@/assets/images/vehicle-bike.jpg')
                            : require('@/assets/images/vehicle-car.jpg')
                      }
                      style={[styles.vehicleImg, blocked && styles.grayscale]}
                      resizeMode="cover"
                    />
                    <View style={styles.vehicleBody}>
                      <View style={styles.vehicleTopRow}>
                        <Text
                          style={[
                            styles.vehicleName,
                            blocked && { color: Palette.onSurfaceVariant },
                          ]}
                          numberOfLines={1}>
                          {vehicle.make} {vehicle.model}
                        </Text>
                        {blocked ? (
                          <View style={styles.blockedBadge}>
                            <MaterialIcons name="block" size={13} color={Palette.error} />
                            <Text style={styles.blockedText}>Blocked</Text>
                          </View>
                        ) : (
                          <MaterialIcons
                            name={selected ? 'check-circle' : 'radio-button-unchecked'}
                            size={22}
                            color={selected ? Palette.primary : Palette.outline}
                          />
                        )}
                      </View>
                      <View style={styles.metaRow}>
                        <View style={[styles.typeBadge, isBike ? styles.bikeBadge : styles.carBadge]}>
                          <Text
                            style={[
                              styles.typeBadgeText,
                              isBike ? styles.bikeBadgeText : styles.carBadgeText,
                            ]}>
                            {isBike
                              ? 'Bike Pool'
                              : `${vehicle.totalSeatingCapacity ?? vehicle.maxSeats + 1}-Seater`}
                          </Text>
                        </View>
                        <Text style={styles.plateText}>{vehicle.plateNumber}</Text>
                      </View>
                      <Text style={[styles.vehicleSub, blocked && { color: Palette.error }]}>
                        {blocked
                          ? 'Already assigned to an active ride'
                          : isBike
                            ? `1 pillion seat${vehicle.extraHelmetProvided ? ' • Spare helmet' : ''}`
                            : `${vehicle.maxSeats} passenger seats • ${vehicle.color}`}
                      </Text>
                      {blocked && activeRideId ? (
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            router.push({
                              pathname: '/manage-published-ride',
                              params: { rideId: activeRideId },
                            });
                          }}
                          style={styles.manageShortcutBtn}>
                          <Text style={styles.manageShortcutText}>Manage Active Ride</Text>
                          <MaterialIcons name="chevron-right" size={16} color={Palette.primary} />
                        </Pressable>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {user ? (
          <Pressable
            onPress={() => router.push('/add-vehicle')}
            style={styles.addCard}>
            <View style={styles.addLeft}>
              <View style={styles.addIcon}>
                <MaterialIcons name="add" size={22} color={Palette.onPrimaryContainer} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.addTitle}>Add Another Vehicle</Text>
                <Text style={styles.addSub}>Register a 5/6/7/8-seater car or bike</Text>
              </View>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={Palette.onSurfaceVariant} />
          </Pressable>
        ) : null}
      </ScrollView>

      {user ? (
        <View style={styles.footer}>
          {canPublish ? (
            <PrimaryButton
              label={
                selectedVehicle
                  ? `Continue with ${selectedVehicle.make} ${selectedVehicle.model}`
                  : 'Select a Vehicle'
              }
              disabled={!selectedVehicle}
              onPress={() => router.push('/publish-step-1')}
              rightIcon={<MaterialIcons name="arrow-forward" size={18} color={Palette.onPrimary} />}
            />
          ) : (
            <PrimaryButton
              label="Verify Aadhaar & DL to Continue"
              onPress={() => router.push('/verification-status')}
              rightIcon={<MaterialIcons name="verified-user" size={18} color={Palette.onPrimary} />}
            />
          )}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
  },
  verifiedText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.onSuccessContainer,
  },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  memberStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.primaryContainer,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  memberLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, flex: 1 },
  avatar: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: Palette.primary },
  avatarFallback: {
    backgroundColor: Palette.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.primary },
  memberInfo: { flex: 1 },
  memberName: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onPrimaryContainer },
  memberSub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  readyBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  readyText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.primary },
  section: { gap: Spacing.md },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  sectionCount: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  list: { gap: Spacing.md },
  vehicleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  vehicleCardSelected: { borderWidth: 2, borderColor: Palette.primary },
  vehicleCardBlocked: { opacity: 0.72, backgroundColor: Palette.surfaceMuted },
  vehicleImg: {
    width: 78,
    height: 64,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  grayscale: { opacity: 0.6 },
  vehicleBody: { flex: 1, gap: 4, minWidth: 0 },
  vehicleTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs,
  },
  vehicleName: { flex: 1, fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  blockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Palette.errorContainer,
  },
  blockedText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.error },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexWrap: 'wrap' },
  typeBadge: { paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: Radius.full },
  carBadge: { backgroundColor: Palette.surfaceMuted },
  bikeBadge: { backgroundColor: Palette.amberContainer },
  typeBadgeText: { fontFamily: FontFamily.semiBold, fontSize: 11 },
  carBadgeText: { color: Palette.onSurfaceMuted },
  bikeBadgeText: { color: Palette.onAmberContainer },
  plateText: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  vehicleSub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  manageShortcutBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 6,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  manageShortcutText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.onPrimaryContainer,
  },
  emptyCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  emptyIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontFamily: FontFamily.bold, fontSize: 16, color: Palette.onSurface },
  emptyDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 18,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: Palette.outline,
    backgroundColor: Palette.surfaceCard,
    padding: Spacing.md,
  },
  addLeft: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, flex: 1 },
  addIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  addSub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
