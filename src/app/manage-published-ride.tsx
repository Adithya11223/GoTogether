import { MaterialIcons } from '@expo/vector-icons';
import { format, formatDistanceToNow } from 'date-fns';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { CabinSeatingMap } from '@/components/ui/CabinSeatingMap';
import { ErrorStateCard } from '@/components/ui/ErrorStateCard';
import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { LiveTripShareCard } from '@/components/ui/LiveTripShareCard';
import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { SecondaryButton } from '@/components/ui/SecondaryButton';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { useTheme } from '@/providers/ThemeProvider';
import { getOrCreateConversation } from '@/services/chat';
import { getRideReviews, REVIEW_TAG_OPTIONS, submitReview } from '@/services/reviews';
import {
  cancelPublishedRide,
  completePublishedRide,
  getRideBookings,
  getRideById,
  markBookingCashCollected,
  rejectBooking,
  setRideAcceptingBookings,
  syncBookingDriverPhone,
  updateBookingStatus,
} from '@/services/rides';
import { getVehicleById } from '@/services/users';
import { Booking, Review, Ride } from '@/types/models';
import { logError } from '@/utils/errors';
import { hapticSuccess } from '@/utils/haptics';
import { useAppSound } from '@/utils/sounds';

export default function ManagePublishedRideScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { rideId } = useLocalSearchParams<{ rideId?: string }>();
  const { user, profile } = useAuth();
  const playPublished = useAppSound('poolPublished');
  const playSaved = useAppSound('itemSaved');
  const [ride, setRide] = useState<Ride | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [vehiclePhotoUrl, setVehiclePhotoUrl] = useState<string | null>(null);
  const [vehicleImgFailed, setVehicleImgFailed] = useState(false);
  const [isLoading, setIsLoading] = useState(Boolean(rideId));
  const [loadError, setLoadError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  // Two-way Review Passenger Modal state
  const [reviewBooking, setReviewBooking] = useState<Booking | null>(null);
  const [rating, setRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const uid = user?.uid;
  const myPhoneNumber = profile?.phoneNumber?.trim() || '';
  const loadSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadData = useCallback(async () => {
    if (!rideId) return;
    const seq = ++loadSeqRef.current;
    try {
      const [rideDoc, rideBookings, rideReviews] = await Promise.all([
        getRideById(rideId),
        getRideBookings(rideId, uid, { includeClosed: true }),
        getRideReviews(rideId),
      ]);
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setRide(rideDoc);
      setBookings(rideBookings);
      setReviews(rideReviews);
      setVehiclePhotoUrl(rideDoc?.vehicleSnapshot.photoURL || null);
      setLoadError(null);

      // Automatically share the host's mobile number onto matched bookings missing it
      if (myPhoneNumber && uid && rideDoc?.driverId === uid) {
        const missing = rideBookings.filter(
          (b) =>
            (b.status === 'confirmed' || b.status === 'pending') &&
            b.driverPhone !== myPhoneNumber
        );
        for (const b of missing) {
          syncBookingDriverPhone(b.id, myPhoneNumber).catch(() => { });
        }
      }

      if (rideDoc && !rideDoc.vehicleSnapshot.photoURL && rideDoc.vehicleId) {
        getVehicleById(rideDoc.vehicleId)
          .then((v) => {
            if (mountedRef.current && seq === loadSeqRef.current && v?.photoURL) {
              setVehiclePhotoUrl(v.photoURL);
            }
          })
          .catch(() => { });
      }
    } catch (err) {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      logError('ManagePublishedRide.load', err);
      setLoadError(err);
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [rideId, uid, myPhoneNumber]);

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
            hapticSuccess();
            playPublished();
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
        await updateBookingStatus(bookingId, 'confirmed', profile?.phoneNumber);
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

  const openPassengerReview = (booking: Booking) => {
    setReviewBooking(booking);
    setRating(5);
    setSelectedTags([]);
    setComment('');
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleSubmitPassengerReview = async () => {
    if (!user || !ride || !reviewBooking || submittingReview) return;
    setSubmittingReview(true);
    try {
      await submitReview({
        bookingId: reviewBooking.id,
        rideId: ride.id,
        reviewerId: user.uid,
        reviewerSnapshot: {
          fullName: profile?.fullName || user.displayName || 'GoTogether Member',
          photoURL: profile?.photoURL,
          isVerified: Boolean(profile?.isVerified),
        },
        revieweeId: reviewBooking.passengerId,
        reviewerRole: 'driver',
        rating,
        tags: selectedTags,
        comment: comment.trim() || undefined,
        routeLabel: `${ride.origin.city} → ${ride.destination.city}`,
      });
      setReviewBooking(null);
      await loadData();
      hapticSuccess();
      playSaved();
      Alert.alert('Review submitted', 'Thanks for rating your co-traveller!');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Trip Details" />
        <GoTogetherLoader
          label="Loading trip summary..."
          sublabel="Fetching seating chart, passengers & reviews"
        />
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Trip Details" />
        <View style={{ padding: Spacing.pageX, flex: 1, justifyContent: 'center' }}>
          <ErrorStateCard
            error={loadError}
            onRetry={() => {
              setIsLoading(true);
              setLoadError(null);
              loadData();
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!ride) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Trip Details" />
        <View style={styles.center}>
          <Text style={styles.subText}>Ride not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const isCompleted = ride.status === 'completed';
  const isCancelled = ride.status === 'cancelled';
  const isClosedRide = isCompleted || isCancelled;
  const isBike = ride.vehicleType === 'bike';

  const billableBookings = bookings.filter(
    (b) => b.status === 'confirmed' || b.status === 'completed'
  );
  const totalCash = billableBookings.reduce((sum, b) => sum + b.totalPrice, 0);
  const seatsBooked = Math.max(0, ride.totalSeats - ride.availableSeats);

  // Reviews passengers left about this ride / host
  const receivedReviews = reviews.filter((r) => r.revieweeId === ride.driverId);
  const rideAvgRating =
    receivedReviews.length > 0
      ? receivedReviews.reduce((sum, r) => sum + r.rating, 0) / receivedReviews.length
      : null;

  const headerTitle = isCompleted
    ? 'Trip Summary'
    : isCancelled
      ? 'Cancelled Ride'
      : 'Manage Ride';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title={headerTitle}
        subtitle={`${ride.origin.city} → ${ride.destination.city}`}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Route + Vehicle Cover Card */}
        <View style={[styles.card, Shadow.card]}>
          <View style={styles.coverWrap}>
            <Image
              source={
                vehiclePhotoUrl && !vehicleImgFailed
                  ? { uri: vehiclePhotoUrl }
                  : isBike
                    ? require('@/assets/images/vehicle-bike.jpg')
                    : require('@/assets/images/vehicle-car.jpg')
              }
              onError={() => setVehicleImgFailed(true)}
              style={styles.coverImg}
              resizeMode="cover"
            />
          </View>

          <View style={styles.rowBetween}>
            <Text style={styles.routeTitle}>
              {ride.origin.city} → {ride.destination.city}
            </Text>
            <View
              style={[
                styles.statusPill,
                isCompleted && { backgroundColor: Palette.successContainer },
                isCancelled && { backgroundColor: Palette.errorContainer },
              ]}>
              <Text
                style={[
                  styles.statusText,
                  isCompleted && { color: Palette.onSuccessContainer },
                  isCancelled && { color: Palette.error },
                ]}>
                {ride.status.toUpperCase()}
              </Text>
            </View>
          </View>

          <Text style={styles.subText}>
            {format(new Date(ride.departureTime), 'EEE, dd MMM yyyy • hh:mm a')}
            {ride.estimatedDistanceKm ? ` • ${Math.round(ride.estimatedDistanceKm)} km` : ''}
          </Text>

          <View style={styles.vehicleLine}>
            <MaterialIcons
              name={isBike ? 'two-wheeler' : 'directions-car'}
              size={15}
              color={isBike ? Palette.amberBike : Palette.primary}
            />
            <Text style={styles.vehicleText} numberOfLines={1}>
              {ride.vehicleSnapshot.make} {ride.vehicleSnapshot.model} •{' '}
              {ride.vehicleSnapshot.plateNumber}
            </Text>
          </View>

          {isCancelled && ride.cancellationReason ? (
            <View style={styles.cancelNote}>
              <MaterialIcons name="info-outline" size={15} color={Palette.error} />
              <Text style={styles.cancelNoteText}>Reason: {ride.cancellationReason}</Text>
            </View>
          ) : null}

          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>₹{ride.pricePerSeat.toLocaleString('en-IN')}</Text>
              <Text style={styles.subText}>Price / seat</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>
                {seatsBooked}/{ride.totalSeats}
              </Text>
              <Text style={styles.subText}>Seats booked</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>₹{totalCash.toLocaleString('en-IN')}</Text>
              <Text style={styles.subText}>{isCompleted ? 'Total fare' : 'Cash due'}</Text>
            </View>
          </View>

          {!isClosedRide && (ride.status === 'active' || ride.status === 'full') ? (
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

        {user && !isClosedRide ? (
          <LiveTripShareCard
            ride={ride}
            ownerId={user.uid}
            ownerName={profile?.fullName || user.displayName || 'GoTogether Member'}
            ownerRole="driver"
          />
        ) : null}

        {/* Ride Rating & Reviews Received (shown on completed rides or if reviews exist) */}
        {isCompleted || receivedReviews.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Ratings &amp; Reviews Received</Text>
              {rideAvgRating !== null ? (
                <View style={styles.ratingAvgPill}>
                  <MaterialIcons name="star" size={14} color={Palette.onAmberContainer} />
                  <Text style={styles.ratingAvgText}>
                    {rideAvgRating.toFixed(1)} ({receivedReviews.length})
                  </Text>
                </View>
              ) : null}
            </View>

            {receivedReviews.length === 0 ? (
              <View style={[styles.card, Shadow.card, { alignItems: 'center' }]}>
                <MaterialIcons name="star-outline" size={26} color={Palette.onSurfaceVariant} />
                <Text style={styles.subText}>
                  No passenger reviews for this ride yet. Ratings will update your overall profile
                  score automatically!
                </Text>
              </View>
            ) : (
              receivedReviews.map((review) => (
                <View key={review.id} style={[styles.card, Shadow.card]}>
                  <View style={styles.rowBetween}>
                    <View style={styles.reviewAuthor}>
                      <Avatar
                        uid={review.reviewerId}
                        uri={review.reviewerSnapshot.photoURL}
                        name={review.reviewerSnapshot.fullName}
                        size={36}
                      />
                      <View>
                        <Text style={styles.passengerName}>
                          {review.reviewerSnapshot.fullName}
                        </Text>
                        <Text style={styles.subText}>
                          {formatDistanceToNow(new Date(review.createdAt), { addSuffix: true })}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.ratingAvgPill}>
                      <MaterialIcons name="star" size={13} color={Palette.onAmberContainer} />
                      <Text style={styles.ratingAvgText}>{review.rating}.0</Text>
                    </View>
                  </View>

                  {review.tags && review.tags.length > 0 ? (
                    <View style={styles.tagsWrap}>
                      {review.tags.map((tag) => (
                        <View key={tag} style={styles.tagChip}>
                          <Text style={styles.tagChipText}>{tag}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {review.comment ? (
                    <Text style={styles.reviewComment}>{review.comment}</Text>
                  ) : null}
                </View>
              ))
            )}
          </View>
        ) : null}

        {/* Visual Seating Chart (shows exactly where every passenger sits) */}
        <CabinSeatingMap
          ride={ride}
          bookings={bookings}
          hostUid={user?.uid}
          hostName={profile?.fullName || user?.displayName || 'You'}
          hostPhotoURL={profile?.photoURL}
          onSelectPassenger={(passengerId) =>
            router.push({ pathname: '/pooler-profile', params: { uid: passengerId } })
          }
        />

        {/* Passenger Roster */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {isClosedRide ? `Passengers (${bookings.length})` : 'Passenger Roster'}
          </Text>
          {bookings.length === 0 ? (
            <View style={[styles.card, Shadow.card, { alignItems: 'center' }]}>
              <Text style={styles.subText}>
                {isClosedRide
                  ? 'No passengers travelled on this ride.'
                  : 'No passengers have booked seats yet.'}
              </Text>
            </View>
          ) : (
            bookings.map((booking) => {
              const passengerReview = receivedReviews.find(
                (r) => r.bookingId === booking.id && r.reviewerId === booking.passengerId
              );

              return (
                <View key={booking.id} style={[styles.card, Shadow.card]}>
                  <View style={styles.rowBetween}>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: '/pooler-profile',
                          params: { uid: booking.passengerId },
                        })
                      }
                      style={styles.reviewAuthor}>
                      <Avatar
                        uid={booking.passengerId}
                        uri={booking.passengerSnapshot.photoURL}
                        name={booking.passengerSnapshot.fullName}
                        size={40}
                      />
                      <View style={styles.flex}>
                        <Text style={styles.passengerName}>
                          {booking.passengerSnapshot.fullName}
                        </Text>
                        <Text style={styles.subText}>
                          {booking.seatsBooked} {booking.seatsBooked === 1 ? 'seat' : 'seats'} • ₹
                          {booking.totalPrice.toLocaleString('en-IN')} cash
                          {booking.seatLabels?.length ? ` • ${booking.seatLabels.join(', ')}` : ''}
                        </Text>
                      </View>
                    </Pressable>
                    <View
                      style={[
                        styles.statusPill,
                        (Boolean(booking.boardingVerifiedAt) || booking.status === 'completed') && {
                          backgroundColor: Palette.successContainer,
                        },
                        booking.status === 'cancelled' && {
                          backgroundColor: Palette.errorContainer,
                        },
                      ]}>
                      <Text
                        style={[
                          styles.statusText,
                          (Boolean(booking.boardingVerifiedAt) ||
                            booking.status === 'completed') && {
                            color: Palette.onSuccessContainer,
                          },
                          booking.status === 'cancelled' && { color: Palette.error },
                        ]}>
                        {booking.status === 'completed'
                          ? 'COMPLETED'
                          : booking.boardingVerifiedAt
                            ? 'ONBOARD'
                            : booking.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  {passengerReview ? (
                    <View style={styles.givenBadge}>
                      <MaterialIcons name="star" size={14} color={Palette.onAmberContainer} />
                      <Text style={styles.givenBadgeText}>
                        Rated you {passengerReview.rating}.0 ★
                        {passengerReview.comment ? ` — "${passengerReview.comment}"` : ''}
                      </Text>
                    </View>
                  ) : null}

                  {booking.status === 'confirmed' || booking.status === 'completed' ? (
                    <Pressable
                      disabled={busy || isCancelled}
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

                  {isCompleted && booking.status === 'completed' ? (
                    booking.reviewedByDriver ? (
                      <View style={styles.reviewedRow}>
                        <MaterialIcons
                          name="check-circle"
                          size={14}
                          color={Palette.onSuccessContainer}
                        />
                        <Text style={styles.reviewedText}>You rated this passenger</Text>
                      </View>
                    ) : (
                      <Pressable
                        onPress={() => openPassengerReview(booking)}
                        style={styles.ratePassengerBtn}>
                        <MaterialIcons name="star" size={16} color={Palette.onAmberContainer} />
                        <Text style={styles.ratePassengerText}>Rate Passenger</Text>
                      </Pressable>
                    )
                  ) : null}

                  {!isClosedRide &&
                    (booking.status === 'pending' ? (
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
                    ) : booking.status === 'confirmed' ? (
                      <View style={styles.actionRow}>
                        <Pressable
                          onPress={async () => {
                            if (!user) return;
                            try {
                              const conv = await getOrCreateConversation({
                                currentUser: {
                                  uid: user.uid,
                                  fullName:
                                    profile?.fullName || user.displayName || 'GoTogether Member',
                                  photoURL: profile?.photoURL,
                                  isVerified: Boolean(profile?.isVerified),
                                },
                                currentUserPhone: profile?.phoneNumber,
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
                          <MaterialIcons
                            name="chat-bubble-outline"
                            size={16}
                            color={Palette.onSurfaceMuted}
                          />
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
                    ) : null)}
                </View>
              );
            })
          )}
        </View>

        {!isClosedRide ? (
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

      {/* Rate Passenger Modal */}
      <Modal
        visible={Boolean(reviewBooking)}
        animationType="slide"
        transparent
        onRequestClose={() => setReviewBooking(null)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Rate Passenger</Text>
              <Pressable
                onPress={() => setReviewBooking(null)}
                accessibilityLabel="Close review modal">
                <MaterialIcons name="close" size={22} color={Palette.onSurfaceVariant} />
              </Pressable>
            </View>
            <Text style={styles.subText}>
              {reviewBooking?.passengerSnapshot.fullName} • {ride.origin.city} →{' '}
              {ride.destination.city}
            </Text>

            <View style={styles.starsRow}>
              {([1, 2, 3, 4, 5] as const).map((star) => (
                <Pressable key={star} onPress={() => setRating(star)}>
                  <MaterialIcons
                    name={star <= rating ? 'star' : 'star-border'}
                    size={36}
                    color={star <= rating ? Palette.amberBike : Palette.outline}
                  />
                </Pressable>
              ))}
            </View>

            <View style={styles.tagsWrap}>
              {REVIEW_TAG_OPTIONS.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <Pressable
                    key={tag}
                    onPress={() => toggleTag(tag)}
                    style={[styles.modalTag, active && styles.modalTagActive]}>
                    <Text style={[styles.modalTagText, active && styles.modalTagTextActive]}>
                      {tag}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              value={comment}
              onChangeText={setComment}
              placeholder="Write a short review (optional)"
              placeholderTextColor={Palette.onSurfaceVariant}
              multiline
              style={styles.commentInput}
            />

            <PrimaryButton
              label={submittingReview ? 'Submitting...' : 'Submit Review'}
              disabled={submittingReview}
              onPress={handleSubmitPassengerReview}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1, minWidth: 0 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.md, gap: Spacing.lg },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.sm,
    overflow: 'hidden',
  },
  coverWrap: {
    width: '100%',
    height: 150,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    backgroundColor: Palette.surfaceMuted,
  },
  coverImg: { width: '100%', height: '100%' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  routeTitle: {
    flex: 1,
    minWidth: 0,
    fontFamily: FontFamily.bold,
    fontSize: 18,
    color: Palette.onSurface,
  },
  subText: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  vehicleLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  vehicleText: { flex: 1, fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurface },
  cancelNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.md,
    backgroundColor: Palette.errorContainer,
  },
  cancelNoteText: { flex: 1, fontFamily: FontFamily.regular, fontSize: 12, color: Palette.error },
  statusPill: {
    flexShrink: 0,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  statusText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, paddingTop: Spacing.sm },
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
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xs,
    alignItems: 'center',
    gap: 2,
  },
  statVal: { fontFamily: FontFamily.bold, fontSize: 16, color: Palette.primary },
  section: { gap: Spacing.sm },
  sectionTitle: { flex: 1, minWidth: 0, fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  passengerName: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  ratingAvgPill: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.amberContainer,
  },
  ratingAvgText: {
    fontFamily: FontFamily.bold,
    fontSize: 12,
    color: Palette.onAmberContainer,
  },
  reviewAuthor: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minWidth: 0 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tagChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  tagChipText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onPrimaryContainer },
  reviewComment: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 19,
    color: Palette.onSurface,
  },
  givenBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.md,
    backgroundColor: Palette.amberContainer,
  },
  givenBadgeText: { flex: 1, fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onAmberContainer },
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
  cashToggleDone: { backgroundColor: Palette.successContainer },
  cashToggleText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceMuted },
  ratePassengerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: Radius.full,
    backgroundColor: Palette.amberContainer,
  },
  ratePassengerText: { fontFamily: FontFamily.bold, fontSize: 13, color: Palette.onAmberContainer },
  reviewedRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  reviewedText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSuccessContainer },
  bottomActions: { gap: Spacing.sm },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Palette.surfaceCard,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  modalTitle: { fontFamily: FontFamily.bold, fontSize: 19, color: Palette.onSurface },
  starsRow: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.sm, paddingVertical: 4 },
  modalTag: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  modalTagActive: { backgroundColor: Palette.primary, borderColor: Palette.primary },
  modalTagText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurface },
  modalTagTextActive: { color: Palette.onPrimary },
  commentInput: {
    minHeight: 76,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    backgroundColor: Palette.surface,
    padding: Spacing.md,
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
    textAlignVertical: 'top',
  },
});
