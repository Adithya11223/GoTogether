import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { RouteMapView } from '@/components/ui/RouteMapView';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { sendChatMessage } from '@/services/chat';
import { uploadImageAsync } from '@/services/storage';
import { LocationPoint } from '@/types/models';

export default function ChatShareLocationScreen() {
  const { conversationId, tab, peerName } = useLocalSearchParams<{
    conversationId?: string;
    tab?: 'location' | 'attach';
    peerName?: string;
  }>();
  const { user } = useAuth();

  const [mode, setMode] = useState<'location' | 'attach'>(tab === 'attach' ? 'attach' : 'location');
  const [detectedPoint, setDetectedPoint] = useState<LocationPoint | null>(null);
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [photoBase64, setPhotoBase64] = useState<string | undefined>(undefined);
  const [isLocating, setIsLocating] = useState(false);
  const [isSending, setIsSending] = useState(false);

  const handleDetectGps = async () => {
    setIsLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission needed', 'Enable location access to share your pickup pin.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const [place] = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });
      const label =
        [place?.name, place?.district, place?.city]
          .filter(Boolean)
          .filter((v, i, a) => a.indexOf(v) === i)
          .join(', ') || 'Current GPS Location';

      setDetectedPoint({
        name: label,
        city: place?.city || '',
        address: label,
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });
    } catch (err) {
      Alert.alert(
        'Location unavailable',
        err instanceof Error ? err.message : 'Unable to fetch GPS location.'
      );
    } finally {
      setIsLocating(false);
    }
  };

  const handlePickImage = async (fromCamera: boolean) => {
    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert('Permission needed', 'Allow access to share a photo in chat.');
      return;
    }

    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ quality: 0.7, allowsEditing: true, base64: true })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.7,
          allowsEditing: true,
          base64: true,
        });

    if (!res.canceled && res.assets[0]?.uri) {
      setPhotoUri(res.assets[0].uri);
      setPhotoBase64(res.assets[0].base64 ?? undefined);
    }
  };

  const handleSend = async () => {
    if (!conversationId || !user) {
      router.back();
      return;
    }

    if (mode === 'location') {
      if (!detectedPoint) {
        Alert.alert('Detect location first', 'Tap "Detect My GPS Pin" to share your exact spot.');
        return;
      }
      setIsSending(true);
      try {
        await sendChatMessage({
          conversationId,
          senderId: user.uid,
          type: 'location',
          text: detectedPoint.name,
          location: {
            latitude: detectedPoint.latitude,
            longitude: detectedPoint.longitude,
            label: detectedPoint.name,
          },
        });
        router.back();
      } catch (err) {
        Alert.alert('Error', err instanceof Error ? err.message : 'Could not share location.');
      } finally {
        setIsSending(false);
      }
      return;
    }

    if (!photoUri) {
      Alert.alert('Select a photo', 'Take a photo or choose one from your gallery.');
      return;
    }

    setIsSending(true);
    try {
      const imageURL = await uploadImageAsync({
        uri: photoUri,
        storagePath: `chats/${conversationId}/${Date.now()}.jpg`,
        purpose: 'chat',
        base64: photoBase64,
      });
      await sendChatMessage({
        conversationId,
        senderId: user.uid,
        type: 'image',
        text: '',
        imageURL,
      });
      router.back();
    } catch (err) {
      Alert.alert('Upload failed', err instanceof Error ? err.message : 'Could not upload photo.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Share in Chat"
        rightElement={
          peerName ? (
            <View style={styles.peerBadge}>
              <Text style={styles.peerBadgeText} numberOfLines={1}>
                {peerName}
              </Text>
            </View>
          ) : undefined
        }
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Mode Switcher */}
        <View style={styles.tabsBar}>
          <Pressable
            onPress={() => setMode('location')}
            style={[styles.tabBtn, mode === 'location' && styles.tabBtnActive]}>
            <Text style={[styles.tabText, mode === 'location' && styles.tabTextActive]}>
              Pickup Location
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('attach')}
            style={[styles.tabBtn, mode === 'attach' && styles.tabBtnActive]}>
            <Text style={[styles.tabText, mode === 'attach' && styles.tabTextActive]}>
              Attach Photo
            </Text>
          </Pressable>
        </View>

        {mode === 'location' ? (
          <View style={styles.section}>
            <View style={[styles.mapCard, Shadow.card]}>
              <RouteMapView origin={detectedPoint} interactive={false} />
            </View>

            <Pressable
              onPress={handleDetectGps}
              disabled={isLocating}
              style={[styles.gpsBtn, Shadow.card]}>
              <View style={styles.gpsIcon}>
                {isLocating ? (
                  <ActivityIndicator size="small" color={Palette.onPrimary} />
                ) : (
                  <MaterialIcons name="my-location" size={20} color={Palette.onPrimary} />
                )}
              </View>
              <View style={styles.flex}>
                <Text style={styles.gpsTitle}>
                  {detectedPoint ? 'Update GPS Pin' : 'Detect My GPS Pin'}
                </Text>
                <Text style={styles.subText} numberOfLines={1}>
                  {detectedPoint ? detectedPoint.name : 'Tap to fetch your exact live coordinates'}
                </Text>
              </View>
            </Pressable>
          </View>
        ) : (
          <View style={styles.section}>
            <View style={styles.pickRow}>
              <Pressable
                onPress={() => handlePickImage(true)}
                style={[styles.pickCard, Shadow.card]}>
                <MaterialIcons name="photo-camera" size={26} color={Palette.primary} />
                <Text style={styles.pickText}>Camera</Text>
              </Pressable>
              <Pressable
                onPress={() => handlePickImage(false)}
                style={[styles.pickCard, Shadow.card]}>
                <MaterialIcons name="photo-library" size={26} color={Palette.primary} />
                <Text style={styles.pickText}>Gallery</Text>
              </Pressable>
            </View>

            {photoUri ? (
              <View style={[styles.previewCard, Shadow.card]}>
                <Image source={{ uri: photoUri }} style={styles.previewImg} resizeMode="cover" />
              </View>
            ) : (
              <View style={[styles.emptyPhoto, Shadow.card]}>
                <MaterialIcons name="image" size={28} color={Palette.onSurfaceVariant} />
                <Text style={styles.subText}>Select a pickup spot or landmark photo</Text>
              </View>
            )}
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <PrimaryButton
          label={mode === 'location' ? 'Send Location' : 'Send Photo'}
          loading={isSending}
          onPress={handleSend}
          leftIcon={<MaterialIcons name="send" size={18} color={Palette.onPrimary} />}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  peerBadge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
    maxWidth: 130,
  },
  peerBadgeText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onPrimaryContainer },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.lg, gap: Spacing.lg },
  tabsBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: Radius.full },
  tabBtnActive: { backgroundColor: Palette.surfaceCard },
  tabText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  tabTextActive: { color: Palette.onSurface },
  section: { gap: Spacing.md },
  mapCard: {
    height: 220,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    backgroundColor: Palette.primaryContainer,
    borderWidth: 1,
    borderColor: Palette.outline,
  },
  gpsIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onPrimaryContainer },
  subText: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  pickRow: { flexDirection: 'row', gap: Spacing.md },
  pickCard: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.xs,
    padding: Spacing.lg,
    borderRadius: Radius.lg,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  pickText: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  previewCard: {
    height: 220,
    borderRadius: Radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  previewImg: { width: '100%', height: '100%' },
  emptyPhoto: {
    height: 160,
    borderRadius: Radius.lg,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
