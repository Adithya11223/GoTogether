import '@/global.css';

import { FiraCode_600SemiBold } from '@expo-google-fonts/fira-code';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { MaterialIcons } from '@expo/vector-icons';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FloatingCallPopup } from '@/components/ui/FloatingCallPopup';
import { IncomingCallBanner } from '@/components/ui/IncomingCallBanner';
import { NotificationBridge } from '@/components/ui/NotificationBridge';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { FontFamily, Palette, Radius, Spacing } from '@/constants/theme';
import { ActiveCallProvider } from '@/providers/ActiveCallProvider';
import { AuthProvider } from '@/providers/AuthProvider';
import { PublishProvider } from '@/providers/PublishProvider';
import { SearchProvider } from '@/providers/SearchProvider';
import { ThemeProvider, useTheme } from '@/providers/ThemeProvider';
import { ensureVoiceGlobals } from '@/services/voice-bootstrap';
import { getFriendlyErrorMessage } from '@/utils/errors';

ensureVoiceGlobals();

SplashScreen.preventAutoHideAsync();

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <View style={errorStyles.container}>
      <View style={errorStyles.card}>
        <View style={errorStyles.iconWrap}>
          <MaterialIcons name="error-outline" size={30} color={Palette.error} />
        </View>
        <Text style={errorStyles.title}>Something went wrong</Text>
        <Text style={errorStyles.message}>
          {getFriendlyErrorMessage(
            error,
            'An unexpected error occurred. Your trips and data are safe.'
          )}
        </Text>
        <PrimaryButton label="Try Again" onPress={retry} style={errorStyles.btn} />
        <SecondaryButton
          label="Go to Explore"
          onPress={() => {
            retry();
            router.replace('/(tabs)');
          }}
          style={errorStyles.btn}
        />
      </View>
    </View>
  );
}

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    backgroundColor: Palette.surface,
  },
  card: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Palette.errorContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btn: {
    alignSelf: 'stretch',
  },
  title: {
    fontFamily: FontFamily.bold,
    fontSize: 20,
    color: Palette.onSurface,
    textAlign: 'center',
  },
  message: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 19,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
});

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    FiraCode_600SemiBold,
  });

  useEffect(() => {
    if (fontsLoaded) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <AuthProvider>
            <ActiveCallProvider>
              <SearchProvider>
                <PublishProvider>
                  <ThemedNavigationRoot />
                </PublishProvider>
              </SearchProvider>
            </ActiveCallProvider>
          </AuthProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function ThemedNavigationRoot() {
  const { isDark, colors } = useTheme();
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.surface },
        }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="landing" />
        <Stack.Screen name="login" />
        <Stack.Screen name="register" />
        <Stack.Screen name="otp-verification" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="select-origin" options={{ presentation: 'modal' }} />
        <Stack.Screen name="select-date" options={{ presentation: 'modal' }} />
        <Stack.Screen name="select-passengers" options={{ presentation: 'modal' }} />
        <Stack.Screen name="search-results" />
        <Stack.Screen name="ride-details" />
        <Stack.Screen name="seat-selection" />
        <Stack.Screen name="booking-checkout" />
        <Stack.Screen name="booking-confirmed" />
        <Stack.Screen name="add-vehicle" />
        <Stack.Screen name="publish-select-vehicle" />
        <Stack.Screen name="publish-step-1" />
        <Stack.Screen name="publish-route-map" />
        <Stack.Screen name="publish-step-2" />
        <Stack.Screen name="booked-ride-details" />
        <Stack.Screen name="manage-published-ride" />
        <Stack.Screen name="verify-boarding-otp" />
        <Stack.Screen name="boarding-verified" />
        <Stack.Screen name="direct-messaging" />
        <Stack.Screen name="chat-share-location" />
        <Stack.Screen
          name="voice-call"
          options={{
            animation: 'fade',
            gestureEnabled: false,
          }}
        />
        <Stack.Screen name="profile-vehicles" />
        <Stack.Screen name="verification-status" />
        <Stack.Screen name="safety-sos" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="permissions" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="pooler-profile" />
        <Stack.Screen name="ride-cancellation" />
        <Stack.Screen name="track/[token]" />
      </Stack>
      <NotificationBridge />
      <FloatingCallPopup />
      <IncomingCallBanner />
    </>
  );
}
