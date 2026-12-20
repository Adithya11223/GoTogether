import { MaterialIcons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import React, { useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import { logSosAlert } from '@/services/safety';
import { ensurePermission } from '@/services/permissions';
import { updateUserProfile } from '@/services/users';
import { TrustedContact } from '@/types/models';
import { formatZodError, trustedContactSchema } from '@/utils/validators';

export default function SafetySosScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user, profile, refreshProfile } = useAuth();
  const [isSendingSos, setIsSendingSos] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRelation, setContactRelation] = useState('');
  const [isSavingContact, setIsSavingContact] = useState(false);

  const contacts = profile?.trustedContacts ?? [];
  const liveSharing = Boolean(profile?.liveTripSharingEnabled);

  const handleEmergencySos = async () => {
    setIsSendingSos(true);
    try {
      let locationText = 'Location unavailable';
      let latitude: number | undefined;
      let longitude: number | undefined;
      const allowed = await ensurePermission('location', { silent: true });
      if (allowed) {
        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        latitude = pos.coords.latitude;
        longitude = pos.coords.longitude;
        locationText = `https://www.google.com/maps/search/?api=1&query=${latitude.toFixed(6)},${longitude.toFixed(6)}`;
      }

      // Persist emergency SOS audit record in Firestore (non-blocking if offline)
      if (user) {
        logSosAlert({ userId: user.uid, latitude, longitude }).catch(() => {});
      }

      await Share.share({
        message: `Emergency SOS from GoTogether! I need help. My live location: ${locationText}`,
      });
    } catch (err) {
      Alert.alert(
        'SOS Share Failed',
        err instanceof Error ? err.message : 'Call 112 directly if you are in danger.'
      );
    } finally {
      setIsSendingSos(false);
    }
  };

  const handleToggleSharing = async (value: boolean) => {
    if (!user) return;
    try {
      await updateUserProfile(user.uid, { liveTripSharingEnabled: value });
      await refreshProfile();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to update preference.');
    }
  };

  const handleAddContact = async () => {
    if (!user) {
      Alert.alert('Sign in required', 'Sign in to save emergency contacts.');
      return;
    }
    if (contacts.length >= 5) {
      Alert.alert('Limit reached', 'You can save up to 5 trusted contacts.');
      return;
    }
    const candidate: TrustedContact = {
      id: String(Date.now()),
      name: contactName.trim(),
      phone: contactPhone.trim(),
      relation: contactRelation.trim() || undefined,
    };
    const validation = trustedContactSchema.safeParse(candidate);
    if (!validation.success) {
      Alert.alert('Check contact details', formatZodError(validation.error));
      return;
    }

    setIsSavingContact(true);
    try {
      await updateUserProfile(user.uid, {
        trustedContacts: [...contacts, validation.data],
      });
      await refreshProfile();
      setContactName('');
      setContactPhone('');
      setContactRelation('');
      setShowAddForm(false);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not save contact.');
    } finally {
      setIsSavingContact(false);
    }
  };

  const handleRemoveContact = async (id: string) => {
    if (!user) return;
    try {
      await updateUserProfile(user.uid, {
        trustedContacts: contacts.filter((c) => c.id !== id),
      });
      await refreshProfile();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not remove contact.');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader title="Safety Center & SOS" />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Emergency SOS Card */}
        <View style={styles.sosCard}>
          <View style={styles.sosTop}>
            <View style={styles.sosIcon}>
              <MaterialIcons name="sos" size={24} color={Palette.onError} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.sosTitle}>24/7 Highway Emergency</Text>
              <Text style={styles.sosDesc}>
                Shares your live GPS coordinates immediately so you can alert trusted contacts or
                highway patrol (112).
              </Text>
            </View>
          </View>
          <Pressable
            onPress={handleEmergencySos}
            disabled={isSendingSos}
            style={styles.sosBtn}>
            {isSendingSos ? (
              <ActivityIndicator color={Palette.onError} />
            ) : (
              <>
                <MaterialIcons name="share-location" size={20} color={Palette.onError} />
                <Text style={styles.sosBtnText}>Share Emergency SOS Location</Text>
              </>
            )}
          </Pressable>
        </View>

        {/* Quick Dialers */}
        <View style={[styles.card, Shadow.card]}>
          <Text style={styles.cardTitle}>Quick Dialers</Text>
          <View style={styles.dialGrid}>
            <Pressable
              onPress={() => Linking.openURL('tel:112').catch(() => {})}
              style={[styles.dialItem, { backgroundColor: Palette.errorContainer }]}>
              <MaterialIcons name="local-police" size={22} color={Palette.onErrorContainer} />
              <Text style={[styles.dialLabel, { color: Palette.onErrorContainer }]}>112 Police</Text>
            </Pressable>
            <Pressable
              onPress={() => Linking.openURL('tel:108').catch(() => {})}
              style={[styles.dialItem, { backgroundColor: Palette.amberContainer }]}>
              <MaterialIcons name="medical-services" size={22} color={Palette.onAmberContainer} />
              <Text style={[styles.dialLabel, { color: Palette.onAmberContainer }]}>108 Medical</Text>
            </Pressable>
            <Pressable
              onPress={() => Linking.openURL('tel:1091').catch(() => {})}
              style={[styles.dialItem, { backgroundColor: Palette.primaryContainer }]}>
              <MaterialIcons name="support-agent" size={22} color={Palette.onPrimaryContainer} />
              <Text style={[styles.dialLabel, { color: Palette.onPrimaryContainer }]}>1091 Help</Text>
            </Pressable>
          </View>
        </View>

        {/* Live Trip Sharing */}
        {user ? (
          <View style={[styles.card, Shadow.card, styles.toggleRow]}>
            <View style={styles.toggleLeft}>
              <View style={styles.shareIcon}>
                <MaterialIcons name="share-location" size={20} color={Palette.onPrimaryContainer} />
              </View>
              <View style={styles.flex}>
                <Text style={styles.cardTitle}>Live Trip Sharing</Text>
                <Text style={styles.sub}>Keep family updated on 2 km+ trips</Text>
              </View>
            </View>
            <Switch
              value={liveSharing}
              onValueChange={handleToggleSharing}
              trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
              thumbColor={Palette.surfaceCard}
            />
          </View>
        ) : null}

        {/* Trusted Contacts (100% Real Firestore Data) */}
        {user ? (
          <View style={[styles.card, Shadow.card]}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Trusted Contacts</Text>
              <Pressable
                onPress={() => setShowAddForm((prev) => !prev)}
                style={styles.addBtn}>
                <Text style={styles.addBtnText}>{showAddForm ? 'Cancel' : '+ Add Contact'}</Text>
              </Pressable>
            </View>

            {showAddForm ? (
              <View style={styles.formBox}>
                <TextInput
                  value={contactName}
                  onChangeText={setContactName}
                  placeholder="Full name"
                  placeholderTextColor={Palette.onSurfaceVariant}
                  style={styles.input}
                />
                <TextInput
                  value={contactPhone}
                  onChangeText={setContactPhone}
                  placeholder="Phone number"
                  placeholderTextColor={Palette.onSurfaceVariant}
                  keyboardType="phone-pad"
                  style={styles.input}
                />
                <TextInput
                  value={contactRelation}
                  onChangeText={setContactRelation}
                  placeholder="Relation (optional)"
                  placeholderTextColor={Palette.onSurfaceVariant}
                  style={styles.input}
                />
                <Pressable
                  disabled={isSavingContact}
                  onPress={handleAddContact}
                  style={styles.saveBtn}>
                  <Text style={styles.saveBtnText}>
                    {isSavingContact ? 'Saving...' : 'Save Contact'}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {contacts.length === 0 ? (
              <Text style={styles.sub}>
                No trusted contacts saved yet. Add a family member or friend for quick SOS calls.
              </Text>
            ) : (
              contacts.map((contact, idx) => (
                <View
                  key={contact.id}
                  style={[styles.contactRow, idx > 0 && styles.contactBorder]}>
                  <View style={styles.flex}>
                    <Text style={styles.contactName}>{contact.name}</Text>
                    <Text style={styles.sub}>
                      {[contact.relation, contact.phone].filter(Boolean).join(' • ')}
                    </Text>
                  </View>
                  <View style={styles.contactActions}>
                    <Pressable
                      onPress={() => {
                        const safePhone = contact.phone.replace(/[^+\d]/g, '');
                        if (safePhone) Linking.openURL(`tel:${safePhone}`).catch(() => {});
                      }}
                      style={styles.callIcon}>
                      <MaterialIcons name="call" size={18} color={Palette.primary} />
                    </Pressable>
                    <Pressable
                      onPress={() => handleRemoveContact(contact.id)}
                      style={styles.delIcon}>
                      <MaterialIcons name="delete-outline" size={18} color={Palette.error} />
                    </Pressable>
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {/* Safety Protocol Checklist (matches Stitch Safety Center) */}
        <View style={[styles.card, Shadow.card]}>
          <Text style={styles.cardTitle}>Safety Protocol Checklist</Text>
          {[
            'ISI / ECE certified full-face helmet for rider & pillion',
            'Strictly 1 pillion seat — no heavy side-hung luggage',
            'Mandatory 15-min hydration stop every 150 km',
            'Verify boarding OTP before starting the trip',
          ].map((rule) => (
            <View key={rule} style={styles.checkRow}>
              <MaterialIcons name="check-circle" size={18} color={Palette.primary} />
              <Text style={styles.checkText}>{rule}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.lg, gap: Spacing.md },
  sosCard: {
    backgroundColor: Palette.errorContainer,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.error,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  sosTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md },
  sosIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosTitle: { fontFamily: FontFamily.bold, fontSize: 17, color: Palette.onErrorContainer },
  sosDesc: { fontFamily: FontFamily.regular, fontSize: 12, lineHeight: 17, color: Palette.onErrorContainer },
  sosBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: Radius.full,
    backgroundColor: Palette.error,
  },
  sosBtnText: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onError },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  sub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  dialGrid: { flexDirection: 'row', gap: Spacing.sm },
  dialItem: { flex: 1, alignItems: 'center', gap: 4, paddingVertical: Spacing.md, borderRadius: Radius.md },
  dialLabel: { fontFamily: FontFamily.semiBold, fontSize: 12 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  toggleLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  shareIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  addBtn: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  addBtnText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onPrimaryContainer },
  formBox: {
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  input: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
  },
  saveBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: Radius.full,
    backgroundColor: Palette.primary,
  },
  saveBtnText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onPrimary },
  contactRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  contactBorder: { borderTopWidth: 1, borderTopColor: Palette.outlineVariant },
  contactName: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  contactActions: { flexDirection: 'row', gap: Spacing.xs },
  callIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  delIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.errorContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  checkText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 19, color: Palette.onSurfaceVariant },
});
