import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  where,
} from 'firebase/firestore';

import { db, requireDb } from '@/config/firebase';
import { createNotification } from '@/services/notifications';
import type { Review, UserProfile } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';
import { formatZodError, reviewSchema } from '@/utils/validators';

const REVIEWS_COLLECTION = 'reviews';
const USERS_COLLECTION = 'users';
const BOOKINGS_COLLECTION = 'bookings';

export const REVIEW_TAG_OPTIONS = [
  'On-Time',
  'Safe Ride',
  'Clean Helmet',
  'Exact Cash',
  'Smooth Driving',
  'Friendly',
];

export function buildReviewId(bookingId: string, reviewerId: string): string {
  return `${bookingId}_${reviewerId}`;
}

/**
 * Submits a rating & review inside a Firestore transaction:
 *  - Deterministic ID `${bookingId}_${reviewerId}` guarantees 1 review per user per booking
 *  - Reads all docs before writes (strict Firestore transaction ordering)
 *  - Atomically updates reviewee's `ratingSum`, `ratingCount`, and `rating`
 *  - Marks `reviewedByPassenger` / `reviewedByDriver` on the booking
 */
export async function submitReview(params: {
  bookingId: string;
  rideId: string;
  reviewerId: string;
  reviewerSnapshot: Review['reviewerSnapshot'];
  revieweeId: string;
  reviewerRole: 'passenger' | 'driver';
  rating: 1 | 2 | 3 | 4 | 5;
  tags?: string[];
  comment?: string;
  routeLabel: string;
}): Promise<Review> {
  if (params.reviewerId === params.revieweeId) {
    throw new Error('You cannot review yourself.');
  }

  const parsed = reviewSchema.safeParse({
    bookingId: params.bookingId,
    rideId: params.rideId,
    revieweeId: params.revieweeId,
    reviewerRole: params.reviewerRole,
    rating: params.rating,
    tags: params.tags ?? [],
    comment: params.comment?.trim() || undefined,
  });
  if (!parsed.success) {
    throw new Error(formatZodError(parsed.error));
  }

  const firestore = requireDb();
  const reviewId = buildReviewId(parsed.data.bookingId, params.reviewerId);
  const reviewRef = doc(firestore, REVIEWS_COLLECTION, reviewId);
  const revieweeRef = doc(firestore, USERS_COLLECTION, parsed.data.revieweeId);
  const bookingRef = doc(firestore, BOOKINGS_COLLECTION, parsed.data.bookingId);
  const now = Date.now();

  const review: Review = {
    id: reviewId,
    bookingId: parsed.data.bookingId,
    rideId: parsed.data.rideId,
    reviewerId: params.reviewerId,
    revieweeId: parsed.data.revieweeId,
    reviewerRole: parsed.data.reviewerRole,
    reviewerSnapshot: params.reviewerSnapshot,
    rating: parsed.data.rating as 1 | 2 | 3 | 4 | 5,
    tags: parsed.data.tags,
    comment: parsed.data.comment,
    routeLabel: params.routeLabel,
    createdAt: now,
  };

  await runTransaction(firestore, async (tx) => {
    // Firestore requires ALL reads before ANY writes
    const [existingReviewSnap, revieweeSnap, bookingSnap] = await Promise.all([
      tx.get(reviewRef),
      tx.get(revieweeRef),
      tx.get(bookingRef),
    ]);

    if (existingReviewSnap.exists()) {
      throw new Error('You have already submitted a review for this trip.');
    }

    tx.set(reviewRef, stripUndefined(review));

    if (revieweeSnap.exists()) {
      const data = revieweeSnap.data() as Partial<UserProfile>;
      const prevSum =
        typeof data.ratingSum === 'number'
          ? data.ratingSum
          : typeof data.rating === 'number' && typeof data.ratingCount === 'number'
            ? data.rating * data.ratingCount
            : 0;
      const prevCount = typeof data.ratingCount === 'number' ? data.ratingCount : 0;
      const nextSum = prevSum + parsed.data.rating;
      const nextCount = prevCount + 1;
      const nextAvg = Number((nextSum / nextCount).toFixed(2));

      tx.update(revieweeRef, {
        ratingSum: nextSum,
        ratingCount: nextCount,
        rating: nextAvg,
        updatedAt: now,
      });
    }

    if (bookingSnap.exists()) {
      tx.update(bookingRef, {
        [parsed.data.reviewerRole === 'passenger' ? 'reviewedByPassenger' : 'reviewedByDriver']:
          true,
        updatedAt: now,
      });
    }
  });

  // Notify reviewee (best-effort)
  createNotification({
    userId: parsed.data.revieweeId,
    category: 'reviews',
    type: 'review_received',
    title: `New ${parsed.data.rating}-Star Review`,
    body: `${params.reviewerSnapshot.fullName} rated your ${params.routeLabel} trip.`,
    targetRoute: '/(tabs)/profile',
  }).catch(() => {});

  return review;
}

/**
 * Loads reviews received by a member sorted newest first.
 */
export async function getUserReviews(revieweeId: string, maxCount = 30): Promise<Review[]> {
  if (!db) return [];
  const snapshot = await getDocs(
    query(collection(db, REVIEWS_COLLECTION), where('revieweeId', '==', revieweeId))
  );
  return snapshot.docs
    .map((d) => d.data() as Review)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, maxCount);
}

/**
 * Loads all reviews submitted for a specific ride (driver & passenger reviews) sorted newest first.
 */
export async function getRideReviews(rideId: string): Promise<Review[]> {
  if (!db || !rideId) return [];
  const snapshot = await getDocs(
    query(collection(db, REVIEWS_COLLECTION), where('rideId', '==', rideId))
  );
  return snapshot.docs
    .map((d) => d.data() as Review)
    .sort((a, b) => b.createdAt - a.createdAt);
}
