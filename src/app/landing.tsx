import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useMemo } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandText } from '@/components/ui/BrandWordmark';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';

function buildPillars(Palette: AppPalette) {
  return [
    {
      title: 'Cars, SUVs & Bikes (2 km+)',
      description:
        'Pick 5 to 8-seater cars, captain seats, or quick bike rides for daily commutes and highway trips.',
      icon: 'directions-car' as const,
      bg: Palette.primaryContainer,
      color: Palette.primary,
    },
    {
      title: 'Aadhaar & DL Verified',
      description:
        'Every pooler and vehicle is verified. Confirmed riders can chat or call directly from their phone.',
      icon: 'verified-user' as const,
      bg: Palette.successContainer,
      color: Palette.onSuccessContainer,
    },
    {
      title: 'Direct Cash Settlement',
      description:
        'Settle your fare directly with the pooler in cash—no online checkout or cancellation loss.',
      icon: 'payments' as const,
      bg: Palette.amberContainer,
      color: Palette.onAmberContainer,
    },
  ];
}

export default function LandingScreen() {
  const { colors: Palette, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const PILLARS = useMemo(() => buildPillars(Palette), [Palette]);
  const { enterGuestMode } = useAuth();

  const handleBrowseAsGuest = () => {
    enterGuestMode();
    router.replace('/(tabs)');
  };

  return (
    <View style={styles.root}>
      <Image
        source={require('@/assets/images/landing-bg.jpg')}
        style={styles.bgImage}
        resizeMode="cover"
      />
      <LinearGradient
        colors={
          isDark
            ? [
                'rgba(11, 11, 13, 0.78)',
                'rgba(11, 11, 13, 0.90)',
                'rgba(11, 11, 13, 0.98)',
              ]
            : [
                'rgba(247, 247, 248, 0.80)',
                'rgba(247, 247, 248, 0.90)',
                'rgba(247, 247, 248, 0.97)',
              ]
        }
        style={StyleSheet.absoluteFill}
      />

      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          <View style={styles.heroSection}>
            <View style={[styles.logoCard, Shadow.card]}>
              <Image
                source={require('@/assets/images/gotogether-icon.png')}
                style={styles.logo}
                resizeMode="cover"
              />
            </View>

            <View style={styles.headlineWrap}>
              <Text style={styles.headline}>Share intercity rides with verified poolers</Text>
              <Text style={styles.subhead}>
                Book car &amp; bike seats across India with direct cash settlement and zero platform
                fees.
              </Text>
            </View>
          </View>

          <View style={styles.pillarsList}>
            {PILLARS.map((pillar) => (
              <View key={pillar.title} style={[styles.pillarCard, Shadow.card]}>
                <View style={[styles.pillarIcon, { backgroundColor: pillar.bg }]}>
                  <MaterialIcons name={pillar.icon} size={22} color={pillar.color} />
                </View>
                <View style={styles.pillarBody}>
                  <Text style={styles.pillarTitle}>{pillar.title}</Text>
                  <BrandText style={styles.pillarDesc}>{pillar.description}</BrandText>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>

        <View style={styles.footer}>
          <PrimaryButton
            label="Create Account"
            onPress={() => router.push('/register')}
            rightIcon={<MaterialIcons name="arrow-forward" size={20} color={Palette.onPrimary} />}
          />
          <SecondaryButton label="Sign In" onPress={() => router.push('/login')} />
          <Pressable onPress={handleBrowseAsGuest} style={styles.guestLink}>
            <Text style={styles.guestText}>Browse rides as guest</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Palette.surface,
  },
  bgImage: {
    position: 'absolute',
    width: '100%',
    height: '100%',
  },
  safeArea: {
    flex: 1,
    justifyContent: 'space-between',
  },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.xl,
    paddingBottom: Spacing.xl,
    gap: Spacing.xl,
  },
  heroSection: {
    alignItems: 'center',
    gap: Spacing.lg,
  },
  logoCard: {
    width: 120,
    height: 120,
    borderRadius: Radius.xl,
    backgroundColor: '#000000',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    padding: 0,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  logo: {
    width: '100%',
    height: '100%',
  },
  headlineWrap: {
    alignItems: 'center',
    gap: Spacing.sm,
    maxWidth: 330,
  },
  headline: {
    fontFamily: FontFamily.bold,
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.4,
    color: Palette.onSurface,
    textAlign: 'center',
  },
  subhead: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  pillarsList: {
    gap: Spacing.md,
  },
  pillarCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
  },
  pillarIcon: {
    width: 40,
    height: 40,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillarBody: {
    flex: 1,
    gap: 4,
  },
  pillarTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    lineHeight: 20,
    color: Palette.onSurface,
  },
  pillarDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.onSurfaceVariant,
  },
  footer: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
    gap: Spacing.md,
  },
  guestLink: {
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  guestText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    lineHeight: 18,
    color: Palette.primary,
  },
});
