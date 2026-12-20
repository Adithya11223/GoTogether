import { MaterialIcons } from '@expo/vector-icons';
import { formatDistanceToNow } from 'date-fns';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/Avatar';
import { ErrorStateCard } from '@/components/ui/ErrorStateCard';
import { GoTogetherLoader } from '@/components/ui/GoTogetherLoader';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { AppPalette, FontFamily, Radius, Shadow, Spacing } from '@/constants/theme';
import { useTheme } from '@/providers/ThemeProvider';
import { getUserReviews } from '@/services/reviews';
import { getUserProfile, getUserVehicles } from '@/services/users';
import { Review, UserProfile, Vehicle } from '@/types/models';
import { logError } from '@/utils/errors';

export default function PoolerProfileScreen() {
  const { colors: Palette } = useTheme();
  const styles = useMemo(() => makeStyles(Palette), [Palette]);
  const { uid } = useLocalSearchParams<{ uid?: string }>();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [isLoading, setIsLoading] = useState(Boolean(uid));
  const [loadError, setLoadError] = useState<unknown>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!uid) return;
    let mounted = true;
    (async () => {
      try {
        const [p, v, r] = await Promise.all([
          getUserProfile(uid),
          getUserVehicles(uid).catch(() => []),
          getUserReviews(uid, 20).catch(() => []),
        ]);
        if (mounted) {
          setProfile(p);
          setVehicles(v);
          setReviews(r);
          setLoadError(null);
        }
      } catch (err) {
        logError('PoolerProfile.load', err);
        if (mounted) setLoadError(err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [uid, retryTick]);

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Pooler Profile" />
        <GoTogetherLoader
          label="Loading pooler profile..."
          sublabel="Fetching rating, vehicles & reviews"
        />
      </SafeAreaView>
    );
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Pooler Profile" />
        <View style={{ padding: Spacing.pageX, flex: 1, justifyContent: 'center' }}>
          <ErrorStateCard
            error={loadError}
            onRetry={() => {
              setIsLoading(true);
              setLoadError(null);
              setRetryTick((t) => t + 1);
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <ScreenHeader title="Pooler Profile" />
        <View style={styles.center}>
          <Text style={styles.sub}>Profile not available.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader title="Pooler Profile" />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={[styles.heroCard, Shadow.card]}>
          <Avatar
            uid={profile.uid}
            uri={profile.photoURL}
            name={profile.fullName}
            size={84}
          />
          <View style={styles.nameRow}>
            <Text style={styles.name}>{profile.fullName}</Text>
            {profile.isVerified ? (
              <MaterialIcons name="verified-user" size={18} color={Palette.primary} />
            ) : null}
          </View>
          <Text style={styles.idTag}>
            ID: {profile.privateId || `GT-${profile.uid.slice(0, 6).toUpperCase()}`}
          </Text>
          {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

          <View style={styles.statsRow}>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>
                {profile.rating !== null ? `${profile.rating.toFixed(1)} ★` : 'New'}
              </Text>
              <Text style={styles.sub}>
                {(profile.ratingCount ?? reviews.length) > 0
                  ? `${profile.ratingCount ?? reviews.length} reviews`
                  : 'Rating'}
              </Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{profile.totalRidesCompleted}</Text>
              <Text style={styles.sub}>Completed</Text>
            </View>
            <View style={styles.statBox}>
              <Text style={styles.statVal}>{vehicles.length}</Text>
              <Text style={styles.sub}>Vehicles</Text>
            </View>
          </View>
        </View>

        <View style={[styles.card, Shadow.card]}>
          <Text style={styles.cardTitle}>Trust &amp; Verification</Text>
          <View style={styles.badgesRow}>
            <View style={[styles.trustPill, profile.isGovernmentIdVerified && styles.trustDone]}>
              <MaterialIcons
                name={profile.isGovernmentIdVerified ? 'verified-user' : 'schedule'}
                size={14}
                color={
                  profile.isGovernmentIdVerified
                    ? Palette.onSuccessContainer
                    : Palette.onSurfaceVariant
                }
              />
              <Text style={styles.trustText}>
                {profile.isGovernmentIdVerified ? 'ID Verified' : 'ID Pending'}
              </Text>
            </View>
            <View style={[styles.trustPill, profile.isDriverLicenseVerified && styles.trustDone]}>
              <MaterialIcons
                name={profile.isDriverLicenseVerified ? 'badge' : 'schedule'}
                size={14}
                color={
                  profile.isDriverLicenseVerified
                    ? Palette.onSuccessContainer
                    : Palette.onSurfaceVariant
                }
              />
              <Text style={styles.trustText}>
                {profile.isDriverLicenseVerified ? 'DL Verified' : 'DL Pending'}
              </Text>
            </View>
          </View>
        </View>

        {vehicles.length > 0 ? (
          <View style={[styles.card, Shadow.card]}>
            <Text style={styles.cardTitle}>Registered Vehicles</Text>
            {vehicles.map((v, idx) => (
              <View key={v.id} style={[styles.vRow, idx > 0 && styles.vBorder]}>
                <MaterialIcons
                  name={v.type === 'bike' ? 'two-wheeler' : 'directions-car'}
                  size={20}
                  color={v.type === 'bike' ? Palette.amberBike : Palette.primary}
                />
                <View style={styles.flex}>
                  <Text style={styles.vName}>
                    {v.make} {v.model}
                  </Text>
                  <Text style={styles.sub}>
                    {v.color} • {v.type === 'bike' ? 'Bike Pool' : `${v.maxSeats} passenger seats`}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}
        <View style={[styles.card, Shadow.card]}>
          <Text style={styles.cardTitle}>
            Reviews ({profile.ratingCount ?? reviews.length})
          </Text>
          {reviews.length === 0 ? (
            <Text style={styles.sub}>No reviews yet. Completed trips will display real feedback here.</Text>
          ) : (
            reviews.map((review, idx) => (
              <View key={review.id} style={[styles.reviewRow, idx > 0 && styles.vBorder]}>
                <View style={styles.reviewHeader}>
                  <View style={styles.reviewAuthorRow}>
                    <Text style={styles.vName}>{review.reviewerSnapshot.fullName}</Text>
                    {review.reviewerSnapshot.isVerified ? (
                      <MaterialIcons name="verified-user" size={14} color={Palette.primary} />
                    ) : null}
                  </View>
                  <Text style={styles.reviewStar}>{review.rating} ★</Text>
                </View>
                <Text style={styles.sub}>
                  {review.routeLabel} • {formatDistanceToNow(new Date(review.createdAt), { addSuffix: true })}
                </Text>
                {review.tags.length > 0 ? (
                  <View style={styles.tagsRow}>
                    {review.tags.map((tag) => (
                      <View key={tag} style={styles.tagPill}>
                        <Text style={styles.tagText}>{tag}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {review.comment ? <Text style={styles.reviewComment}>{review.comment}</Text> : null}
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = (Palette: AppPalette) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.surface },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingHorizontal: Spacing.pageX, paddingVertical: Spacing.lg, gap: Spacing.md },
  heroCard: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.xl,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  avatar: { width: 76, height: 76, borderRadius: 38, borderWidth: 2, borderColor: Palette.primaryContainer },
  avatarFallback: { backgroundColor: Palette.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: FontFamily.bold, fontSize: 26, color: Palette.onPrimaryContainer },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontFamily: FontFamily.bold, fontSize: 20, color: Palette.onSurface },
  idTag: { fontFamily: FontFamily.monoSemiBold, fontSize: 12, color: Palette.primary },
  bio: { fontFamily: FontFamily.regular, fontSize: 13, color: Palette.onSurfaceVariant, textAlign: 'center' },
  statsRow: { flexDirection: 'row', gap: Spacing.sm, width: '100%', paddingTop: Spacing.sm },
  statBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Palette.surfaceMuted,
  },
  statVal: { fontFamily: FontFamily.bold, fontSize: 16, color: Palette.onSurface },
  card: {
    backgroundColor: Palette.surfaceCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Palette.outlineVariant,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  cardTitle: { fontFamily: FontFamily.semiBold, fontSize: 15, color: Palette.onSurface },
  sub: { fontFamily: FontFamily.regular, fontSize: 12, color: Palette.onSurfaceVariant },
  badgesRow: { flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' },
  trustPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
  },
  trustDone: { backgroundColor: Palette.successContainer },
  trustText: { fontFamily: FontFamily.semiBold, fontSize: 12, color: Palette.onSurface },
  vRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 6 },
  vBorder: { borderTopWidth: 1, borderTopColor: Palette.outlineVariant },
  vName: { fontFamily: FontFamily.semiBold, fontSize: 14, color: Palette.onSurface },
  reviewRow: { gap: 4, paddingVertical: 8 },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reviewAuthorRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  reviewStar: { fontFamily: FontFamily.bold, fontSize: 13, color: Palette.onAmberContainer },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  tagPill: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.full,
    backgroundColor: Palette.surfaceMuted,
  },
  tagText: { fontFamily: FontFamily.semiBold, fontSize: 10, color: Palette.onSurfaceMuted },
  reviewComment: { fontFamily: FontFamily.regular, fontSize: 13, lineHeight: 18, color: Palette.onSurface },
});
