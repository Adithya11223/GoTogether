import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { getOrCreateConversation } from '@/services/chat';
import {
  cancelPublishedRide,
  completePublishedRide,
  getRideBookings,
  getRideById,
  markBookingCashCollected,
  rejectBooking,
  setRideAcceptingBookings,
  updateBookingStatus,
} from '@/services/rides';
import { Booking, Ride } from '@/types/models';

export default function ManagePublishedRideScreen() {
  const { rideId } = useLocalSearchParams<{ rideId?: string }>();
  const { user, profile } = useAuth();
  const [ride, setRide] = useState<Ride | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(rideId));
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!rideId) return;
    try {
      const [rideDoc, rideBookings] = await Promise.all([
        getRideById(rideId),
        getRideBookings(rideId, user?.uid),
      ]);
      setRide(rideDoc);
      setBookings(rideBookings);
    } finally {
      setIsLoading(false);
    }
  }, [rideId, user?.uid]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleComplete = () => {
    if (!ride) return;
    Alert.alert('Complete Ride?', 'Mark this ride as completed and collect cash fares.', [
      { text: 'Not Yet', style: 'cancel' },
      {
        text: 'Complete',
        onPress: async () => {
          setBusy(true);
          try {
            await completePublishedRide(ride.id);
            Alert.alert('Ride Completed', 'Thanks for pooling with GoTogether!', [
              { text: 'Done', onPress: () => router.replace('/(tabs)/trips') },
            ]);
          } catch (err) {
            Alert.alert('Error', err instanceof Error ? err.message : 'Unable to complete ride.');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const handleCancelRide = () => {
    if (!ride) return;
    Alert.alert(
      'Cancel Published Ride?',
      'All booked passengers will be notified and cancelled.',
      [
        { text: 'Keep Ride', style: 'cancel' },
        {
          text: 'Cancel Ride',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await cancelPublishedRide(ride.id, 'Cancelled by host');
              Alert.alert('Ride Cancelled', 'Your ride has been cancelled.', [
                { text: 'OK', onPress: () => router.replace('/(tabs)/trips') },
              ]);
            } catch (err) {
              Alert.alert('Error', err instanceof Error ? err.message : 'Unable to cancel ride.');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleToggleAccepting = async (nextValue: boolean) => {
    if (!ride || busy) return;
    setBusy(true);
    try {
      await setRideAcceptingBookings(ride.id, nextValue);
      setRide({ ...ride, acceptingBookings: nextValue });
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to update ride status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (bookingId: string, nextStatus: 'confirmed' | 'rejected') => {
    setBusy(true);
    try {
      if (nextStatus === 'rejected') {
        await rejectBooking(bookingId, 'Declined by host');
      } else {
        await updateBookingStatus(bookingId, 'confirmed');
      }
      await loadData();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCash = async (booking: Booking) => {
    setBusy(true);
    try {
      await markBookingCashCollected(booking.id, !booking.cashCollected);
      await loadData();
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to update cash status.');
    } finally {
      setBusy(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Manage Ride" />
        <View style={styles.center}>
          <ActivityIndicator size="large" color={Palette.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!ride) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Manage Ride" />
        <View style={styles.center}>
          <Text style={styles.subText}>Ride not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const totalCash = bookings
    .filter((b) => b.status === 'confirmed')
    .reduce((sum, b) => sum + b.totalPrice, 0);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Manage Ride"
        subtitle={`${ride.origin.city} → ${ride.destination.city}`}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.rowBetween}>
            <Text style={styles.routeTitle}>
              {ride.origin.city} → {ride.destination.city}
            </Text>
            <View style={styles.statusPill}>
              <Text style={styles.statusText}>{ride.status.toUpperCase()}</Text>
            </View>
          </View>
          <Text style={styles.subText}>
            {format(new Date(ride.departureTime), 'EEE, dd MMM • hh:mm a')}
          </Text>
          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>
                {ride.totalSeats - ride.availableSeats}/{ride.totalSeats}
              </Text>
              <Text style={styles.subText}>Seats booked</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>₹{totalCash.toLocaleString('en-IN')}</Text>
              <Text style={styles.subText}>Cash to collect</Text>
            </View>
          </View>

          {ride.status === 'active' || ride.status === 'full' ? (
            <View style={styles.pauseRow}>
              <View style={styles.flex}>
                <Text style={styles.passengerName}>Accepting Bookings</Text>
                <Text style={styles.subText}>
                  {ride.acceptingBookings === false
                    ? 'Paused — hidden from passenger search'
                    : 'Visible and open for seat requests'}
                </Text>
              </View>
              <Switch
                value={ride.acceptingBookings !== false}
                disabled={busy}
                onValueChange={handleToggleAccepting}
                trackColor={{ false: Palette.surfaceMuted, true: Palette.primary }}
                thumbColor={Palette.surfaceCard}
              />
            </View>
          ) : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Passenger Roster</Text>
          {bookings.length === 0 ? (
            <View style={[styles.card, Shadow.card, { alignItems: 'center' }]}>
              <Text style={styles.subText}>No passengers have booked seats yet.</Text>
            </View>
          ) : (
            bookings.map((booking) => (
              <View key={booking.id} style={[styles.card, Shadow.card]}>
                <View style={styles.rowBetween}>
                  <View style={styles.flex}>
                    <Text style={styles.passengerName}>{booking.passengerSnapshot.fullName}</Text>
                    <Text style={styles.subText}>
                      {booking.seatsBooked} {booking.seatsBooked === 1 ? 'seat' : 'seats'} • ₹
                      {booking.totalPrice.toLocaleString('en-IN')} cash
                      {booking.seatLabels?.length ? ` • ${booking.seatLabels.join(', ')}` : ''}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusPill,
                      Boolean(booking.boardingVerifiedAt) && {
                        backgroundColor: Palette.successContainer,
                      },
                    ]}>
                    <Text style={styles.statusText}>
                      {booking.boardingVerifiedAt ? 'ONBOARD' : booking.status.toUpperCase()}
                    </Text>
                  </View>
                </View>

                {booking.status === 'confirmed' ? (
                  <Pressable
                    disabled={busy}
                    onPress={() => handleToggleCash(booking)}
                    style={[
                      styles.cashToggleRow,
                      Boolean(booking.cashCollected) && styles.cashToggleDone,
                    ]}>
                    <MaterialIcons
                      name={booking.cashCollected ? 'check-circle' : 'payments'}
                      size={16}
                      color={
                        booking.cashCollected
                          ? Palette.onSuccessContainer
                          : Palette.onSurfaceVariant
                      }
                    />
                    <Text
                      style={[
                        styles.cashToggleText,
                        Boolean(booking.cashCollected) && { color: Palette.onSuccessContainer },
                      ]}>
                      {booking.cashCollected
                        ? `Cash collected (₹${booking.totalPrice.toLocaleString('en-IN')})`
                        : `Mark ₹${booking.totalPrice.toLocaleString('en-IN')} cash collected`}
                    </Text>
                  </Pressable>
                ) : null}

                {booking.status === 'pending' ? (
                  <View style={styles.actionRow}>
                    <Pressable
                      disabled={busy}
                      onPress={() => handleDecision(booking.id, 'rejected')}
                      style={styles.rejectBtn}>
                      <Text style={styles.rejectText}>Reject</Text>
                    </Pressable>
                    <Pressable
                      disabled={busy}
                      onPress={() => handleDecision(booking.id, 'confirmed')}
                      style={styles.approveBtn}>
                      <Text style={styles.approveText}>Approve</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.actionRow}>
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
                              uid: booking.passengerId,
                              fullName: booking.passengerSnapshot.fullName,
                              photoURL: booking.passengerSnapshot.photoURL,
                              isVerified: booking.passengerSnapshot.isVerified,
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
                          Alert.alert(
                            'Chat unavailable',
                            err instanceof Error ? err.message : 'Please try again.'
                          );
                        }
                      }}
                      style={styles.msgBtn}>
                      <MaterialIcons name="chat-bubble-outline" size={16} color={Palette.onSurfaceMuted} />
                      <Text style={styles.msgBtnText}>Message</Text>
                    </Pressable>
                    {!booking.boardingVerifiedAt ? (
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: '/verify-boarding-otp',
                            params: { bookingId: booking.id },
                          })
                        }
                        style={styles.approveBtn}>
                        <Text style={styles.approveText}>Verify OTP</Text>
                      </Pressable>
                    ) : null}
                  </View>
                )}
              </View>
            ))
          )}
        </View>

        {ride.status !== 'completed' && ride.status !== 'cancelled' ? (
          <View style={styles.bottomActions}>
            <PrimaryButton
              label="Mark Ride Completed"
              disabled={busy}
              onPress={handleComplete}
              leftIcon={<MaterialIcons name="check-circle" size={18} color={Palette.onPrimary} />}
            />
            <SecondaryButton
              label="Cancel Published Ride"
              disabled={busy}
              onPress={handleCancelRide}
              leftIcon={<MaterialIcons name="cancel" size={18} color={Palette.error} />}
            />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.md, gap: Spacing.lg },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  routeTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface, flexShrink: 1 },
  subText: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  statusPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  statusText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  statsRow: { flexDirection: 'row', gap: Spacing.md, paddingTop: Spacing.sm },
  pauseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingTop: Spacing.md,
    marginTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Palette.outlineVariant,
  },
  statBox: {
    flex: 1,
    backgroundColor: Palette.surfaceMuted,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 2,
  },
  statVal: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.primary },
  section: { gap: Spacing.sm },
  sectionTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  passengerName: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  actionRow: { flexDirection: 'row', gap: Spacing.sm, paddingTop: 4 },
  rejectBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: Radius.full,
    backgroundColor: Palette.errorContainer,
  },
  rejectText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.error },
  approveBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: Radius.full,
    backgroundColor: Palette.primary,
  },
  approveText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onPrimary },
  msgBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
  },
  msgBtnText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurfaceMuted },
  cashToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
  },
  cashToggleDone: {
    backgroundColor: Palette.successContainer,
  },
  cashToggleText: {
    fontFamily: FontFamily.semiBold,
    fontSize: 12,
    color: Palette.onSurfaceMuted,
  },
  bottomActions: { gap: Spacing.sm },
});
