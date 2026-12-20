import { MaterialIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useSearch } from '@/providers/SearchProvider';

export default function SelectPassengersScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const {
    passengers,
    spareHelmetNeeded,
    cabinLuggage,
    setPassengers,
    setSpareHelmetNeeded,
    setCabinLuggage,
  } = useSearch();

  const [draftSeats, setDraftSeats] = useState(passengers);
  const [draftHelmet, setDraftHelmet] = useState(spareHelmetNeeded);
  const [draftLuggage, setDraftLuggage] = useState(cabinLuggage);

  const handleConfirm = () => {
    setPassengers(draftSeats);
    setSpareHelmetNeeded(draftHelmet);
    setCabinLuggage(draftLuggage);
    router.back();
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Passengers"
        rightElement={
          <View style={styles.maxBadge}>
            <Text style={styles.maxBadgeText}>Max 3 Seats</Text>
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Seat Stepper Card */}
        <View style={[styles.card, Shadow.card, styles.stepperRow]}>
          <View style={styles.stepperInfo}>
            <Text style={styles.stepperTitle}>Number of Seats</Text>
            <Text style={styles.stepperSub}>Pay cash per seat upon completion</Text>
          </View>

          <View style={styles.stepperControls}>
            <Pressable
              onPress={() => setDraftSeats((s) => Math.max(1, s - 1))}
              disabled={draftSeats <= 1}
              accessibilityLabel="Decrease seats"
              style={[styles.stepBtn, draftSeats <= 1 && styles.stepBtnDisabled]}>
              <MaterialIcons name="remove" size={20} color={Palette.onSurfaceMuted} />
            </Pressable>
            <Text style={styles.seatCount}>{draftSeats}</Text>
            <Pressable
              onPress={() => setDraftSeats((s) => Math.min(3, s + 1))}
              disabled={draftSeats >= 3}
              accessibilityLabel="Increase seats"
              style={[styles.stepBtnPlus, draftSeats >= 3 && styles.stepBtnDisabled]}>
              <MaterialIcons name="add" size={20} color={Palette.onPrimaryContainer} />
            </Pressable>
          </View>
        </View>

        {/* Mode Compatibility Cards */}
        <View style={styles.modeGrid}>
          <View style={[styles.modeCard, Shadow.card]}>
            <View style={styles.modeTitleRow}>
              <MaterialIcons name="directions-car" size={18} color={Palette.primary} />
              <Text style={styles.modeTitleCar}>Car Pool</Text>
            </View>
            <Text style={styles.modeDesc}>1–3 seats available with boot space</Text>
          </View>

          <View style={[styles.modeCard, Shadow.card]}>
            <View style={styles.modeTitleRow}>
              <MaterialIcons name="two-wheeler" size={18} color={Palette.amberBike} />
              <Text style={styles.modeTitleBike}>Bike Pool</Text>
            </View>
            <Text style={styles.modeDesc}>1 pillion seat • Helmet provided</Text>
          </View>
        </View>

        {/* Travel Extras */}
        <View style={[styles.card, Shadow.card]}>
          <Text style={styles.extrasTitle}>Travel Extras</Text>

          <Pressable
            onPress={() => setDraftHelmet((prev) => !prev)}
            style={styles.extraRow}>
            <View style={[styles.extraIcon, { backgroundColor: Palette.amberContainer }]}>
              <MaterialIcons name="sports-motorsports" size={18} color={Palette.onAmberContainer} />
            </View>
            <View style={styles.extraText}>
              <Text style={styles.extraLabel}>Spare helmet needed</Text>
              <Text style={styles.extraSub}>For Bike Pool pillion rides</Text>
            </View>
            <View style={[styles.checkbox, draftHelmet && styles.checkboxChecked]}>
              {draftHelmet ? (
                <MaterialIcons name="check" size={14} color={Palette.onPrimary} />
              ) : null}
            </View>
          </Pressable>

          <View style={styles.divider} />

          <Pressable
            onPress={() => setDraftLuggage((prev) => !prev)}
            style={styles.extraRow}>
            <View style={[styles.extraIcon, { backgroundColor: Palette.primaryContainer }]}>
              <MaterialIcons name="luggage" size={18} color={Palette.onPrimaryContainer} />
            </View>
            <View style={styles.extraText}>
              <Text style={styles.extraLabel}>Cabin trolley bag</Text>
              <Text style={styles.extraSub}>Car Pool boot space required</Text>
            </View>
            <View style={[styles.checkbox, draftLuggage && styles.checkboxChecked]}>
              {draftLuggage ? (
                <MaterialIcons name="check" size={14} color={Palette.onPrimary} />
              ) : null}
            </View>
          </Pressable>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.selectedCol}>
          <Text style={styles.selectedLabel}>Selected</Text>
          <Text style={styles.selectedValue}>
            {draftSeats} {draftSeats === 1 ? 'Seat' : 'Seats'}
          </Text>
        </View>
        <PrimaryButton
          label="Confirm"
          onPress={handleConfirm}
          leftIcon={<MaterialIcons name="check" size={18} color={Palette.onPrimary} />}
        />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.surface,
  },
  maxBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  maxBadgeText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onPrimaryContainer,
  },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepperInfo: {
    flex: 1,
    gap: 2,
  },
  stepperTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 17,
    color: Palette.onSurface,
  },
  stepperSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  stepperControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  stepBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnPlus: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryContainer,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtnDisabled: {
    opacity: 0.4,
  },
  seatCount: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: Palette.onSurface,
    minWidth: 24,
    textAlign: 'center',
  },
  modeGrid: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  modeCard: {
    flex: 1,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  modeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modeTitleCar: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.primary,
  },
  modeTitleBike: {
    fontFamily: FontFamily.semiBold,
    fontSize: 13,
    color: Palette.onSurface,
  },
  modeDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.onSurfaceVariant,
  },
  extrasTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.onSurface,
  },
  extraRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  extraIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  extraText: {
    flex: 1,
    gap: 2,
  },
  extraLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
  },
  extraSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: Palette.outline,
    backgroundColor: Palette.surfaceCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  divider: {
    height: 1,
    backgroundColor: Palette.outlineVariant,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
  selectedCol: {
    gap: 2,
  },
  selectedLabel: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  selectedValue: {
    fontFamily: FontFamily.semiBold,
    fontSize: 17,
    color: Palette.onSurface,
  },
});
