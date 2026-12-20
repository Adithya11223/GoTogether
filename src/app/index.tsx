import { Redirect } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { Palette } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';

export default function EntryGate() {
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

const styles = StyleSheet.create({
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.surface,
  },
});
