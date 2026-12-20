import { MaterialIcons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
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
  const { colors } = useTheme();
  const offline = error ? isNetworkError(error) : false;
  const resolvedTitle = title ?? (offline ? 'Connection issue' : 'Unable to load right now');
  const resolvedMessage =
    message ?? getFriendlyErrorMessage(error, 'Please check your connection and try again.');

  return (
    <View
      style={[
        styles.card,
        Shadow.card,
        { backgroundColor: colors.surfaceCard, borderColor: colors.outlineVariant },
        style,
      ]}>
      <View
        style={[
          styles.iconWrap,
          { backgroundColor: offline ? colors.amberContainer : colors.errorContainer },
        ]}>
        <MaterialIcons
          name={offline ? 'wifi-off' : 'error-outline'}
          size={26}
          color={offline ? colors.onAmberContainer : colors.error}
        />
      </View>
      <Text style={[styles.title, { color: colors.onSurface }]}>{resolvedTitle}</Text>
      <Text style={[styles.desc, { color: colors.onSurfaceVariant }]}>{resolvedMessage}</Text>
      {onRetry ? (
        <PrimaryButton
          label={retryLabel}
          onPress={onRetry}
          leftIcon={<MaterialIcons name="refresh" size={18} color={colors.onPrimary} />}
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
    borderRadius: Radius.xl,
    borderWidth: 1,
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
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 18,
    textAlign: 'center',
  },
  desc: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
});
