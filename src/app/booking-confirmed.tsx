import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { IosScrollView } from '@/components/ui/IosScrollView';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { FontFamily, AppPalette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { useAuth } from '@/providers/AuthProvider';
import {
  buildConversationId,
  getConversationById,
  getOrCreateConversation,
} from '@/services/chat';
import { getBookingById, getRideById } from '@/services/rides';
import { Booking, Ride } from '@/types/models';
import { hapticSuccess } from '@/utils/haptics';
import { openPhoneDialer } from '@/utils/phone';
import { useBookingSuccessSound } from '@/utils/sounds';

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

export default function BookingConfirmedScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { user, profile } = useAuth();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [ride, setRide] = useState<Ride | null>(null);
  const [driverConvPhone, setDriverConvPhone] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(Boolean(bookingId));
  const playSuccessSound = useBookingSuccessSound();
  const playedSoundRef = useRef(false);

  // Celebratory spring pop + expanding mint halo + staggered OTP card entrance
  const checkScale = useSharedValue(0.86);
  const checkOpacity = useSharedValue(0);
  const haloScale = useSharedValue(0.85);
  const haloOpacity = useSharedValue(0);
  const otpTranslateY = useSharedValue(18);
  const otpOpacity = useSharedValue(0);

  useEffect(() => {
    if (isLoading || !booking || !ride) return;
    hapticSuccess();
    if (!playedSoundRef.current) {
      playedSoundRef.current = true;
      playSuccessSound();
    }
    checkOpacity.set(
      withTiming(1, { duration: 180, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
    );
    checkScale.set(
      withSpring(1, {
        duration: 320,
        dampingRatio: 0.82,
        overshootClamping: true,
        reduceMotion: ReduceMotion.System,
      })
    );
    haloOpacity.set(
      withSequence(
        withTiming(0.45, { duration: 160, easing: EASE_OUT, reduceMotion: ReduceMotion.System }),
        withTiming(0, { duration: 580, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
      )
    );
    haloScale.set(
      withTiming(1.9, { duration: 750, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
    );
    otpOpacity.set(
      withDelay(
        140,
        withTiming(1, { duration: 240, easing: EASE_OUT, reduceMotion: ReduceMotion.System })
      )
    );
    otpTranslateY.set(
      withDelay(
        140,
        withSpring(0, { duration: 360, dampingRatio: 0.85, reduceMotion: ReduceMotion.System })
      )
    );
  }, [isLoading, booking, ride, playSuccessSound, checkScale, checkOpacity, haloScale, haloOpacity, otpTranslateY, otpOpacity]);

  const checkAnimStyle = useAnimatedStyle(() => ({
    opacity: checkOpacity.get(),
    transform: [{ scale: checkScale.get() }],
  }));
  const haloAnimStyle = useAnimatedStyle(() => ({
    opacity: haloOpacity.get(),
    transform: [{ scale: haloScale.get() }],
  }));
  const otpAnimStyle = useAnimatedStyle(() => ({
    opacity: otpOpacity.get(),
    transform: [{ translateY: otpTranslateY.get() }],
  }));

  useEffect(() => {
    if (!bookingId) {
      return;
    }
    let mounted = true;
    (async () => {
      try {
        const b = await getBookingById(bookingId);
        const r = b ? await getRideById(b.rideId) : null;
        if (mounted) {
          setBooking(b);
          setRide(r);
        }
        if (b && r && user?.uid && !b.driverPhone) {
          const convId = buildConversationId(user.uid, r.driverId, r.id);
          getConversationById(convId)
            .then((conv) => {
              if (mounted && conv?.participantPhones?.[r.driverId]) {
                setDriverConvPhone(conv.participantPhones[r.driverId]);
              }
            })
            .catch(() => {});
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [bookingId, user?.uid]);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <GoTogetherLoader
          label="Confirming your booking..."
          sublabel="Preparing boarding OTP & trip pass"
        />
      </SafeAreaView>
    );
  }

  if (!booking || !ride) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <Text style={styles.subText}>Booking not found.</Text>
          <PrimaryButton label="Back to Explore" onPress={() => router.replace('/(tabs)')} />
        </View>
      </SafeAreaView>
    );
  }

  const isBike = ride.vehicleType === 'bike';
  const refCode = `#GT-${booking.id.slice(0, 6).toUpperCase()}`;
  const firstName = ride.driverSnapshot.fullName.trim().split(/\s+/)[0] || 'driver';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.replace('/(tabs)')} style={styles.closeBtn}>
          <MaterialIcons name="close" size={20} color={Palette.onSurface} />
        </Pressable>
        <Text style={styles.refCode}>{refCode}</Text>
      </View>

      <IosScrollView
        contentContainerStyle={styles.scrollContent}>
        {/* Hero */}
        <View style={styles.hero}>
          <View style={styles.checkWrap}>
            <Animated.View style={[styles.checkHalo, haloAnimStyle]} />
            <Animated.View style={[styles.checkCircle, checkAnimStyle]}>
              <MaterialIcons name="check-circle" size={34} color={Palette.onSuccessContainer} />
            </Animated.View>
          </View>
          <Text style={styles.headline}>
            {booking.status === 'confirmed' ? 'Booking Confirmed' : 'Booking Requested'}
          </Text>
          <Text style={styles.subCenter}>
            Your seat is reserved. Share your boarding OTP at pickup and pay cash on completion.
          </Text>
        </View>

        {/* Boarding OTP Card */}
        {booking.boardingOtp ? (
          <Animated.View style={[styles.otpCard, otpAnimStyle]}>
            <View style={styles.otpInfo}>
              <Text style={styles.otpLabel}>Boarding OTP</Text>
              <Text style={styles.otpSub}>Give to {firstName} at pickup</Text>
            </View>
            <View style={[styles.otpBox, Shadow.card]}>
              <Text style={styles.otpDigits}>{booking.boardingOtp}</Text>
            </View>
          </Animated.View>
        ) : null}

        {/* Trip Summary */}
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.rowBetween}>
            <View style={[styles.modeBadge, isBike ? styles.bikeBadge : styles.carBadge]}>
              <MaterialIcons
                name={isBike ? 'two-wheeler' : 'directions-car'}
                size={14}
                color={isBike ? Palette.onAmberBike : Palette.onPrimaryContainer}
              />
              <Text style={[styles.modeText, isBike ? styles.bikeText : styles.carText]}>
                {isBike
                  ? 'Bike Pool • 1 Pillion'
                  : `Car Pool • ${booking.seatsBooked} ${booking.seatsBooked === 1 ? 'Seat' : 'Seats'}`}
              </Text>
            </View>
            {ride.estimatedDistanceKm ? (
              <Text style={styles.subText}>{Math.round(ride.estimatedDistanceKm)} km</Text>
            ) : null}
          </View>

          <Text style={styles.routeTitle}>
            {booking.pickupPoint?.city || ride.origin.city} →{' '}
            {booking.dropPoint?.city || ride.destination.city}
          </Text>
          <Text style={styles.subText}>
            {format(new Date(ride.departureTime), 'EEE, dd MMM • hh:mm a')}
          </Text>

          <View style={styles.detailsList}>
            <View style={styles.rowBetween}>
              <Text style={styles.subText}>Pickup point</Text>
              <Text style={styles.valBold} numberOfLines={1}>
                {booking.pickupNote || booking.pickupPoint?.name || ride.origin.name}
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={styles.subText}>Vehicle</Text>
              <Text style={styles.valRegular} numberOfLines={1}>
                {ride.vehicleSnapshot.model} • {ride.vehicleSnapshot.plateNumber}
              </Text>
            </View>
            {booking.seatLabels?.length ? (
              <View style={styles.rowBetween}>
                <Text style={styles.subText}>Seats</Text>
                <Text style={styles.valBold}>{booking.seatLabels.join(', ')}</Text>
              </View>
            ) : null}
            <View style={styles.rowBetween}>
              <Text style={styles.subText}>Cash on Completion</Text>
              <Text style={styles.valBold}>₹{booking.totalPrice.toLocaleString('en-IN')}</Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={styles.subText}>Online Charge</Text>
              <View style={styles.zeroPill}>
                <Text style={styles.zeroText}>₹0.00 Charged</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Driver Contact */}
        <View style={[styles.driverCard, Shadow.card]}>
          <View style={styles.driverLeft}>
            <Avatar
              uid={ride.driverId}
              uri={ride.driverSnapshot.photoURL}
              name={ride.driverSnapshot.fullName}
              size={44}
            />
            <View style={styles.flex}>
              <View style={styles.nameRow}>
                <Text style={styles.driverName} numberOfLines={1}>
                  {ride.driverSnapshot.fullName}
                </Text>
                {ride.driverSnapshot.isVerified ? (
                  <MaterialIcons name="verified-user" size={16} color={Palette.primary} />
                ) : null}
              </View>
              <Text style={styles.subText}>Chat &amp; Phone Call Unlocked</Text>
            </View>
          </View>

          <View style={styles.actionIcons}>
            <Pressable
              onPress={async () => {
                if (!user) return;
                try {
                  const conv = await getOrCreateConversation({
                    currentUser: {
                      uid: user.uid,
                      fullName: profile?.fullName || user.displayName || 'GoTogether Member',
                      photoURL: profile?.photoURL,
                      isVerified: Boolean(profile?.isVerified),
                    },
                    currentUserPhone: profile?.phoneNumber,
                    otherUser: {
                      uid: ride.driverId,
                      fullName: ride.driverSnapshot.fullName,
                      photoURL: ride.driverSnapshot.photoURL,
                      isVerified: ride.driverSnapshot.isVerified,
                    },
                    rideId: ride.id,
                    rideSummary: {
                      originCity: ride.origin.city,
                      destinationCity: ride.destination.city,
                      vehicleType: ride.vehicleType,
                      departureTime: ride.departureTime,
                    },
                  });
                  router.push({
                    pathname: '/direct-messaging',
                    params: { conversationId: conv.id },
                  });
                } catch (err) {
                  Alert.alert('Chat unavailable', err instanceof Error ? err.message : 'Try again.');
                }
              }}
              style={styles.chatBtn}>
              <MaterialIcons name="chat-bubble-outline" size={18} color={Palette.onSurface} />
            </Pressable>
            <Pressable
              onPress={async () => {
                let phone = booking.driverPhone || driverConvPhone;
                if (!phone && user?.uid) {
                  try {
                    const freshBooking = await getBookingById(booking.id);
                    if (freshBooking?.driverPhone) {
                      setBooking(freshBooking);
                      phone = freshBooking.driverPhone;
                    } else {
                      const freshConv = await getConversationById(
                        buildConversationId(user.uid, ride.driverId, ride.id)
                      );
                      const convPhone = freshConv?.participantPhones?.[ride.driverId];
                      if (convPhone) {
                        setDriverConvPhone(convPhone);
                        phone = convPhone;
                      }
                    }
                  } catch {
                    // Fall through to dialer helper alert
                  }
                }
                openPhoneDialer(phone, ride.driverSnapshot.fullName);
              }}
              accessibilityLabel="Call driver"
              style={styles.callBtn}>
              <MaterialIcons name="call" size={18} color={Palette.onPrimaryContainer} />
            </Pressable>
          </View>
        </View>
      </IosScrollView>

      <View style={styles.footer}>
        <PrimaryButton
          label="View in My Trips"
          onPress={() => router.replace('/(tabs)/trips')}
          leftIcon={<MaterialIcons name="route" size={18} color={Palette.onPrimary} />}
        />
      </View>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xl, gap: Spacing.md },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refCode: { fontFamily: FontFamily.monoSemiBold, fontSize: 13, color: Palette.onSurfaceVariant },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.lg,
  },
  hero: { alignItems: 'center', gap: Spacing.sm },
  checkWrap: {
    width: 76,
    height: 76,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkHalo: {
    position: 'absolute',
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Palette.mintHighlight,
  },
  checkCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Palette.successContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: { fontFamily: FontFamily.bold, fontSize: 24, color: Palette.onSurface },
  subCenter: {
    fontFamily: FontFamily.regular,
    fontSize: 14,
    lineHeight: 20,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
    maxWidth: 310,
  },
  otpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    backgroundColor: Palette.primaryContainer,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outline,
    padding: Spacing.lg,
  },
  otpInfo: { flex: 1, gap: 2 },
  otpLabel: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onPrimaryContainer },
  otpSub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onPrimaryContainer },
  otpBox: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceCard,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  otpDigits: {
    fontFamily: FontFamily.monoSemiBold,
    fontSize: 22,
    letterSpacing: 4,
    color: Palette.primary,
  },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  carBadge: { backgroundColor: Palette.primaryContainer },
  bikeBadge: { backgroundColor: Palette.amberBike },
  modeText: { fontFamily: FontFamily.semiBold, fontSize: 12 },
  carText: { color: Palette.onPrimaryContainer },
  bikeText: { color: Palette.onAmberBike },
  routeTitle: { fontFamily: FontFamily.semiBold, fontSize: 18, color: Palette.onSurface },
  subText: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  detailsList: { gap: Spacing.sm, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Palette.outlineVariant },
  valBold: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurface, flexShrink: 1, textAlign: 'right' },
  valRegular: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurface, flexShrink: 1, textAlign: 'right' },
  zeroPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
  },
  zeroText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSuccessContainer },
  driverCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.md,
  },
  driverLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minWidth: 0 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarFallback: { backgroundColor: Palette.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onPrimaryContainer },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  driverName: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface, flexShrink: 1 },
  actionIcons: { flexDirection: 'row', gap: Spacing.xs },
  chatBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    backgroundColor: Palette.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.pageX,
    paddingVertical: Spacing.md,
  },
});
