import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { StyleSheet, View } from 'react-native';

import { AppPalette, DarkPalette, LightPalette } from '@/constants/theme';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = '@gotogether_theme_mode';

interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  colors: AppPalette;
  toggleTheme: () => void;
  setTheme: (next: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'light',
  isDark: false,
  colors: LightPalette,
  toggleTheme: () => {},
  setTheme: () => {},
});

/**
 * Flicker-free persistent theme provider (Light / Dark).
 * Intentionally avoids animating root opacity or sliding opaque overlays,
 * because both flatten/flash Android elevated cards and shadows.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>('light');
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (active && (saved === 'light' || saved === 'dark')) {
          setMode(saved);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setMode(next);
    AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
  }, []);

  const toggleTheme = useCallback(() => {
    setMode((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      isDark: mode === 'dark',
      colors: mode === 'dark' ? DarkPalette : LightPalette,
      toggleTheme,
      setTheme,
    }),
    [mode, toggleTheme, setTheme]
  );

  // Prevent bright white flash on dark-mode phones while AsyncStorage resolves
  if (!hydrated) return null;

  return (
    <ThemeContext.Provider value={value}>
      <View
        style={[
          styles.container,
          { backgroundColor: value.colors.surface },
        ]}>
        {children}
      </View>
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
