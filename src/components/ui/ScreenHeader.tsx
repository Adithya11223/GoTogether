import { MaterialIcons } from '@expo/vector-icons';
import { Href } from 'expo-router';
import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { safeBack } from '@/utils/navigation';

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  showLogo?: boolean;
  onBack?: () => void;
  fallbackHref?: Href;
  rightElement?: React.ReactNode;
}

export function ScreenHeader({
  title,
  subtitle,
  showLogo = false,
  onBack,
  fallbackHref = '/(tabs)',
  rightElement,
}: ScreenHeaderProps) {
  const { colors } = useTheme();
  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      safeBack(fallbackHref);
    }
  };

  return (
    <View
      style={[
        styles.header,
        { backgroundColor: colors.surface, borderBottomColor: colors.outlineVariant },
      ]}>
      <View style={styles.left}>
        <Pressable
          onPress={handleBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={({ pressed }) => [
            styles.backButton,
            { backgroundColor: colors.surfaceCard, borderColor: colors.outlineVariant },
            pressed && styles.pressed,
          ]}>
          <MaterialIcons name="arrow-back" size={20} color={colors.onSurface} />
        </Pressable>
        <View style={styles.titleBlock}>
          <Text style={[styles.title, { color: colors.onSurface }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.subtitle, { color: colors.onSurfaceVariant }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>

      {rightElement ? (
        rightElement
      ) : showLogo ? (
        <View
          style={[
            styles.logoWrap,
            { backgroundColor: colors.surfaceCard, borderColor: colors.outlineVariant },
          ]}>
          <Image
            source={require('@/assets/images/gotogether-logo.jpg')}
            style={styles.logo}
            resizeMode="contain"
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minWidth: 0,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: FontFamily.semiBold,
    fontSize: 17,
    lineHeight: 22,
  },
  subtitle: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  logoWrap: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    width: 34,
    height: 34,
  },
  pressed: {
    opacity: 0.75,
  },
});
