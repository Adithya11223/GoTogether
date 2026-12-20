import { MaterialIcons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandText } from '@/components/ui/BrandWordmark';
import { PermissionRationaleModal } from '@/components/ui/PermissionModal';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import {
  APP_PERMISSION_ITEMS,
  checkAllPermissions,
  openAppSettings,
  requestOsPermission,
  type PermissionInfo,
  type PermissionKey,
} from '@/services/permissions';

function getBadgeStyle(info: PermissionInfo | undefined, Palette: AppPalette) {
  if (!info) return { label: 'Checking', bg: Palette.surfaceMuted, color: Palette.onSurfaceVariant };
  if (info.status === 'granted') {
    return { label: 'Allowed', bg: Palette.successContainer, color: Palette.onSuccessContainer };
  }
  if (info.status === 'unavailable') {
    return { label: 'Dev Build', bg: Palette.amberContainer, color: Palette.onAmberContainer };
  }
  if (info.status === 'denied' && !info.canAskAgain) {
    return { label: 'Blocked', bg: Palette.errorContainer, color: Palette.error };
  }
  return { label: 'Ask on use', bg: Palette.surfaceMuted, color: Palette.onSurfaceVariant };
}

export default function PermissionsScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const [statuses, setStatuses] = useState<Partial<Record<PermissionKey, PermissionInfo>>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [pendingKey, setPendingKey] = useState<PermissionKey | null>(null);
  const [busyKey, setBusyKey] = useState<PermissionKey | null>(null);
  const [isAllowingAll, setIsAllowingAll] = useState(false);

  const refresh = useCallback(async () => {
    const next = await checkAllPermissions();
    setStatuses(next);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    checkAllPermissions().then((next) => {
      if (!active) return;
      setStatuses(next);
      setIsLoading(false);
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refresh();
      }
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, [refresh]);

  const handleRowAction = (key: PermissionKey) => {
    const info = statuses[key];
    if (info?.status === 'granted') return;
    if (info?.status === 'denied' && !info.canAskAgain) {
      openAppSettings(key);
      return;
    }
    setPendingKey(key);
  };

  const handleConfirmAllow = async () => {
    if (!pendingKey) return;
    const key = pendingKey;
    setPendingKey(null);
    setBusyKey(key);
    try {
      await requestOsPermission(key);
      await refresh();
    } finally {
      setBusyKey(null);
    }
  };

  const handleAllowAll = async () => {
    if (isAllowingAll) return;
    setIsAllowingAll(true);
    try {
      for (const item of APP_PERMISSION_ITEMS) {
        const info = statuses[item.key];
        if (info?.status === 'granted' || info?.status === 'unavailable') continue;
        if (info?.status === 'denied' && !info.canAskAgain) continue;
        await requestOsPermission(item.key, { silent: true });
      }
      await refresh();
    } finally {
      setIsAllowingAll(false);
    }
  };

  const grantedCount = APP_PERMISSION_ITEMS.filter(
    (item) => statuses[item.key]?.status === 'granted'
  ).length;
  const actionableRemaining = APP_PERMISSION_ITEMS.some((item) => {
    const info = statuses[item.key];
    return info && info.status !== 'granted' && info.status !== 'unavailable' && info.canAskAgain;
  });

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader title="App Permissions" />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Intro Summary Card */}
        <View style={[styles.heroCard, Shadow.card]}>
          <View style={styles.heroIcon}>
            <MaterialIcons name="security" size={24} color={Palette.primary} />
          </View>
          <View style={styles.flex}>
            <Text style={styles.heroTitle}>
              {isLoading ? 'Checking access...' : `${grantedCount} of 4 permissions allowed`}
            </Text>
            <BrandText style={styles.heroSub}>
              GoTogether only asks for access when needed and never shares your mobile number or
              private verification photos.
            </BrandText>
          </View>
        </View>

        {isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator size="small" color={Palette.primary} />
          </View>
        ) : (
          <View style={[styles.listCard, Shadow.card]}>
            {APP_PERMISSION_ITEMS.map((item, idx) => {
              const info = statuses[item.key];
              const badge = getBadgeStyle(info, Palette);
              const isGranted = info?.status === 'granted';
              const isBlocked = info?.status === 'denied' && !info.canAskAgain;
              const isBusy = busyKey === item.key;

              return (
                <View key={item.key}>
                  {idx > 0 ? <View style={styles.divider} /> : null}
                  <View style={styles.row}>
                    <View style={styles.iconCircle}>
                      <MaterialIcons name={item.icon} size={20} color={Palette.primary} />
                    </View>
                    <View style={styles.flex}>
                      <View style={styles.titleLine}>
                        <Text style={styles.rowTitle}>{item.title}</Text>
                        <View style={[styles.badge, { backgroundColor: badge.bg }]}>
                          <Text style={[styles.badgeText, { color: badge.color }]}>
                            {badge.label}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.rowSub}>{item.subtitle}</Text>
                    </View>

                    {!isGranted ? (
                      <Pressable
                        disabled={isBusy}
                        onPress={() => handleRowAction(item.key)}
                        style={[
                          styles.actionBtn,
                          isBlocked ? styles.actionBtnBlocked : styles.actionBtnPrimary,
                        ]}>
                        {isBusy ? (
                          <ActivityIndicator size="small" color={Palette.onPrimary} />
                        ) : (
                          <Text
                            style={[
                              styles.actionBtnText,
                              isBlocked && { color: Palette.error },
                            ]}>
                            {isBlocked ? 'Settings' : 'Allow'}
                          </Text>
                        )}
                      </Pressable>
                    ) : (
                      <MaterialIcons name="check-circle" size={22} color={Palette.success} />
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}

        <View style={styles.infoBox}>
          <MaterialIcons name="info-outline" size={18} color={Palette.onPrimaryContainer} />
          <Text style={styles.infoText}>
            Private ID call audio uses Microphone permission inside a LiveKit development build or
            APK. In Expo Go, live call ringing &amp; status sync work without microphone streaming.
          </Text>
        </View>

        <View style={styles.footerActions}>
          {actionableRemaining ? (
            <PrimaryButton
              label={isAllowingAll ? 'Requesting access...' : 'Allow Needed Permissions'}
              disabled={isAllowingAll}
              onPress={handleAllowAll}
            />
          ) : null}
          <SecondaryButton
            label="Open Device Settings"
            onPress={() => openAppSettings()}
            leftIcon={<MaterialIcons name="settings" size={18} color={Palette.onSurface} />}
          />
        </View>
      </ScrollView>

      <PermissionRationaleModal
        permission={pendingKey}
        onAllow={handleConfirmAllow}
        onDismiss={() => setPendingKey(null)}
      />
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1, minWidth: 0 },
  center: { paddingVertical: Spacing.xl, alignItems: 'center' },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.lg,
    gap: Spacing.md,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
  },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { fontFamily: FontFamily.bold, fontSize: 16, color: Palette.onSurface },
  heroSub: {
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 18,
    color: Palette.onSurfaceVariant,
    marginTop: 2,
  },
  listCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  divider: { height: 1, backgroundColor: Palette.outlineVariant },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, flexWrap: 'wrap' },
  rowTitle: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  rowSub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radius.full,
  },
  badgeText: { fontFamily: FontFamily.semiBold, fontSize: 10 },
  actionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radius.full,
    minWidth: 68,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnPrimary: { backgroundColor: Palette.primary },
  actionBtnBlocked: {
    backgroundColor: Palette.errorContainer,
    borderWidth: 1,
    borderColor: Palette.error,
  },
  actionBtnText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onPrimary },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.lg,
    backgroundColor: Palette.primaryContainer,
  },
  infoText: {
    flex: 1,
    fontFamily: FontFamily.regular,
    fontSize: 12,
    lineHeight: 18,
    color: Palette.onPrimaryContainer,
  },
  footerActions: { gap: Spacing.sm, marginTop: Spacing.xs },
});
