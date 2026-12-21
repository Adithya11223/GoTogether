import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import { usePublish } from '@/providers/PublishProvider';
import { ensurePermission } from '@/services/permissions';
import { uploadImageAsync } from '@/services/storage';
import { addVehicle, getVehicleById, updateVehicle } from '@/services/users';
import { VehicleType } from '@/types/models';
import { getFriendlyFirebaseError } from '@/utils/error-messages';
import { hapticSuccess } from '@/utils/haptics';
import { useAppSound } from '@/utils/sounds';
import { formatZodError, vehicleSchema } from '@/utils/validators';

const CAR_CAPACITIES = [
  { total: 5, passengerSeats: 4, label: '5-Seater', sub: '4 seats' },
  { total: 6, passengerSeats: 5, label: '6-Seater', sub: '5 seats' },
  { total: 7, passengerSeats: 6, label: '7-Seater', sub: '6 seats' },
  { total: 8, passengerSeats: 7, label: '8-Seater', sub: '7 seats' },
];

const COMFORT_OPTIONS = ['AC Cabin', 'Boot Space', 'No Smoking', 'Pets Allowed'];

export default function AddVehicleScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const playSaved = useAppSound('itemSaved');
  const { vehicleId } = useLocalSearchParams<{ vehicleId?: string }>();
  const isEditing = Boolean(vehicleId);
  const { user, profile } = useAuth();
  const hasGovId = Boolean(profile?.isGovernmentIdVerified);
  const hasDl = Boolean(profile?.isDriverLicenseVerified);
  const canAddVehicle = hasGovId && hasDl;
  const { setSelectedVehicle } = usePublish();

  const [vehicleType, setVehicleType] = useState<VehicleType>('car');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [color, setColor] = useState('');
  const [year, setYear] = useState('');
  const [capacity, setCapacity] = useState(5);
  const [seatStyle, setSeatStyle] = useState<'captain' | 'bench'>('captain');
  const [drivingSide, setDrivingSide] = useState<'rhd' | 'lhd'>('rhd');
  const [comfortTags, setComfortTags] = useState<string[]>(['AC Cabin', 'Boot Space', 'No Smoking']);
  const [extraHelmet, setExtraHelmet] = useState(true);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [existingPhotoUrl, setExistingPhotoUrl] = useState<string | undefined>(undefined);
  const [photoBase64, setPhotoBase64] = useState<string | undefined>(undefined);
  const [photoMimeType, setPhotoMimeType] = useState<string | undefined>(undefined);
  const [isLoadingVehicle, setIsLoadingVehicle] = useState(Boolean(vehicleId));
  const [isOnActiveRide, setIsOnActiveRide] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!vehicleId) return;
    let active = true;
    getVehicleById(vehicleId)
      .then((v) => {
        if (!active || !v) return;
        setVehicleType(v.type);
        setMake(v.make || '');
        setModel(v.model || '');
        setPlateNumber(v.plateNumber || '');
        setColor(v.color || '');
        setYear(v.year ? String(v.year) : '');
        setCapacity(v.totalSeatingCapacity || (v.type === 'bike' ? 2 : v.maxSeats + 1));
        if (v.seatStyle) setSeatStyle(v.seatStyle);
        if (v.drivingSide) setDrivingSide(v.drivingSide);
        if (v.comfortTags) setComfortTags(v.comfortTags);
        if (typeof v.extraHelmetProvided === 'boolean') setExtraHelmet(v.extraHelmetProvided);
        if (v.photoURL) {
          setPhotoUri(v.photoURL);
          setExistingPhotoUrl(v.photoURL);
        }
        setIsOnActiveRide(Boolean(v.activeRideId));
      })
      .finally(() => {
        if (active) setIsLoadingVehicle(false);
      });
    return () => {
      active = false;
    };
  }, [vehicleId]);

  const toggleComfort = (tag: string) => {
    setComfortTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const selectedCarCap = CAR_CAPACITIES.find((c) => c.total === capacity) ?? CAR_CAPACITIES[0];

  const handlePickPhoto = async () => {
    const allowed = await ensurePermission('photos');
    if (!allowed) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.75,
      base64: true,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      const asset = result.assets[0];
      setPhotoUri(asset.uri);
      setPhotoBase64(asset.base64 ?? undefined);
      setPhotoMimeType(asset.mimeType ?? undefined);
    }
  };

  const handleSave = async () => {
    if (!user) {
      Alert.alert('Sign in required', 'Please sign in to register your vehicle.', [
        { text: 'Sign In', onPress: () => router.push('/login') },
        { text: 'Cancel', style: 'cancel' },
      ]);
      return;
    }

    if (!isEditing && !canAddVehicle) {
      Alert.alert(
        'Verification Required',
        'Verify both your Government ID (Aadhaar) and Driving License before adding a vehicle.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Verify Now', onPress: () => router.push('/verification-status') },
        ]
      );
      return;
    }

    if (!make.trim() || !model.trim()) {
      Alert.alert('Vehicle details missing', 'Enter your vehicle make and model.');
      return;
    }
    if (!plateNumber.trim()) {
      Alert.alert('Registration number missing', 'Enter your vehicle number plate.');
      return;
    }
    if (!color.trim()) {
      Alert.alert('Color missing', 'Enter your vehicle color so passengers can spot you.');
      return;
    }

    const parsedYear = year.trim() ? Number(year.trim()) : undefined;
    const validation = vehicleSchema.safeParse({
      type: vehicleType,
      make,
      model,
      color,
      plateNumber,
      year: parsedYear,
      maxSeats: vehicleType === 'bike' ? 1 : selectedCarCap.passengerSeats,
      totalSeatingCapacity: vehicleType === 'bike' ? 2 : selectedCarCap.total,
      seatStyle: vehicleType === 'car' ? seatStyle : undefined,
      drivingSide: vehicleType === 'car' ? drivingSide : undefined,
      comfortTags: vehicleType === 'car' ? comfortTags : undefined,
      extraHelmetProvided: vehicleType === 'bike' ? extraHelmet : undefined,
    });
    if (!validation.success) {
      Alert.alert('Check vehicle details', formatZodError(validation.error));
      return;
    }

    setIsSaving(true);
    try {
      let uploadedPhotoURL: string | undefined = existingPhotoUrl;
      const isNewLocalPhoto = Boolean(photoUri && photoUri !== existingPhotoUrl);
      if (isNewLocalPhoto && photoUri) {
        try {
          uploadedPhotoURL = await uploadImageAsync({
            uri: photoUri,
            storagePath: `vehicles/${user.uid}/${Date.now()}.jpg`,
            purpose: 'vehicle',
            base64: photoBase64,
            mimeType: photoMimeType,
          });
        } catch (uploadErr) {
          setIsSaving(false);
          Alert.alert(
            'Vehicle photo upload failed',
            uploadErr instanceof Error
              ? uploadErr.message
              : 'Unable to upload your vehicle photo. Try picking another image.'
          );
          return;
        }
      }

      if (isEditing && vehicleId) {
        const updated = await updateVehicle(vehicleId, {
          ...validation.data,
          photoURL: uploadedPhotoURL,
        });
        setSelectedVehicle(updated);
        hapticSuccess();
        playSaved();
        Alert.alert(
          'Vehicle updated',
          `${updated.make} ${updated.model} changes are saved${isOnActiveRide ? ' and synced to your active ride.' : '.'}`,
          [{ text: 'OK', onPress: () => router.back() }]
        );
      } else {
        const saved = await addVehicle({
          ownerId: user.uid,
          ...validation.data,
          photoURL: uploadedPhotoURL,
        });

        setSelectedVehicle(saved);
        hapticSuccess();
        playSaved();
        Alert.alert('Vehicle added', `${saved.make} ${saved.model} is saved and ready to publish.`, [
          { text: 'OK', onPress: () => router.back() },
        ]);
      }
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error ?? '');
      if (
        !isEditing &&
        !canAddVehicle &&
        (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions'))
      ) {
        Alert.alert(
          'Verification Required',
          'Please verify both your Government ID (Aadhaar) and Driving License before adding a vehicle.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Verify Now', onPress: () => router.push('/verification-status') },
          ]
        );
      } else {
        Alert.alert(
          'Could not save vehicle',
          getFriendlyFirebaseError(error, 'Please try again in a moment.')
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoadingVehicle) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenHeader title="Edit Vehicle" subtitle="Loading saved details..." />
        <View style={[styles.flex, { alignItems: 'center', justifyContent: 'center' }]}>
          <ActivityIndicator size="large" color={Palette.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!isEditing && user && !canAddVehicle) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenHeader title="Add Vehicle" subtitle="Verification required" />
        <View
          style={{
            flex: 1,
            paddingHorizontal: Spacing.pageX,
            paddingTop: Spacing.xl,
          }}>
          <View
            style={[
              Shadow.card,
              {
                backgroundColor: Palette.surfaceCard,
                borderRadius: Radius.xl,
                borderWidth: 1,
                borderColor: Palette.outlineVariant,
                padding: Spacing.xl,
                alignItems: 'center',
                gap: Spacing.md,
              },
            ]}>
            <View
              style={{
                width: 60,
                height: 60,
                borderRadius: 30,
                backgroundColor: Palette.amberContainer,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <MaterialIcons name="verified-user" size={30} color={Palette.onAmberContainer} />
            </View>
            <Text
              style={{
                fontFamily: FontFamily.bold,
                fontSize: 18,
                color: Palette.onSurface,
                textAlign: 'center',
              }}>
              Verify Profile to Add a Vehicle
            </Text>
            <Text
              style={{
                fontFamily: FontFamily.regular,
                fontSize: 14,
                lineHeight: 20,
                color: Palette.onSurfaceVariant,
                textAlign: 'center',
              }}>
              Hosts must verify both Government ID (Aadhaar) and Driving License before registering
              a vehicle. Passengers booking seats do not need any documents.
            </Text>

            <View
              style={{
                alignSelf: 'stretch',
                borderRadius: Radius.lg,
                backgroundColor: Palette.surfaceMuted,
                borderWidth: 1,
                borderColor: Palette.outlineVariant,
                padding: Spacing.md,
                gap: Spacing.sm,
              }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                <MaterialIcons
                  name={hasGovId ? 'check-circle' : 'schedule'}
                  size={20}
                  color={hasGovId ? Palette.success : Palette.amberBike}
                />
                <Text
                  style={{
                    flex: 1,
                    fontFamily: FontFamily.semiBold,
                    fontSize: 13,
                    color: Palette.onSurface,
                  }}>
                  Government ID (Aadhaar)
                </Text>
                <Text
                  style={{
                    fontFamily: FontFamily.semiBold,
                    fontSize: 11,
                    color: hasGovId ? Palette.onSuccessContainer : Palette.onAmberContainer,
                  }}>
                  {hasGovId ? 'Verified' : 'Required'}
                </Text>
              </View>
              <View style={{ height: 1, backgroundColor: Palette.outlineVariant }} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                <MaterialIcons
                  name={hasDl ? 'check-circle' : 'schedule'}
                  size={20}
                  color={hasDl ? Palette.success : Palette.amberBike}
                />
                <Text
                  style={{
                    flex: 1,
                    fontFamily: FontFamily.semiBold,
                    fontSize: 13,
                    color: Palette.onSurface,
                  }}>
                  Driving License (DL)
                </Text>
                <Text
                  style={{
                    fontFamily: FontFamily.semiBold,
                    fontSize: 11,
                    color: hasDl ? Palette.onSuccessContainer : Palette.onAmberContainer,
                  }}>
                  {hasDl ? 'Verified' : 'Required'}
                </Text>
              </View>
            </View>

            <PrimaryButton
              label="Verify Documents Now"
              onPress={() => router.push('/verification-status')}
              style={{ alignSelf: 'stretch' }}
              rightIcon={<MaterialIcons name="arrow-forward" size={18} color={Palette.onPrimary} />}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title={isEditing ? 'Edit Vehicle' : 'Add Vehicle'}
        subtitle={
          isEditing
            ? isOnActiveRide
              ? 'On active ride • photo & details sync live'
              : 'Update photo or vehicle details'
            : 'Register a car or bike for pooling'
        }
        rightElement={
          <View
            style={[
              styles.rcBadge,
              !isEditing && !canAddVehicle && { backgroundColor: Palette.amberContainer },
            ]}>
            <Text
              style={[
                styles.rcBadgeText,
                !isEditing && !canAddVehicle && { color: Palette.onAmberContainer },
              ]}>
              {isEditing ? 'Editing' : canAddVehicle ? 'ID Verified' : 'Unverified'}
            </Text>
          </View>
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* Vehicle Type Selector */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>Vehicle Type</Text>
            <View style={styles.typeGrid}>
              <Pressable
                onPress={() => setVehicleType('car')}
                style={[styles.typeCard, vehicleType === 'car' && styles.typeCardCarActive]}>
                <MaterialIcons
                  name="directions-car"
                  size={22}
                  color={vehicleType === 'car' ? Palette.onPrimaryContainer : Palette.onSurfaceVariant}
                />
                <Text
                  style={[
                    styles.typeLabel,
                    vehicleType === 'car' && styles.typeLabelCarActive,
                  ]}>
                  Car / SUV
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setVehicleType('bike')}
                style={[styles.typeCard, vehicleType === 'bike' && styles.typeCardBikeActive]}>
                <MaterialIcons
                  name="two-wheeler"
                  size={22}
                  color={vehicleType === 'bike' ? Palette.onAmberContainer : Palette.onSurfaceVariant}
                />
                <Text
                  style={[
                    styles.typeLabel,
                    vehicleType === 'bike' && styles.typeLabelBikeActive,
                  ]}>
                  Bike
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Details Form */}
          <View style={[styles.card, Shadow.card]}>
            <Text style={styles.cardTitle}>Vehicle Details</Text>

            <View style={styles.row2}>
              <View style={[styles.fieldGroup, styles.flex]}>
                <Text style={styles.label}>Make</Text>
                <TextInput
                  value={make}
                  onChangeText={setMake}
                  placeholder={vehicleType === 'bike' ? 'Enter bike brand' : 'Enter car brand'}
                  placeholderTextColor={Palette.onSurfaceVariant}
                  style={styles.input}
                />
              </View>
              <View style={[styles.fieldGroup, styles.flex]}>
                <Text style={styles.label}>Model</Text>
                <TextInput
                  value={model}
                  onChangeText={setModel}
                  placeholder={vehicleType === 'bike' ? 'Enter bike model' : 'Enter car model'}
                  placeholderTextColor={Palette.onSurfaceVariant}
                  style={styles.input}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <View style={styles.labelRow}>
                <Text style={styles.label}>Registration Number</Text>
                <Text style={styles.privateHint}>Shown after booking</Text>
              </View>
              <TextInput
                value={plateNumber}
                onChangeText={setPlateNumber}
                placeholder="Enter registration number"
                placeholderTextColor={Palette.onSurfaceVariant}
                autoCapitalize="characters"
                style={[styles.input, styles.monoInput]}
              />
            </View>

            <View style={styles.row2}>
              <View style={[styles.fieldGroup, styles.flex]}>
                <Text style={styles.label}>Color</Text>
                <TextInput
                  value={color}
                  onChangeText={setColor}
                  placeholder="e.g. Silver"
                  placeholderTextColor={Palette.onSurfaceVariant}
                  style={styles.input}
                />
              </View>
              <View style={[styles.fieldGroup, styles.flex]}>
                <Text style={styles.label}>Model Year</Text>
                <TextInput
                  value={year}
                  onChangeText={(text) => setYear(text.replace(/[^0-9]/g, '').slice(0, 4))}
                  placeholder="e.g. 2024"
                  placeholderTextColor={Palette.onSurfaceVariant}
                  keyboardType="number-pad"
                  style={styles.input}
                />
              </View>
            </View>
          </View>

          {/* Front Photo Picker */}
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.labelRow}>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>Vehicle Front Photo</Text>
                <Text style={styles.helperText}>Front view showing headlights &amp; number plate</Text>
              </View>
              <View style={styles.photoPill}>
                <Text style={styles.photoPillText}>1 Photo</Text>
              </View>
            </View>

            {photoUri ? (
              <View style={styles.previewWrap}>
                <Image source={{ uri: photoUri }} style={styles.previewImg} resizeMode="cover" />
                <View style={styles.previewActions}>
                  <Pressable onPress={handlePickPhoto} style={styles.previewBtn}>
                    <Text style={styles.previewBtnText}>Replace</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setPhotoUri(null)}
                    accessibilityLabel="Remove photo"
                    style={styles.deleteBtn}>
                    <MaterialIcons name="delete" size={16} color={Palette.error} />
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable onPress={handlePickPhoto} style={styles.uploadBox}>
                <View style={styles.uploadIcon}>
                  <MaterialIcons name="photo-camera" size={24} color={Palette.onPrimaryContainer} />
                </View>
                <Text style={styles.uploadTitle}>Add Front-Side Photo</Text>
                <Text style={styles.helperText}>Tap to upload 1 photo (optional)</Text>
              </Pressable>
            )}
          </View>

          {/* Seating / Bike Helmet Config */}
          {vehicleType === 'car' ? (
            <>
              <View style={[styles.card, Shadow.card]}>
                <View style={styles.labelRow}>
                  <View>
                    <Text style={styles.cardTitle}>Cabin Configuration</Text>
                    <Text style={styles.helperText}>
                      {selectedCarCap.passengerSeats} passenger seats •{' '}
                      {seatStyle === 'captain' ? 'Captain' : 'Bench'} • {drivingSide.toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.photoPill}>
                    <Text style={styles.photoPillText}>{selectedCarCap.label}</Text>
                  </View>
                </View>

                <View style={styles.capGrid}>
                  {CAR_CAPACITIES.map((item) => {
                    const active = capacity === item.total;
                    return (
                      <Pressable
                        key={item.total}
                        onPress={() => setCapacity(item.total)}
                        style={[styles.capBtn, active && styles.capBtnActive]}>
                        <Text style={[styles.capLabel, active && styles.capLabelActive]}>
                          {item.label}
                        </Text>
                        <Text style={[styles.capSub, active && styles.capSubActive]}>{item.sub}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                {/* Seat Style (Row 2) */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Seat Style (Row 2)</Text>
                  <View style={styles.row2}>
                    <Pressable
                      onPress={() => setSeatStyle('captain')}
                      style={[
                        styles.miniToggle,
                        seatStyle === 'captain' && styles.miniToggleActive,
                      ]}>
                      <Text
                        style={[
                          styles.miniToggleText,
                          seatStyle === 'captain' && styles.miniToggleTextActive,
                        ]}>
                        Captain Seats
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setSeatStyle('bench')}
                      style={[
                        styles.miniToggle,
                        seatStyle === 'bench' && styles.miniToggleActive,
                      ]}>
                      <Text
                        style={[
                          styles.miniToggleText,
                          seatStyle === 'bench' && styles.miniToggleTextActive,
                        ]}>
                        Normal / Bench
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* Driving Side */}
                <View style={styles.fieldGroup}>
                  <Text style={styles.label}>Driving Side (Steering)</Text>
                  <View style={styles.row2}>
                    <Pressable
                      onPress={() => setDrivingSide('rhd')}
                      style={[
                        styles.miniToggle,
                        drivingSide === 'rhd' && styles.miniToggleActive,
                      ]}>
                      <Text
                        style={[
                          styles.miniToggleText,
                          drivingSide === 'rhd' && styles.miniToggleTextActive,
                        ]}>
                        Right-Hand (RHD)
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setDrivingSide('lhd')}
                      style={[
                        styles.miniToggle,
                        drivingSide === 'lhd' && styles.miniToggleActive,
                      ]}>
                      <Text
                        style={[
                          styles.miniToggleText,
                          drivingSide === 'lhd' && styles.miniToggleTextActive,
                        ]}>
                        Left-Hand (LHD)
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* Live Cabin Preview matching Stitch */}
                <View style={styles.previewCabin}>
                  <View style={styles.labelRow}>
                    <Text style={styles.previewLabel}>CABIN PREVIEW</Text>
                    <Text style={styles.previewMeta}>
                      {drivingSide.toUpperCase()} • {seatStyle === 'captain' ? 'Captain Row 2' : 'Bench Row 2'}
                    </Text>
                  </View>
                  <View style={styles.previewRow}>
                    {drivingSide === 'lhd' ? (
                      <>
                        <View style={styles.previewDriver}><Text style={styles.previewCellText}>Driver</Text></View>
                        <View style={styles.previewSeat}><Text style={styles.previewCellText}>A1</Text></View>
                      </>
                    ) : (
                      <>
                        <View style={styles.previewSeat}><Text style={styles.previewCellText}>A1</Text></View>
                        <View style={styles.previewDriver}><Text style={styles.previewCellText}>Driver</Text></View>
                      </>
                    )}
                  </View>
                  <View style={styles.previewRow}>
                    <View style={styles.previewSeat}>
                      <Text style={styles.previewCellText}>
                        {seatStyle === 'captain' ? 'B1 (Captain)' : 'B1'}
                      </Text>
                    </View>
                    {seatStyle === 'bench' && capacity !== 6 ? (
                      <View style={styles.previewSeat}><Text style={styles.previewCellText}>B2</Text></View>
                    ) : null}
                    <View style={styles.previewSeat}>
                      <Text style={styles.previewCellText}>
                        {seatStyle === 'captain' ? 'B2 (Captain)' : capacity === 6 ? 'B2' : 'B3'}
                      </Text>
                    </View>
                  </View>
                  {capacity >= 6 ? (
                    <View style={styles.previewRow}>
                      <View style={styles.previewSeat}><Text style={styles.previewCellText}>C1</Text></View>
                      {capacity >= 8 ? (
                        <View style={styles.previewSeat}><Text style={styles.previewCellText}>C2</Text></View>
                      ) : null}
                      <View style={styles.previewSeat}>
                        <Text style={styles.previewCellText}>{capacity >= 8 ? 'C3' : 'C2'}</Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              </View>

              {/* Comfort & Preferences Chips */}
              <View style={[styles.card, Shadow.card]}>
                <Text style={styles.cardTitle}>Comfort &amp; Preferences</Text>
                <View style={styles.chipsWrap}>
                  {COMFORT_OPTIONS.map((tag) => {
                    const active = comfortTags.includes(tag);
                    return (
                      <Pressable
                        key={tag}
                        onPress={() => toggleComfort(tag)}
                        style={[styles.comfortChip, active && styles.comfortChipActive]}>
                        <Text style={[styles.comfortText, active && styles.comfortTextActive]}>
                          {tag}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </>
          ) : (
            <View style={[styles.card, Shadow.card]}>
              <View style={styles.labelRow}>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>Bike Pool Settings</Text>
                  <Text style={styles.helperText}>Strictly 1 pillion seat per ride</Text>
                </View>
                <View style={styles.bikePill}>
                  <Text style={styles.bikePillText}>1 Pillion</Text>
                </View>
              </View>

              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={styles.switchTitle}>Extra helmet provided</Text>
                  <Text style={styles.helperText}>Carry a spare certified helmet for pillion</Text>
                </View>
                <Switch
                  value={extraHelmet}
                  onValueChange={setExtraHelmet}
                  trackColor={{ false: Palette.surfaceMuted, true: Palette.amberBike }}
                  thumbColor={Palette.surfaceCard}
                />
              </View>
            </View>
          )}
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton
            label={isEditing ? 'Save Changes' : 'Save Vehicle'}
            onPress={handleSave}
            loading={isSaving}
            leftIcon={<MaterialIcons name="check" size={18} color={Palette.onPrimary} />}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  rcBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  rcBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.onPrimaryContainer,
  },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  section: { gap: Spacing.sm },
  sectionLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.onSurface,
  },
  typeGrid: { flexDirection: 'row', gap: Spacing.md },
  typeCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  typeCardCarActive: {
    backgroundColor: Palette.primaryContainer,
    borderWidth: 2,
    borderColor: Palette.primary,
  },
  typeCardBikeActive: {
    backgroundColor: Palette.amberContainer,
    borderWidth: 2,
    borderColor: Palette.amberBike,
  },
  typeLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.onSurfaceVariant,
  },
  typeLabelCarActive: { color: Palette.onPrimaryContainer },
  typeLabelBikeActive: { color: Palette.onAmberContainer },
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
  row2: { flexDirection: 'row', gap: Spacing.md },
  fieldGroup: { gap: 4 },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  label: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  privateHint: {
    fontFamily: FontFamily.regular,
    fontSize: 11,
    color: Palette.primary,
  },
  helperText: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  input: {
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
    minHeight: 46,
  },
  monoInput: {
    fontFamily: FontFamily.monoSemiBold,
    letterSpacing: 0.8,
  },
  photoPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  photoPillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.onPrimaryContainer,
  },
  bikePill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.amberContainer,
  },
  bikePillText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 11,
    color: Palette.onAmberContainer,
  },
  uploadBox: {
    height: 148,
    borderRadius: Radius.md,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: Palette.outline,
    backgroundColor: Palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  uploadIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  uploadTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: Palette.onSurface,
  },
  previewWrap: {
    height: 170,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  previewImg: { width: '100%', height: '100%' },
  previewActions: {
    position: 'absolute',
    right: Spacing.sm,
    bottom: Spacing.sm,
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  previewBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  previewBtnText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurface,
  },
  deleteBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Palette.errorContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  capBtn: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  capBtnActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  capLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.onSurfaceMuted,
  },
  capLabelActive: { color: Palette.onPrimary },
  capSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  capSubActive: { color: Palette.onPrimary, opacity: 0.9 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
  },
  switchTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 14,
    color: Palette.onSurface,
  },
  miniToggle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  miniToggleActive: {
    backgroundColor: Palette.primaryContainer,
    borderColor: Palette.primary,
  },
  miniToggleText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurfaceMuted,
  },
  miniToggleTextActive: { color: Palette.onPrimaryContainer },
  previewCabin: {
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  previewLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 10,
    letterSpacing: 0.8,
    color: Palette.onSurfaceVariant,
  },
  previewMeta: { fontFamily: FontFamily.regular, fontSize: 10, color: Palette.onSurfaceVariant },
  previewRow: { flexDirection: 'row', gap: Spacing.xs },
  previewSeat: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: Radius.sm,
    backgroundColor: Palette.primaryContainer,
    borderWidth: 1,
    borderColor: Palette.outline,
  },
  previewDriver: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    borderStyle: 'dashed',
  },
  previewCellText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSurface },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  comfortChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  comfortChipActive: { backgroundColor: Palette.primaryContainer, borderColor: Palette.primary },
  comfortText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceMuted },
  comfortTextActive: { color: Palette.onPrimaryContainer },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
