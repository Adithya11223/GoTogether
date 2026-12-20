import React from 'react';
import { StyleProp, Text, TextStyle } from 'react-native';

import { BrandIdentity, FontFamily } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';

type BrandTone = 'auto' | 'dark' | 'light';

interface BrandWordmarkProps {
  size?: number;
  tone?: BrandTone;
  style?: StyleProp<TextStyle>;
}

function resolveNeutralColor(tone: BrandTone, isDark: boolean): string {
  if (tone === 'dark') return BrandIdentity.white;
  if (tone === 'light') return BrandIdentity.darkInk;
  return isDark ? BrandIdentity.white : BrandIdentity.darkInk;
}

/**
 * Exact GoTogether brand wordmark matching `assets/images/gotogether-icon.png`:
 * coral-red `#FA4E53` on "G" & "T", crisp white (dark bg) or deep ink (light bg) on "o" & "ogether".
 */
export function BrandWordmark({ size, tone = 'auto', style }: BrandWordmarkProps) {
  const { isDark } = useTheme();
  const neutral = resolveNeutralColor(tone, isDark);
  const sizedStyle: TextStyle = size
    ? {
        fontSize: size,
        lineHeight: Math.round(size * 1.2),
        letterSpacing: -(size * 0.025),
      }
    : {};

  return (
    <Text
      style={[
        {
          fontFamily: FontFamily.bold,
          color: neutral,
        },
        sizedStyle,
        style,
      ]}
      accessibilityLabel="GoTogether">
      <Text style={{ fontFamily: FontFamily.bold, color: BrandIdentity.red }}>G</Text>
      <Text style={{ fontFamily: FontFamily.bold, color: neutral }}>o</Text>
      <Text style={{ fontFamily: FontFamily.bold, color: BrandIdentity.red }}>T</Text>
      <Text style={{ fontFamily: FontFamily.bold, color: neutral }}>ogether</Text>
    </Text>
  );
}

interface BrandTextProps {
  children: string;
  tone?: BrandTone;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}

/**
 * Renders any sentence while styling every "GoTogether" occurrence with the exact
 * coral-red `G`/`T` and bold geometric brand font from the app icon.
 */
export function BrandText({ children, tone = 'auto', style, numberOfLines }: BrandTextProps) {
  const { isDark } = useTheme();
  const neutral = resolveNeutralColor(tone, isDark);
  const parts = children.split(/(GoTogether)/g);

  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {parts.map((part, idx) =>
        part === 'GoTogether' ? (
          <Text key={idx} style={{ fontFamily: FontFamily.bold, color: neutral }}>
            <Text style={{ fontFamily: FontFamily.bold, color: BrandIdentity.red }}>G</Text>
            o
            <Text style={{ fontFamily: FontFamily.bold, color: BrandIdentity.red }}>T</Text>
            ogether
          </Text>
        ) : (
          part
        )
      )}
    </Text>
  );
}
