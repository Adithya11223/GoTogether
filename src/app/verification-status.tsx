import { MaterialIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import React, { useCallback, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import { uploadImageAsync } from '@/services/storage';
import { ensurePermission } from '@/services/permissions';
import {
  getUserVerificationRequests,
  submitVerificationRequest,
} from '@/services/verification';
import type { VerificationRequest } from '@/types/models';
import { hapticSuccess } from '@/utils/haptics';
import { useAppSound } from '@/utils/sounds';

export default function VerificationStatusScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const playSaved = useAppSound('itemSaved');
  const { user, profile, refreshProfile } = useAuth();
  const [uploadingKey, setUploadingKey] = useState<'id' | 'dl' | null>(null);
  const [requests, setRequests] = useState<VerificationRequest[]>([]);

  useFocusEffect(
    useCallback(() => {
      if (!user) return;
      getUserVerificationRequests(user.uid)
        .then(setRequests)
        .catch(() => {});
    }, [user])
  );

  const latestIdReq = requests.find((r) => r.docType === 'government_id');
  const latestDlReq = requests.find((r) => r.docType === 'driver_license');

  const phoneDone = Boolean(profile?.phoneNumber);
  const idDone = Boolean(profile?.isGovernmentIdVerified);
  const dlDone = Boolean(profile?.isDriverLicenseVerified);
  const completedCount = [phoneDone, idDone, dlDone].filter(Boolean).length;
  const pct = Math.round((completedCount / 3) * 100);

  const handleUploadDoc = async (docType: 'id' | 'dl') => {
    if (!user) return;
    const allowed = await ensurePermission('photos');
    if (!allowed) return;

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      allowsEditing: true,
      base64: true,
    });
    if (res.canceled || !res.assets[0]?.uri) return;

    setUploadingKey(docType);
    try {
      const url = await uploadImageAsync({
        uri: res.assets[0].uri,
        storagePath: `verifications/${user.uid}/${docType}_${Date.now()}.jpg`,
        purpose: docType === 'id' ? 'verification_id' : 'verification_dl',
        base64: res.assets[0].base64 ?? undefined,
      });
      await submitVerificationRequest({
        userId: user.uid,
        docType: docType === 'id' ? 'government_id' : 'driver_license',
        documentURL: url,
      });
      const [nextRequests] = await Promise.all([
        getUserVerificationRequests(user.uid),
        refreshProfile(),
      ]);
      setRequests(nextRequests);
      hapticSuccess();
      playSaved();
      Alert.alert(
        'Submitted for review',
        'Your document is queued for manual verification review.'
      );
    } catch (err) {
      Alert.alert('Upload unavailable', err instanceof Error ? err.message : 'Unable to upload.');
    } finally {
      setUploadingKey(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader title="Verification Status" />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Progress Tracker */}
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.rowBetween}>
            <View style={styles.titleLeft}>
              <View style={styles.iconCircle}>
                <MaterialIcons name="verified-user" size={20} color={Palette.onPrimaryContainer} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>
                  {profile?.isVerified ? 'Trust Level: Verified Member' : 'Verification Progress'}
                </Text>
                <Text style={styles.sub}>{completedCount} of 3 steps verified</Text>
              </View>
            </View>
            <View style={styles.pctBadge}>
              <Text style={styles.pctText}>{pct}%</Text>
            </View>
          </View>

          <View style={styles.track}>
            <View style={[styles.fill, { width: `${pct}%` }]} />
          </View>

          <View style={styles.stepsRow}>
            {[
              { label: 'Phone', done: phoneDone },
              { label: 'Aadhaar', done: idDone },
              { label: 'License', done: dlDone },
            ].map((step) => (
              <View key={step.label} style={styles.stepItem}>
                <View style={[styles.stepDot, step.done && styles.stepDotDone]}>
                  <MaterialIcons
                    name={step.done ? 'check' : 'schedule'}
                    size={15}
                    color={step.done ? Palette.onSuccessContainer : Palette.onSurfaceVariant}
                  />
                </View>
                <Text style={styles.stepLabel}>{step.label}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Government ID */}
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.rowBetween}>
            <View style={styles.titleLeft}>
              <View style={styles.iconCircle}>
                <MaterialIcons name="badge" size={20} color={Palette.onPrimaryContainer} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>Government ID (Aadhaar)</Text>
                <Text style={styles.sub}>
                  {idDone
                    ? 'Verified'
                    : latestIdReq?.status === 'rejected'
                      ? `Rejected${latestIdReq.rejectionReason ? `: ${latestIdReq.rejectionReason}` : ''}`
                      : latestIdReq?.status === 'pending' || profile?.governmentIdDocURL
                        ? 'Submitted • Pending admin review'
                        : 'Not uploaded yet'}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.statusBadge,
                idDone && styles.statusDone,
                latestIdReq?.status === 'rejected' && !idDone && styles.statusRejected,
              ]}>
              <Text
                style={[
                  styles.statusText,
                  idDone && styles.statusDoneText,
                  latestIdReq?.status === 'rejected' && !idDone && styles.statusRejectedText,
                ]}>
                {idDone
                  ? 'Verified'
                  : latestIdReq?.status === 'rejected'
                    ? 'Rejected'
                    : latestIdReq?.status === 'pending' || profile?.governmentIdDocURL
                      ? 'Pending Review'
                      : 'Not Sent'}
              </Text>
            </View>
          </View>
          <View style={styles.docFooter}>
            <Text style={styles.sub}>Required for Car &amp; Bike riders</Text>
            <Pressable
              disabled={uploadingKey !== null}
              onPress={() => handleUploadDoc('id')}>
              {uploadingKey === 'id' ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : (
                <Text style={styles.actionLink}>
                  {profile?.governmentIdDocURL ? 'Re-upload' : 'Upload ID'}
                </Text>
              )}
            </Pressable>
          </View>
        </View>

        {/* Driving License */}
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.rowBetween}>
            <View style={styles.titleLeft}>
              <View style={styles.iconCircle}>
                <MaterialIcons name="directions-car" size={20} color={Palette.onPrimaryContainer} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>Driving License (DL)</Text>
                <Text style={styles.sub}>
                  {dlDone
                    ? 'Verified'
                    : latestDlReq?.status === 'rejected'
                      ? `Rejected${latestDlReq.rejectionReason ? `: ${latestDlReq.rejectionReason}` : ''}`
                      : latestDlReq?.status === 'pending' || profile?.driverLicenseDocURL
                        ? 'Submitted • Pending admin review'
                        : 'Not uploaded yet'}
                </Text>
              </View>
            </View>
            <View
              style={[
                styles.statusBadge,
                dlDone && styles.statusDone,
                latestDlReq?.status === 'rejected' && !dlDone && styles.statusRejected,
              ]}>
              <Text
                style={[
                  styles.statusText,
                  dlDone && styles.statusDoneText,
                  latestDlReq?.status === 'rejected' && !dlDone && styles.statusRejectedText,
                ]}>
                {dlDone
                  ? 'Verified'
                  : latestDlReq?.status === 'rejected'
                    ? 'Rejected'
                    : latestDlReq?.status === 'pending' || profile?.driverLicenseDocURL
                      ? 'Pending Review'
                      : 'Not Sent'}
              </Text>
            </View>
          </View>
          <View style={styles.docFooter}>
            <Text style={styles.sub}>Required to publish 2 km+ rides</Text>
            <Pressable
              disabled={uploadingKey !== null}
              onPress={() => handleUploadDoc('dl')}>
              {uploadingKey === 'dl' ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : (
                <Text style={styles.actionLink}>
                  {profile?.driverLicenseDocURL ? 'Re-upload' : 'Upload DL'}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.lg, gap: Spacing.md },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  titleLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  sub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  pctBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  pctText: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onPrimaryContainer },
  track: { height: 8, borderRadius: 4, backgroundColor: Palette.surfaceMuted, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: Palette.primary, borderRadius: 4 },
  stepsRow: { flexDirection: 'row', justifyContent: 'space-around' },
  stepItem: { alignItems: 'center', gap: 4 },
  stepDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: Palette.successContainer },
  stepLabel: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurface },
  statusBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.amberContainer,
  },
  statusDone: { backgroundColor: Palette.successContainer },
  statusRejected: { backgroundColor: Palette.errorContainer },
  statusText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onAmberContainer },
  statusDoneText: { color: Palette.onSuccessContainer },
  statusRejectedText: { color: Palette.onErrorContainer },
  docFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
  },
  actionLink: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.primary },
});
