import { MaterialIcons } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { FontFamily, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { hapticLight } from '@/utils/haptics';

export interface PeekAction {
  label: string;
  icon: React.ComponentProps<typeof MaterialIcons>['name'];
  onPress: () => void;
  destructive?: boolean;
}

interface PeekPreviewModalProps {
  visible: boolean;
  onClose: () => void;
  /** Preview card content rendered inside the floating popped window */
  children: React.ReactNode;
  /** iOS-style floating quick action list below the preview */
  actions: PeekAction[];
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * Cross-platform iPhone / WhatsApp-style Long-Press "Peek & Pop" preview modal.
 * Uses UI-thread Reanimated spring scale (0.93 -> 1) + dimmed backdrop crossfade.
 */
export function PeekPreviewModal({
  visible,
  onClose,
  children,
  actions,
}: PeekPreviewModalProps) {
  const { colors } = useTheme();
  const backdropOpacity = useSharedValue(0);
  const cardScale = useSharedValue(0.93);
  const cardOpacity = useSharedValue(0);
  const menuTranslateY = useSharedValue(14);
  const menuOpacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      backdropOpacity.set(
        withTiming(1, { duration: 160, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
      );
      cardOpacity.set(
        withTiming(1, { duration: 150, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
      );
      cardScale.set(
        withSpring(1, {
          duration: 240,
          dampingRatio: 0.92,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        })
      );
      menuOpacity.set(
        withTiming(1, { duration: 180, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
      );
      menuTranslateY.set(
        withSpring(0, {
          duration: 240,
          dampingRatio: 0.92,
          overshootClamping: true,
          reduceMotion: ReduceMotion.System,
        })
      );
    } else {
      backdropOpacity.set(0);
      cardScale.set(0.93);
      cardOpacity.set(0);
      menuTranslateY.set(14);
      menuOpacity.set(0);
    }
  }, [visible, backdropOpacity, cardScale, cardOpacity, menuTranslateY, menuOpacity]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const cardStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.get(),
    transform: [{ scale: cardScale.get() }],
  }));

  const menuStyle = useAnimatedStyle(() => ({
    opacity: menuOpacity.get(),
    transform: [{ translateY: menuTranslateY.get() }],
  }));

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}>
      <View style={styles.root}>
        <Animated.View style={[styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>

        <View style={styles.content} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.previewCard,
              { backgroundColor: colors.surfaceCard, borderColor: colors.outlineVariant },
              cardStyle,
            ]}>
            {children}
          </Animated.View>

          {actions.length > 0 ? (
            <Animated.View
              style={[
                styles.menuCard,
                { backgroundColor: colors.surfaceCard, borderColor: colors.outlineVariant },
                menuStyle,
              ]}>
              {actions.map((action, idx) => (
                <Pressable
                  key={action.label}
                  onPress={() => {
                    hapticLight();
                    onClose();
                    action.onPress();
                  }}
                  style={({ pressed }) => [
                    styles.menuRow,
                    idx > 0 && [styles.menuBorder, { borderTopColor: colors.outlineVariant }],
                    pressed && { backgroundColor: colors.surfaceMuted },
                  ]}>
                  <Text
                    style={[
                      styles.menuLabel,
                      { color: action.destructive ? colors.error : colors.onSurface },
                    ]}>
                    {action.label}
                  </Text>
                  <MaterialIcons
                    name={action.icon}
                    size={19}
                    color={action.destructive ? colors.error : colors.onSurface}
                  />
                </Pressable>
              ))}
            </Animated.View>
          ) : null}

          <Pressable onPress={onClose} style={styles.dismissHint}>
            <Text style={styles.dismissText}>Tap outside to close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.pageX,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
  content: {
    gap: Spacing.md,
    alignItems: 'stretch',
  },
  previewCard: {
    borderRadius: Radius.xl,
    borderWidth: 1,
    overflow: 'hidden',
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  menuCard: {
    alignSelf: 'flex-start',
    minWidth: 230,
    maxWidth: '88%',
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.lg,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 13,
  },
  menuBorder: {
    borderTopWidth: 1,
  },
  menuLabel: {
    fontFamily: FontFamily.semiBold,
    fontSize: 15,
  },
  dismissHint: {
    alignSelf: 'center',
    paddingVertical: 4,
  },
  dismissText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: 'rgba(255,255,255,0.85)',
  },
});
