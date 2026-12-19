import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { getOrCreateConversation } from '@/services/chat';
import { getBookingById, getRideById } from '@/services/rides';
import { Booking, Ride } from '@/types/models';

export default function BookingConfirmedScreen() {
  const { bookingId } = useLocalSearchParams<{ bookingId?: string }>();
  const { user, profile } = useAuth();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [ride, setRide] = useState<Ride | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(bookingId));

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
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [bookingId]);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Palette.primary} />
        </View>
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
  const initials = ride.driverSnapshot.fullName
    .trim()
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.replace('/(tabs)')} style={styles.closeBtn}>
          <MaterialIcons name="close" size={20} color={Palette.onSurface} />
        </Pressable>
        <Text style={styles.refCode}>{refCode}</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}>
        {/* Hero */}
        <View style={styles.hero}>
          <View style={[styles.checkCircle, Shadow.card]}>
            <MaterialIcons name="check-circle" size={34} color={Palette.onSuccessContainer} />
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
          <View style={styles.otpCard}>
            <View style={styles.otpInfo}>
              <Text style={styles.otpLabel}>Boarding OTP</Text>
              <Text style={styles.otpSub}>Give to {firstName} at pickup</Text>
            </View>
            <View style={[styles.otpBox, Shadow.card]}>
              <Text style={styles.otpDigits}>{booking.boardingOtp}</Text>
            </View>
          </View>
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
            {ride.origin.city} → {ride.destination.city}
          </Text>
          <Text style={styles.subText}>
            {format(new Date(ride.departureTime), 'EEE, dd MMM • hh:mm a')}
          </Text>

          <View style={styles.detailsList}>
            <View style={styles.rowBetween}>
              <Text style={styles.subText}>Pickup point</Text>
              <Text style={styles.valBold} numberOfLines={1}>
                {booking.pickupNote || ride.origin.name}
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
            {ride.driverSnapshot.photoURL ? (
              <Image source={{ uri: ride.driverSnapshot.photoURL }} style={styles.avatar} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarText}>{initials || 'GT'}</Text>
              </View>
            )}
            <View style={styles.flex}>
              <View style={styles.nameRow}>
                <Text style={styles.driverName} numberOfLines={1}>
                  {ride.driverSnapshot.fullName}
                </Text>
                {ride.driverSnapshot.isVerified ? (
                  <MaterialIcons name="verified-user" size={16} color={Palette.primary} />
                ) : null}
              </View>
              <Text style={styles.subText}>Chat &amp; ID Call Unlocked</Text>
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
              onPress={() =>
                router.push({
                  pathname: '/voice-call',
                  params: {
                    role: 'caller',
                    peerName: ride.driverSnapshot.fullName,
                    peerId: ride.driverId,
                    routeLabel: `${ride.origin.city} → ${ride.destination.city}`,
                    vehicleType: ride.vehicleType,
                  },
                })
              }
              style={styles.callBtn}>
              <MaterialIcons name="call" size={18} color={Palette.onPrimaryContainer} />
            </Pressable>
          </View>
        </View>
      </ScrollView>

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

const styles = StyleSheet.create({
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
