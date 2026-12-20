import { Redirect } from 'expo-router';
import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { AppPalette } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';

export default function EntryGate() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { user, isGuest, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.loader}>
        <GoTogetherLoader
          label="Starting GoTogether..."
          sublabel="Your car & bike pool companion"
          icon="car"
        />
      </View>
    );
  }

  if (user || isGuest) {
    return <Redirect href="/(tabs)" />;
  }

  return <Redirect href="/landing" />;
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.surface,
  },
});
