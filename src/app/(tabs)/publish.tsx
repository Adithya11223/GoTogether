import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';

export default function PublishTabScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user } = useAuth();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Publish a Ride</Text>
        <Text style={styles.subtitle}>Share empty car seats or offer a bike pillion ride</Text>
      </View>

      <View style={styles.body}>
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
              ? 'Choose your car or bike, pick your exact route on OpenStreetMap, and publish live for passengers along your highway.'
              : 'Create an account or sign in to add your car or bike and share intercity rides.'}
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
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  header: { paddingHorizontal: Spacing.pageX, paddingTop: Spacing.lg, paddingBottom: Spacing.md, gap: 2 },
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
  modeCircle: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface, textAlign: 'center' },
  cardDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  fullWidth: { alignSelf: 'stretch' },
});
