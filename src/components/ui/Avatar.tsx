import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { FontFamily } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import {
  getCachedUserPhoto,
  loadUserPhoto,
  subscribeUserPhotos,
} from '@/utils/user-photo-cache';

interface AvatarProps {
  /** Optional user ID to automatically fetch and stay synced with the user's latest live profile photo. */
  uid?: string | null;
  /** Fallback/snapshot image URL (used instantly on first paint and for signed-out guests). */
  uri?: string | null;
  name: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GT';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Circular avatar that automatically displays the user's latest live profile photo
 * (when `uid` is provided) with automatic initials fallback when missing or broken.
 */
export function Avatar({ uid, uri, name, size = 44, style }: AvatarProps) {
  const { colors } = useTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);

  const getSnapshot = useCallback(
    () => (uid ? getCachedUserPhoto(uid) : undefined),
    [uid]
  );
  const getServerSnapshot = useCallback(() => undefined, []);

  const liveUri = useSyncExternalStore(
    subscribeUserPhotos,
    getSnapshot,
    getServerSnapshot
  );

  useEffect(() => {
    if (!uid) return;
    loadUserPhoto(uid).catch(() => {});
  }, [uid]);

  const resolvedUri =
    liveUri && liveUri.trim().length > 0
      ? liveUri.trim()
      : uri && uri.trim().length > 0
        ? uri.trim()
        : null;

  const showImage = Boolean(resolvedUri && failedUri !== resolvedUri);
  const radius = size / 2;
  const fontSize = Math.max(11, Math.round(size * 0.36));

  if (showImage && resolvedUri) {
    return (
      <Image
        key={resolvedUri}
        source={{ uri: resolvedUri }}
        onError={() => setFailedUri(resolvedUri)}
        style={[
          styles.base,
          {
            width: size,
            height: size,
            borderRadius: radius,
            borderColor: colors.outlineVariant,
            backgroundColor: colors.surfaceMuted,
          },
          style as object,
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.base,
        styles.fallback,
        {
          width: size,
          height: size,
          borderRadius: radius,
          borderColor: colors.outlineVariant,
          backgroundColor: colors.primaryContainer,
        },
        style,
      ]}>
      <Text style={[styles.initials, { fontSize, color: colors.onPrimaryContainer }]}>
        {getInitials(name)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontFamily: FontFamily.semiBold,
  },
});
