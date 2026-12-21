import { MaterialIcons } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { FontFamily, Radius } from '@/constants/theme';
import { formatCallTimer, useActiveCall } from '@/providers/ActiveCallProvider';

/**
 * Floating WhatsApp-style draggable call popup shown over every app screen
 * whenever a call is live and the user navigates away from `/voice-call`.
 * Tapping expands back to full-screen without cutting or reconnecting audio.
 */
export function FloatingCallPopup() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const {
    session,
    peerId,
    peerName,
    participantCount,
    isMuted,
    isLocalHold,
    isRemoteHold,
    seconds,
    isCallLive,
    waitingCall,
    toggleMute,
    endActiveCall,
    openCallScreen,
  } = useActiveCall();

  const offsetY = useSharedValue(0);
  const startY = useSharedValue(0);
  const topOffset = Math.max(insets.top, 12) + 8;
  const maxDragY = Math.max(
    0,
    windowHeight - topOffset - Math.max(insets.bottom, 12) - 86
  );

  // Vertical-only drag strictly inside horizontal & vertical safe margins
  const dragGesture = Gesture.Pan()
    .minDistance(8)
    .onStart(() => {
      startY.value = offsetY.value;
    })
    .onUpdate((e) => {
      offsetY.value = Math.max(0, Math.min(maxDragY, startY.value + e.translationY));
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: offsetY.value }],
  }));

  if (!isCallLive || pathname === '/voice-call') {
    return null;
  }

  const isMerged = Boolean(session?.mergedIntoRoom && session?.participants?.length);
  const titleText = waitingCall
    ? `Call Waiting: ${waitingCall.callerName}`
    : isMerged
      ? `Merged Call · ${Math.max(participantCount, session?.participants?.length ?? 2)}`
      : peerName;

  const statusText = waitingCall
    ? 'Tap to answer or hold'
    : !session
      ? 'Calling...'
      : session.status === 'ringing'
        ? session.calleeRingingAt
          ? 'Ringing...'
          : 'Calling...'
        : isLocalHold
          ? `On Hold · ${formatCallTimer(seconds)}`
          : isRemoteHold
            ? `Held · ${formatCallTimer(seconds)}`
            : formatCallTimer(seconds);

  const dotColor = waitingCall
    ? '#5EEAD4'
    : isLocalHold || isRemoteHold
      ? '#FCD34D'
      : session?.status === 'accepted'
        ? '#22C55E'
        : '#5EEAD4';

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { top: topOffset },
        animatedStyle,
      ]}>
      <View style={styles.pill}>
        <GestureDetector gesture={dragGesture}>
          <Pressable
            onPress={openCallScreen}
            accessibilityRole="button"
            accessibilityLabel="Return to active call"
            style={({ pressed }) => [styles.left, pressed && styles.pillPressed]}>
            <View style={styles.avatarWrap}>
              {isMerged ? (
                <View style={styles.groupIcon}>
                  <MaterialIcons name="groups" size={18} color="#5EEAD4" />
                </View>
              ) : (
                <Avatar uid={peerId} name={peerName} size={34} />
              )}
              <View style={[styles.liveDot, { backgroundColor: dotColor }]} />
            </View>
            <View style={styles.textCol}>
              <Text style={styles.name} numberOfLines={1}>
                {titleText}
              </Text>
              <Text
                style={[
                  styles.status,
                  (isLocalHold || isRemoteHold) && { color: '#FDE68A' },
                  Boolean(waitingCall) && { color: '#5EEAD4' },
                ]}
                numberOfLines={1}>
                {statusText}
              </Text>
            </View>
          </Pressable>
        </GestureDetector>

        <View style={styles.actions}>
          <Pressable
            onPress={toggleMute}
            accessibilityRole="button"
            accessibilityLabel={isMuted ? 'Unmute microphone' : 'Mute microphone'}
            style={({ pressed }) => [
              styles.miniBtn,
              isMuted && styles.miniBtnMuted,
              pressed && styles.pillPressed,
            ]}>
            <MaterialIcons
              name={isMuted ? 'mic-off' : 'mic'}
              size={17}
              color={isMuted ? '#0A0A0C' : '#FFFFFF'}
            />
          </Pressable>

          <Pressable
            onPress={() => {
              endActiveCall().catch(() => {});
            }}
            accessibilityRole="button"
            accessibilityLabel="End call"
            style={({ pressed }) => [
              styles.miniBtn,
              styles.miniBtnEnd,
              pressed && styles.pillPressed,
            ]}>
            <MaterialIcons name="call-end" size={17} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 14,
    right: 14,
    alignItems: 'center',
    zIndex: 999,
    elevation: 16,
  },
  pill: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: Radius.full,
    backgroundColor: 'rgba(14, 14, 18, 0.96)',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.28)',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
    overflow: 'hidden',
  },
  pillPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
  left: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatarWrap: {
    position: 'relative',
  },
  groupIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(47, 184, 156, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(94, 234, 212, 0.45)',
  },
  liveDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#0E0E12',
  },
  textCol: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    fontFamily: FontFamily.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
  status: {
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 11.5,
    color: '#99F6E4',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 0,
  },
  miniBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  miniBtnMuted: {
    backgroundColor: '#FFFFFF',
  },
  miniBtnEnd: {
    backgroundColor: '#DC2626',
  },
});
