import { MaterialIcons } from '@expo/vector-icons';
import {
  addDays,
  addMonths,
  format,
  getDay,
  getDaysInMonth,
  isBefore,
  isSameDay,
  startOfDay,
  startOfMonth,
  subMonths,
} from 'date-fns';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useSearch } from '@/providers/SearchProvider';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export default function SelectDateScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { origin, destination, selectedDate, flexibleDates, setSelectedDate, setFlexibleDates } =
    useSearch();

  const today = useMemo(() => startOfDay(new Date()), []);
  const [draftDate, setDraftDate] = useState<Date>(() => startOfDay(selectedDate));
  const [draftFlex, setDraftFlex] = useState(flexibleDates);
  const [visibleMonth, setVisibleMonth] = useState<Date>(() => startOfMonth(selectedDate));

  const quickPresets = useMemo(
    () => [
      { label: `Today, ${format(today, 'dd MMM')}`, date: today },
      { label: `Tomorrow, ${format(addDays(today, 1), 'dd MMM')}`, date: addDays(today, 1) },
      { label: format(addDays(today, 5), 'EEE, dd MMM'), date: addDays(today, 5) },
    ],
    [today]
  );

  const calendarCells = useMemo(() => {
    const firstDayIndex = getDay(startOfMonth(visibleMonth));
    const totalDays = getDaysInMonth(visibleMonth);
    const cells: (Date | null)[] = Array(firstDayIndex).fill(null);
    for (let day = 1; day <= totalDays; day++) {
      cells.push(new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), day));
    }
    return cells;
  }, [visibleMonth]);

  const routeBadge =
    origin && destination ? `${origin.slice(0, 3).toUpperCase()} → ${destination.slice(0, 3).toUpperCase()}` : null;

  const canGoPrev = !isBefore(startOfMonth(subMonths(visibleMonth, 1)), startOfMonth(today));

  const handleConfirm = () => {
    setSelectedDate(draftDate);
    setFlexibleDates(draftFlex);
    router.back();
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Select Travel Date"
        rightElement={
          routeBadge ? (
            <View style={styles.routeBadge}>
              <Text style={styles.routeBadgeText}>{routeBadge}</Text>
            </View>
          ) : undefined
        }
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Quick Date Presets */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.presetRow}>
          {quickPresets.map((preset) => {
            const active = isSameDay(draftDate, preset.date);
            return (
              <Pressable
                key={preset.label}
                onPress={() => {
                  setDraftDate(preset.date);
                  setVisibleMonth(startOfMonth(preset.date));
                }}
                style={[styles.presetChip, active && styles.presetChipActive]}>
                <Text style={[styles.presetText, active && styles.presetTextActive]}>
                  {preset.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Calendar Card */}
        <View style={[styles.calendarCard, Shadow.card]}>
          <View style={styles.monthHeader}>
            <Text style={styles.monthTitle}>{format(visibleMonth, 'MMMM yyyy')}</Text>
            <View style={styles.monthNav}>
              <Pressable
                onPress={() => canGoPrev && setVisibleMonth(subMonths(visibleMonth, 1))}
                disabled={!canGoPrev}
                accessibilityLabel="Previous month"
                style={[styles.navBtn, !canGoPrev && styles.navBtnDisabled]}>
                <MaterialIcons name="chevron-left" size={18} color={Palette.onSurfaceMuted} />
              </Pressable>
              <Pressable
                onPress={() => setVisibleMonth(addMonths(visibleMonth, 1))}
                accessibilityLabel="Next month"
                style={styles.navBtn}>
                <MaterialIcons name="chevron-right" size={18} color={Palette.onSurfaceMuted} />
              </Pressable>
            </View>
          </View>

          <View style={styles.weekdaysRow}>
            {WEEKDAYS.map((day) => (
              <Text key={day} style={styles.weekdayLabel}>
                {day}
              </Text>
            ))}
          </View>

          <View style={styles.daysGrid}>
            {calendarCells.map((cell, index) => {
              if (!cell) {
                return <View key={`empty-${index}`} style={styles.dayCell} />;
              }
              const disabled = isBefore(cell, today);
              const selected = isSameDay(cell, draftDate);
              return (
                <View key={cell.toISOString()} style={styles.dayCell}>
                  <Pressable
                    disabled={disabled}
                    onPress={() => setDraftDate(cell)}
                    style={[styles.dayBtn, selected && styles.dayBtnSelected]}>
                    <Text
                      style={[
                        styles.dayText,
                        disabled && styles.dayTextDisabled,
                        selected && styles.dayTextSelected,
                      ]}>
                      {cell.getDate()}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>

        {/* Flexibility Option */}
        <View style={[styles.flexCard, Shadow.card]}>
          <View style={styles.flexText}>
            <Text style={styles.flexTitle}>± 1 day flexible</Text>
            <Text style={styles.flexSub}>Show nearby Car &amp; Bike Pool departures</Text>
          </View>
          <Switch
            value={draftFlex}
            onValueChange={setDraftFlex}
            trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
            thumbColor={Palette.surfaceCard}
          />
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.selectedCol}>
          <Text style={styles.selectedLabel}>Selected date</Text>
          <Text style={styles.selectedValue}>{format(draftDate, 'EEE, dd MMM')}</Text>
        </View>
        <PrimaryButton
          label="Confirm Date"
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
  routeBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  routeBadgeText: {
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
  presetRow: {
    gap: Spacing.xs,
    paddingBottom: 2,
  },
  presetChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  presetChipActive: {
    backgroundColor: Palette.primaryContainer,
    borderColor: Palette.primary,
  },
  presetText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurface,
  },
  presetTextActive: {
    color: Palette.onPrimaryContainer,
  },
  calendarCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 17,
    color: Palette.onSurface,
  },
  monthNav: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Palette.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnDisabled: {
    opacity: 0.4,
  },
  weekdaysRow: {
    flexDirection: 'row',
  },
  weekdayLabel: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.2857%',
    alignItems: 'center',
    paddingVertical: 4,
  },
  dayBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayBtnSelected: {
    backgroundColor: Palette.primary,
  },
  dayText: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
  },
  dayTextDisabled: {
    color: Palette.onSurfaceVariant,
    opacity: 0.4,
  },
  dayTextSelected: {
    fontFamily: FontFamily.semiBold,
    color: Palette.onPrimary,
  },
  flexCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  flexText: {
    flex: 1,
    gap: 2,
  },
  flexTitle: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
    color: Palette.onSurface,
  },
  flexSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    color: Palette.onSurfaceVariant,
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
