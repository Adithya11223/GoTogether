import { MaterialIcons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { getFriendlyErrorMessage, isNetworkError } from '@/utils/errors';

interface ErrorStateCardProps {
  title?: string;
  error?: unknown;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
  secondaryLabel?: string;
  onSecondaryPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

/**
 * Consistent friendly error / offline recovery card with optional Retry action.
 */
export function ErrorStateCard({
  title,
  error,
  message,
  onRetry,
  retryLabel = 'Try Again',
  secondaryLabel,
  onSecondaryPress,
  style,
}: ErrorStateCardProps) {
  const offline = error ? isNetworkError(error) : false;
  const resolvedTitle = title ?? (offline ? 'Connection issue' : 'Unable to load right now');
  const resolvedMessage =
    message ?? getFriendlyErrorMessage(error, 'Please check your connection and try again.');

  return (
    <View style={[styles.card, Shadow.card, style]}>
      <View style={[styles.iconWrap, offline ? styles.offlineBg : styles.errorBg]}>
        <MaterialIcons
          name={offline ? 'wifi-off' : 'error-outline'}
          size={26}
          color={offline ? Palette.onAmberContainer : Palette.error}
        />
      </View>
      <Text style={styles.title}>{resolvedTitle}</Text>
      <Text style={styles.desc}>{resolvedMessage}</Text>
      {onRetry ? (
        <PrimaryButton
          label={retryLabel}
          onPress={onRetry}
          leftIcon={<MaterialIcons name="refresh" size={18} color={Palette.onPrimary} />}
          style={styles.fullWidth}
        />
      ) : null}
      {secondaryLabel && onSecondaryPress ? (
        <SecondaryButton
          label={secondaryLabel}
          onPress={onSecondaryPress}
          style={styles.fullWidth}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  iconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBg: {
    backgroundColor: Palette.errorContainer,
  },
  offlineBg: {
    backgroundColor: Palette.amberContainer,
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: Palette.onSurface,
    textAlign: 'center',
  },
  desc: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 19,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
});
