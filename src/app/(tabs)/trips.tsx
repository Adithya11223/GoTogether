import { MaterialIcons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/ui/PrimaryButton';
import { FontFamily, Palette, Radius, Shadow, Spacing } from '@/constants/theme';
import { useAuth } from '@/providers/AuthProvider';
import { getOrCreateConversation } from '@/services/chat';
import { REVIEW_TAG_OPTIONS, submitReview } from '@/services/reviews';
import { getDriverRides, getRideById, getUserBookings } from '@/services/rides';
import { Booking, Ride } from '@/types/models';

type TripTab = 'upcoming' | 'published' | 'past';

interface EnrichedBooking {
  booking: Booking;
  ride: Ride | null;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'GT';
  if (parts.length === 1) return parts[0][0].toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function TripsTabScreen() {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<TripTab>('upcoming');
  const [bookings, setBookings] = useState<EnrichedBooking[]>([]);
  const [publishedRides, setPublishedRides] = useState<Ride[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<EnrichedBooking | null>(null);
  const [reviewRating, setReviewRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [reviewTags, setReviewTags] = useState<string[]>(['On-Time']);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const toggleReviewTag = (tag: string) => {
    setReviewTags((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const openReviewModal = (entry: EnrichedBooking) => {
    setReviewTarget(entry);
    setReviewRating(5);
    setReviewTags(['On-Time']);
    setReviewComment('');
  };

  const handleSubmitReview = async () => {
    if (!user || !reviewTarget) return;
    const { booking, ride } = reviewTarget;
    const routeLabel = booking.rideSnapshot
      ? `${booking.rideSnapshot.originCity} → ${booking.rideSnapshot.destinationCity}`
      : ride
        ? `${ride.origin.city} → ${ride.destination.city}`
        : 'GoTogether Trip';

    setSubmittingReview(true);
    try {
      await submitReview({
        bookingId: booking.id,
        rideId: booking.rideId,
        reviewerId: user.uid,
        reviewerSnapshot: {
          fullName: profile?.fullName || user.displayName || 'GoTogether Member',
          photoURL: profile?.photoURL,
          isVerified: Boolean(profile?.isVerified),
        },
        revieweeId: booking.driverId,
        reviewerRole: 'passenger',
        rating: reviewRating,
        tags: reviewTags,
        comment: reviewComment.trim() || undefined,
        routeLabel,
      });
      setReviewTarget(null);
      Alert.alert('Thanks for rating!', 'Your review is now live on the pooler profile.');
      loadTrips();
    } catch (err) {
      Alert.alert(
        'Could not submit review',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const loadTrips = useCallback(async () => {
    if (!user) {
      setBookings([]);
      setPublishedRides([]);
      setIsLoading(false);
      return;
    }

    try {
      const [userBookings, driverRides] = await Promise.all([
        getUserBookings(user.uid),
        getDriverRides(user.uid),
      ]);

      // Eliminate N+1 reads: use denormalized booking.rideSnapshot whenever available;
      // only fetch full ride doc for legacy bookings created before Phase 4.
      const enriched = await Promise.all(
        userBookings.map(async (b) => ({
          booking: b,
          ride: b.rideSnapshot ? null : await getRideById(b.rideId).catch(() => null),
        }))
      );

      setBookings(enriched);
      setPublishedRides(driverRides);
    } catch (err) {
      console.warn('Failed to load trips:', err);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [user]);

  useFocusEffect(
    useCallback(() => {
      loadTrips();
    }, [loadTrips])
  );

  const handleRefresh = () => {
    setIsRefreshing(true);
    loadTrips();
  };

  const upcomingBookings = bookings.filter(
    (entry) => entry.booking.status === 'confirmed' || entry.booking.status === 'pending'
  );
  const activePublished = publishedRides.filter(
    (r) => r.status === 'active' || r.status === 'full' || r.status === 'in_progress'
  );
  const pastBookings = bookings.filter(
    (entry) =>
      entry.booking.status === 'completed' ||
      entry.booking.status === 'cancelled' ||
      entry.booking.status === 'rejected'
  );
  const pastPublished = publishedRides.filter(
    (r) => r.status === 'completed' || r.status === 'cancelled'
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>My Trips</Text>
        <View style={styles.countPill}>
          <Text style={styles.countText}>
            {upcomingBookings.length} Upcoming
          </Text>
        </View>
      </View>

      {!user ? (
        <View style={styles.body}>
          <View style={[styles.emptyCard, Shadow.card]}>
            <View style={styles.emptyIcon}>
              <MaterialIcons name="route" size={28} color={Palette.primary} />
            </View>
            <Text style={styles.emptyTitle}>Sign in to view your trips</Text>
            <Text style={styles.emptyDesc}>
              Track your booked car &amp; bike rides, boarding OTPs, and published trips.
            </Text>
            <PrimaryButton
              label="Sign In"
              onPress={() => router.push('/login')}
              style={styles.fullWidth}
            />
          </View>
        </View>
      ) : (
        <>
          {/* Segmented Tabs */}
          <View style={styles.tabsWrap}>
            <View style={styles.tabsBar}>
              {(['upcoming', 'published', 'past'] as TripTab[]).map((tab) => {
                const active = activeTab === tab;
                const label =
                  tab === 'upcoming' ? 'Upcoming' : tab === 'published' ? 'Published' : 'Past';
                return (
                  <Pressable
                    key={tab}
                    onPress={() => setActiveTab(tab)}
                    style={[styles.tabBtn, active && styles.tabBtnActive]}>
                    <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <ScrollView
            contentContainerStyle={styles.scrollContent}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={handleRefresh}
                tintColor={Palette.primary}
              />
            }
            showsVerticalScrollIndicator={false}>
            {isLoading ? (
              <View style={[styles.emptyCard, Shadow.card]}>
                <ActivityIndicator size="large" color={Palette.primary} />
                <Text style={styles.emptyDesc}>Loading your trips...</Text>
              </View>
            ) : activeTab === 'upcoming' ? (
              upcomingBookings.length === 0 ? (
                <View style={[styles.emptyCard, Shadow.card]}>
                  <View style={styles.emptyIcon}>
                    <MaterialIcons name="directions-car" size={26} color={Palette.primary} />
                  </View>
                  <Text style={styles.emptyTitle}>No upcoming bookings</Text>
                  <Text style={styles.emptyDesc}>
                    Search car or bike pools and reserve your next trip.
                  </Text>
                  <PrimaryButton
                    label="Explore Rides"
                    onPress={() => router.push('/search-results')}
                    style={styles.fullWidth}
                  />
                </View>
              ) : (
                upcomingBookings.map(({ booking, ride }) => {
                  const isBike = (booking.rideSnapshot?.vehicleType ?? ride?.vehicleType) === 'bike';
                  return (
                    <View key={booking.id} style={[styles.card, Shadow.card]}>
                      <View style={styles.rowBetween}>
                        <View style={[styles.modeBadge, isBike ? styles.bikeBadge : styles.carBadge]}>
                          <MaterialIcons
                            name={isBike ? 'two-wheeler' : 'directions-car'}
                            size={14}
                            color={isBike ? Palette.onAmberBike : Palette.onPrimaryContainer}
                          />
                          <Text style={[styles.modeText, isBike ? styles.bikeText : styles.carText]}>
                            {isBike ? 'Bike Pool' : 'Car Pool'}
                          </Text>
                        </View>
                        {booking.boardingOtp ? (
                          <View style={styles.otpBadge}>
                            <Text style={styles.otpBadgeText}>OTP {booking.boardingOtp}</Text>
                          </View>
                        ) : null}
                      </View>

                      <View>
                        <Text style={styles.routeTitle}>
                          {booking.rideSnapshot
                            ? `${booking.rideSnapshot.originCity} → ${booking.rideSnapshot.destinationCity}`
                            : ride
                              ? `${ride.origin.city} → ${ride.destination.city}`
                              : 'Booked Ride'}
                        </Text>
                        {booking.rideSnapshot || ride ? (
                          <Text style={styles.subText}>
                            {format(
                              new Date(booking.rideSnapshot?.departureTime ?? ride!.departureTime),
                              'EEE, dd MMM • hh:mm a'
                            )}
                            {(booking.rideSnapshot?.estimatedDistanceKm ?? ride?.estimatedDistanceKm)
                              ? ` • ${Math.round(booking.rideSnapshot?.estimatedDistanceKm ?? ride!.estimatedDistanceKm!)} km`
                              : ''}
                          </Text>
                        ) : null}
                      </View>

                      {booking.rideSnapshot || ride ? (
                        <View style={styles.personRow}>
                          {(booking.rideSnapshot?.driverPhotoURL ?? ride?.driverSnapshot.photoURL) ? (
                            <Image
                              source={{
                                uri:
                                  booking.rideSnapshot?.driverPhotoURL ??
                                  ride?.driverSnapshot.photoURL,
                              }}
                              style={styles.avatar}
                            />
                          ) : (
                            <View style={[styles.avatar, styles.avatarFallback]}>
                              <Text style={styles.avatarText}>
                                {getInitials(
                                  booking.rideSnapshot?.driverName ??
                                    ride?.driverSnapshot.fullName ??
                                    'GT'
                                )}
                              </Text>
                            </View>
                          )}
                          <View style={styles.flex}>
                            <Text style={styles.personName} numberOfLines={1}>
                              {booking.rideSnapshot?.driverName ?? ride?.driverSnapshot.fullName}
                            </Text>
                            <Text style={styles.subText} numberOfLines={1}>
                              {booking.pickupNote ||
                                booking.rideSnapshot?.originName ||
                                ride?.origin.name}
                            </Text>
                          </View>
                        </View>
                      ) : null}

                      <View style={styles.cashRow}>
                        <View style={styles.cashLeft}>
                          <MaterialIcons name="payments" size={16} color={Palette.primary} />
                          <Text style={styles.cashLabel}>Cash on Completion</Text>
                        </View>
                        <Text style={styles.cashValue}>
                          ₹{booking.totalPrice.toLocaleString('en-IN')} due
                        </Text>
                      </View>

                      <View style={styles.cardActions}>
                        <Pressable
                          onPress={async () => {
                            if (!user) {
                              router.push('/(tabs)/chat');
                              return;
                            }
                            const otherName =
                              booking.rideSnapshot?.driverName ?? ride?.driverSnapshot.fullName;
                            if (!otherName) {
                              router.push('/(tabs)/chat');
                              return;
                            }
                            try {
                              const conv = await getOrCreateConversation({
                                currentUser: {
                                  uid: user.uid,
                                  fullName:
                                    profile?.fullName || user.displayName || 'GoTogether Member',
                                  photoURL: profile?.photoURL,
                                  isVerified: Boolean(profile?.isVerified),
                                },
                                otherUser: {
                                  uid: booking.driverId,
                                  fullName: otherName,
                                  photoURL:
                                    booking.rideSnapshot?.driverPhotoURL ??
                                    ride?.driverSnapshot.photoURL,
                                  isVerified:
                                    booking.rideSnapshot?.driverVerified ??
                                    Boolean(ride?.driverSnapshot.isVerified),
                                },
                                rideId: booking.rideId,
                                rideSummary: {
                                  originCity:
                                    booking.rideSnapshot?.originCity ?? ride?.origin.city ?? '',
                                  destinationCity:
                                    booking.rideSnapshot?.destinationCity ??
                                    ride?.destination.city ??
                                    '',
                                  vehicleType:
                                    booking.rideSnapshot?.vehicleType ?? ride?.vehicleType ?? 'car',
                                  departureTime:
                                    booking.rideSnapshot?.departureTime ??
                                    ride?.departureTime ??
                                    booking.createdAt,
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
                          style={styles.secondaryAction}>
                          <MaterialIcons
                            name="chat-bubble-outline"
                            size={16}
                            color={Palette.onSurfaceMuted}
                          />
                          <Text style={styles.secondaryActionText}>Message</Text>
                        </Pressable>
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: '/booked-ride-details',
                              params: { bookingId: booking.id },
                            })
                          }
                          style={styles.primaryAction}>
                          <MaterialIcons name="info-outline" size={16} color={Palette.onPrimary} />
                          <Text style={styles.primaryActionText}>Ride Details</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )
            ) : activeTab === 'published' ? (
              activePublished.length === 0 ? (
                <View style={[styles.emptyCard, Shadow.card]}>
                  <View style={styles.emptyIcon}>
                    <MaterialIcons name="add-road" size={26} color={Palette.primary} />
                  </View>
                  <Text style={styles.emptyTitle}>No active published rides</Text>
                  <Text style={styles.emptyDesc}>
                    Share empty seats in your car or offer a bike pillion ride to start earning.
                  </Text>
                  <PrimaryButton
                    label="Publish a Ride"
                    onPress={() => router.push('/publish-select-vehicle')}
                    style={styles.fullWidth}
                  />
                </View>
              ) : (
                activePublished.map((ride) => {
                  const isBike = ride.vehicleType === 'bike';
                  const bookedCount = ride.totalSeats - ride.availableSeats;
                  return (
                    <View key={ride.id} style={[styles.card, Shadow.card]}>
                      <View style={styles.rowBetween}>
                        <View style={[styles.modeBadge, isBike ? styles.bikeBadge : styles.carBadge]}>
                          <MaterialIcons
                            name={isBike ? 'two-wheeler' : 'directions-car'}
                            size={14}
                            color={isBike ? Palette.onAmberBike : Palette.onPrimaryContainer}
                          />
                          <Text style={[styles.modeText, isBike ? styles.bikeText : styles.carText]}>
                            {isBike ? 'Bike Pool' : 'Car Pool'}
                          </Text>
                        </View>
                        <View style={styles.statusPill}>
                          <Text style={styles.statusPillText}>
                            {ride.status === 'in_progress'
                              ? 'In Progress'
                              : ride.status === 'full'
                                ? 'Full'
                                : 'Active'}
                          </Text>
                        </View>
                      </View>

                      <View>
                        <Text style={styles.routeTitle}>
                          {ride.origin.city} → {ride.destination.city}
                        </Text>
                        <Text style={styles.subText}>
                          {format(new Date(ride.departureTime), 'EEE, dd MMM • hh:mm a')} •{' '}
                          {bookedCount}/{ride.totalSeats} seats booked
                        </Text>
                      </View>

                      <View style={styles.cashRow}>
                        <Text style={styles.cashLabel}>
                          {ride.vehicleSnapshot.make} {ride.vehicleSnapshot.model}
                        </Text>
                        <Text style={styles.cashValue}>
                          ₹{ride.pricePerSeat.toLocaleString('en-IN')}/seat
                        </Text>
                      </View>

                      <PrimaryButton
                        label="Manage Ride & Verify OTP"
                        onPress={() =>
                          router.push({
                            pathname: '/manage-published-ride',
                            params: { rideId: ride.id },
                          })
                        }
                        leftIcon={
                          <MaterialIcons name="manage-accounts" size={18} color={Palette.onPrimary} />
                        }
                      />
                    </View>
                  );
                })
              )
            ) : pastBookings.length === 0 && pastPublished.length === 0 ? (
              <View style={[styles.emptyCard, Shadow.card]}>
                <View style={styles.emptyIcon}>
                  <MaterialIcons name="history" size={26} color={Palette.primary} />
                </View>
                <Text style={styles.emptyTitle}>No past trips yet</Text>
                <Text style={styles.emptyDesc}>
                  Completed and cancelled trips will appear here.
                </Text>
              </View>
            ) : (
              <>
                {pastBookings.map(({ booking, ride }) => (
                  <View key={`b-${booking.id}`} style={[styles.card, Shadow.card]}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.routeTitle}>
                        {booking.rideSnapshot
                          ? `${booking.rideSnapshot.originCity} → ${booking.rideSnapshot.destinationCity}`
                          : ride
                            ? `${ride.origin.city} → ${ride.destination.city}`
                            : 'Past Booking'}
                      </Text>
                      <View
                        style={[
                          styles.statusPill,
                          booking.status === 'cancelled' && {
                            backgroundColor: Palette.errorContainer,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.statusPillText,
                            booking.status === 'cancelled' && { color: Palette.error },
                          ]}>
                          {booking.status.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.subText}>
                      Booked • ₹{booking.totalPrice.toLocaleString('en-IN')} cash
                      {booking.cancellationReason ? ` • ${booking.cancellationReason}` : ''}
                    </Text>

                    {booking.status === 'completed' ? (
                      booking.reviewedByPassenger ? (
                        <View style={styles.reviewedBadge}>
                          <MaterialIcons
                            name="check-circle"
                            size={14}
                            color={Palette.onSuccessContainer}
                          />
                          <Text style={styles.reviewedText}>Reviewed</Text>
                        </View>
                      ) : (
                        <Pressable
                          onPress={() => openReviewModal({ booking, ride })}
                          style={styles.rateBtn}>
                          <MaterialIcons name="star" size={16} color={Palette.onAmberContainer} />
                          <Text style={styles.rateBtnText}>Rate Host</Text>
                        </Pressable>
                      )
                    ) : null}
                  </View>
                ))}
                {pastPublished.map((ride) => (
                  <View key={`r-${ride.id}`} style={[styles.card, Shadow.card]}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.routeTitle}>
                        {ride.origin.city} → {ride.destination.city}
                      </Text>
                      <View
                        style={[
                          styles.statusPill,
                          ride.status === 'cancelled' && {
                            backgroundColor: Palette.errorContainer,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.statusPillText,
                            ride.status === 'cancelled' && { color: Palette.error },
                          ]}>
                          {ride.status.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.subText}>
                      Published • {format(new Date(ride.departureTime), 'dd MMM yyyy')}
                    </Text>
                  </View>
                ))}
              </>
            )}
          </ScrollView>
        </>
      )}

      {/* Leave a Review Modal */}
      <Modal
        visible={Boolean(reviewTarget)}
        animationType="slide"
        transparent
        onRequestClose={() => setReviewTarget(null)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Rate Your Trip</Text>
              <Pressable onPress={() => setReviewTarget(null)} accessibilityLabel="Close review modal">
                <MaterialIcons name="close" size={22} color={Palette.onSurfaceVariant} />
              </Pressable>
            </View>
            <Text style={styles.subText}>
              {reviewTarget?.booking.rideSnapshot
                ? `${reviewTarget.booking.rideSnapshot.originCity} → ${reviewTarget.booking.rideSnapshot.destinationCity} • ${reviewTarget.booking.rideSnapshot.driverName}`
                : reviewTarget?.ride
                  ? `${reviewTarget.ride.origin.city} → ${reviewTarget.ride.destination.city}`
                  : 'Completed Trip'}
            </Text>

            <View style={styles.starsRow}>
              {([1, 2, 3, 4, 5] as const).map((star) => (
                <Pressable
                  key={star}
                  onPress={() => setReviewRating(star)}
                  accessibilityLabel={`Rate ${star} stars`}>
                  <MaterialIcons
                    name={star <= reviewRating ? 'star' : 'star-border'}
                    size={36}
                    color={star <= reviewRating ? Palette.amberBike : Palette.outline}
                  />
                </Pressable>
              ))}
            </View>

            <View style={styles.tagsWrap}>
              {REVIEW_TAG_OPTIONS.map((tag) => {
                const active = reviewTags.includes(tag);
                return (
                  <Pressable
                    key={tag}
                    onPress={() => toggleReviewTag(tag)}
                    style={[styles.reviewTagChip, active && styles.reviewTagChipActive]}>
                    <Text style={[styles.reviewTagText, active && styles.reviewTagTextActive]}>
                      {tag}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              value={reviewComment}
              onChangeText={setReviewComment}
              placeholder="Optional comment about your experience"
              placeholderTextColor={Palette.onSurfaceVariant}
              multiline
              maxLength={400}
              style={styles.reviewInput}
            />

            <PrimaryButton
              label="Submit Review"
              onPress={handleSubmitReview}
              loading={submittingReview}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.pageX,
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  title: { fontFamily: FontFamily.bold, fontSize: 24, color: Palette.onSurface },
  countPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  countText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onPrimaryContainer },
  body: { flex: 1, paddingHorizontal: Spacing.pageX, paddingTop: Spacing.lg },
  tabsWrap: { paddingHorizontal: Spacing.pageX, paddingBottom: Spacing.md },
  tabsBar: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  tabBtnActive: {
    backgroundColor: Palette.surfaceCard,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 1,
  },
  tabText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceVariant },
  tabTextActive: { color: Palette.onSurface },
  rateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: Radius.full,
    backgroundColor: Palette.amberContainer,
    marginTop: Spacing.xs,
  },
  rateBtnText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onAmberContainer },
  reviewedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
    marginTop: Spacing.xs,
  },
  reviewedText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSuccessContainer },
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
  modalTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface },
  starsRow: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.sm, paddingVertical: 4 },
  tagsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  reviewTagChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
  },
  reviewTagChipActive: { backgroundColor: Palette.primaryContainer, borderColor: Palette.primary },
  reviewTagText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceMuted },
  reviewTagTextActive: { color: Palette.onPrimaryContainer },
  reviewInput: {
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontFamily: FontFamily.regular,
    fontSize: 14,
    color: Palette.onSurface,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  scrollContent: {
    paddingHorizontal: Spacing.pageX,
    paddingBottom: Spacing.navClearance,
    gap: Spacing.md,
  },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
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
  otpBadge: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.primaryContainer,
  },
  otpBadgeText: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onPrimaryContainer },
  statusPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radius.full,
    backgroundColor: Palette.successContainer,
  },
  statusPillText: { fontFamily: FontFamily.semiBold, fontSize: 11, color: Palette.onSuccessContainer },
  routeTitle: { fontFamily: FontFamily.semiBold, fontSize: 17, color: Palette.onSurface, flexShrink: 1 },
  subText: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  personRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  avatarFallback: { backgroundColor: Palette.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onPrimaryContainer },
  personName: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  cashRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radius.sm,
    backgroundColor: Palette.surfaceMuted,
  },
  cashLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cashLabel: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurfaceMuted },
  cashValue: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.onSurface },
  cardActions: { flexDirection: 'row', gap: Spacing.sm, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Palette.outlineVariant },
  secondaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
  },
  secondaryActionText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onSurfaceMuted },
  primaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: Radius.full,
    backgroundColor: Palette.primary,
  },
  primaryActionText: { fontFamily: FontFamily.semiBold, fontSize: 13, color: Palette.onPrimary },
  emptyCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Palette.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontFamily: FontFamily.bold, fontSize: 18, color: Palette.onSurface, textAlign: 'center' },
  emptyDesc: {
    fontFamily: FontFamily.regular,
    fontSize: 13,
    lineHeight: 19,
    color: Palette.onSurfaceVariant,
    textAlign: 'center',
  },
  fullWidth: { alignSelf: 'stretch' },
});
