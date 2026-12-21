import { MaterialIcons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandText } from '@/components/ui/BrandWordmark';
import { ErrorStateCard } from '@/components/ui/ErrorStateCard';
import { GoTogetherLoader, SkeletonCardList } from '@/components/ui/GoTogetherLoader';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { deleteVehicle, getUserVehicles } from '@/services/users';
import { Vehicle } from '@/types/models';
import { getFriendlyErrorMessage, logError } from '@/utils/errors';

export default function ProfileVehiclesScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user, profile } = useAuth();
  const hasGovId = Boolean(profile?.isGovernmentIdVerified);
  const hasDl = Boolean(profile?.isDriverLicenseVerified);
  const canAddVehicle = hasGovId && hasDl;
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(user));
  const [loadError, setLoadError] = useState<unknown>(null);

  const loadVehicles = useCallback(async () => {
    if (!user) return;
    try {
      const list = await getUserVehicles(user.uid);
      setVehicles(list);
      setLoadError(null);
    } catch (err) {
      logError('ProfileVehicles.load', err);
      setLoadError(err);
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadVehicles();
    }, [loadVehicles])
  );

  const handleDelete = (vehicle: Vehicle) => {
    if (vehicle.activeRideId) {
      Alert.alert(
        'Vehicle in use',
        'Complete or cancel the active ride assigned to this vehicle before removing it.'
      );
      return;
    }
    Alert.alert(
      'Remove vehicle?',
      `Remove ${vehicle.make} ${vehicle.model} (${vehicle.plateNumber}) from your account?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteVehicle(vehicle.id);
              await loadVehicles();
            } catch (err) {
              Alert.alert(
                'Could not remove vehicle',
                getFriendlyErrorMessage(err, 'Unable to remove vehicle.')
              );
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="My Vehicles"
        subtitle={`${vehicles.length} saved`}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {user && !canAddVehicle ? (
          <Pressable
            onPress={() => router.push('/verification-status')}
            style={[
              styles.card,
              { backgroundColor: Palette.amberContainer, borderColor: Palette.amberBike },
            ]}>
            <MaterialIcons name="verified-user" size={22} color={Palette.onAmberContainer} />
            <View style={styles.flex}>
              <Text
                style={{
                  fontFamily: FontFamily.semiBold,
                  fontSize: 13,
                  color: Palette.onAmberContainer,
                }}>
                Verify Aadhaar &amp; DL to add a vehicle
              </Text>
              <Text
                style={{
                  fontFamily: FontFamily.regular,
                  fontSize: 12,
                  color: Palette.onAmberContainer,
                }}>
                {!hasGovId && !hasDl
                  ? 'Government ID & Driving License required.'
                  : !hasGovId
                    ? 'Government ID (Aadhaar) verification required.'
                    : 'Driving License verification required.'}
              </Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={Palette.onAmberContainer} />
          </Pressable>
        ) : null}
        {isLoading ? (
          <View style={{ gap: Spacing.md }}>
            <GoTogetherLoader variant="inline" label="Loading your garage..." />
            <SkeletonCardList count={2} />
          </View>
        ) : loadError ? (
          <ErrorStateCard
            error={loadError}
            onRetry={() => {
              setIsLoading(true);
              setLoadError(null);
              loadVehicles();
            }}
          />
        ) : vehicles.length === 0 ? (
          <View style={[styles.emptyCard, Shadow.card]}>
            <View style={styles.emptyIcon}>
              <MaterialIcons name="directions-car" size={26} color={Palette.primary} />
            </View>
            <Text style={styles.emptyTitle}>No vehicles saved yet</Text>
            <BrandText style={styles.emptyDesc}>
              Register your car, SUV, or bike to start publishing rides on GoTogether.
            </BrandText>
          </View>
        ) : (
          vehicles.map((vehicle) => {
            const isBike = vehicle.type === 'bike';
            const isLocked = Boolean(vehicle.activeRideId);
            return (
              <Pressable
                key={vehicle.id}
                onPress={() =>
                  router.push({ pathname: '/add-vehicle', params: { vehicleId: vehicle.id } })
                }
                style={({ pressed }) => [styles.card, Shadow.card, pressed && styles.cardPressed]}>
                <Image
                  source={
                    vehicle.photoURL
                      ? { uri: vehicle.photoURL }
                      : isBike
                        ? require('@/assets/images/vehicle-bike.jpg')
                        : require('@/assets/images/vehicle-car.jpg')
                  }
                  style={styles.img}
                  resizeMode="cover"
                />
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={1}>
                    {vehicle.make} {vehicle.model}
                  </Text>
                  <View style={styles.tagRow}>
                    <View style={[styles.badge, isBike ? styles.bikeBadge : styles.carBadge]}>
                      <Text style={[styles.badgeText, isBike ? styles.bikeText : styles.carText]}>
                        {isBike
                          ? 'Bike Pool'
                          : `${vehicle.totalSeatingCapacity ?? vehicle.maxSeats + 1}-Seater`}
                      </Text>
                    </View>
                    <Text style={styles.plate}>{vehicle.plateNumber}</Text>
                    {isLocked ? (
                      <View style={styles.lockedBadge}>
                        <Text style={styles.lockedText}>On Active Ride</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.sub}>
                    {vehicle.color}
                    {vehicle.year ? ` • ${vehicle.year}` : ''}
                  </Text>
                </View>
                <View style={styles.actionsCol}>
                  <Pressable
                    onPress={() =>
                      router.push({ pathname: '/add-vehicle', params: { vehicleId: vehicle.id } })
                    }
                    accessibilityLabel="Edit vehicle"
                    style={styles.editBtn}>
                    <MaterialIcons name="edit" size={18} color={Palette.primary} />
                  </Pressable>
                  <Pressable
                    onPress={() => handleDelete(vehicle)}
                    accessibilityLabel="Remove vehicle"
                    style={[styles.delBtn, isLocked && styles.delBtnDisabled]}>
                    <MaterialIcons
                      name={isLocked ? 'lock' : 'delete-outline'}
                      size={18}
                      color={isLocked ? Palette.onSurfaceVariant : Palette.error}
                    />
                  </Pressable>
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>

      <View style={styles.footer}>
        {canAddVehicle ? (
          <PrimaryButton
            label="Add Vehicle"
            onPress={() => router.push('/add-vehicle')}
            leftIcon={<MaterialIcons name="add" size={20} color={Palette.onPrimary} />}
          />
        ) : (
          <PrimaryButton
            label="Verify Aadhaar & DL to Add Vehicle"
            onPress={() => router.push('/verification-status')}
            leftIcon={<MaterialIcons name="verified-user" size={20} color={Palette.onPrimary} />}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1, gap: 4, minWidth: 0 },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.lg, gap: Spacing.md },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  cardPressed: {
    borderColor: Palette.primary,
  },
  actionsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  img: { width: 76, height: 60, borderRadius: Radius.sm, borderWidth: 1, borderColor: Palette.outlineVariant },
  name: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  badge: { paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: Radius.full },
  carBadge: { backgroundColor: Palette.primaryContainer },
  bikeBadge: { backgroundColor: Palette.amberContainer },
  badgeText: { fontFamily: FontFamily.semiBold, fontSize: 11 },
  carText: { color: Palette.onPrimaryContainer },
  bikeText: { color: Palette.onAmberContainer },
  plate: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  sub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  delBtn: {
    width: 36,
    height: 36,
    borderRadius: 19,
    backgroundColor: Palette.errorContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delBtnDisabled: {
    backgroundColor: Palette.surfaceMuted,
  },
  lockedBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Palette.amberContainer,
  },
  lockedText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    color: Palette.onAmberContainer,
  },
  emptyCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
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
  emptyDesc: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant, textAlign: 'center' },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
