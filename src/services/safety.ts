import { collection, doc, setDoc } from 'firebase/firestore';

import { requireDb } from '@/config/firebase';
import type { SafetyReport, SosAlert } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';
import { formatZodError, reportSchema, sosAlertSchema } from '@/utils/validators';

const SOS_ALERTS_COLLECTION = 'sosAlerts';
const REPORTS_COLLECTION = 'reports';

/**
 * Persists an emergency SOS alert audit record in Firestore (`sosAlerts`).
 */
export async function logSosAlert(params: {
  userId: string;
  rideId?: string;
  bookingId?: string;
  latitude?: number;
  longitude?: number;
}): Promise<SosAlert> {
  const parsed = sosAlertSchema.safeParse({
    rideId: params.rideId,
    bookingId: params.bookingId,
    latitude: params.latitude,
    longitude: params.longitude,
  });
  if (!parsed.success) {
    throw new Error(formatZodError(parsed.error));
  }

  const firestore = requireDb();
  const ref = doc(collection(firestore, SOS_ALERTS_COLLECTION));
  const mapUrl =
    parsed.data.latitude !== undefined && parsed.data.longitude !== undefined
      ? `https://www.openstreetmap.org/?mlat=${parsed.data.latitude}&mlon=${parsed.data.longitude}#map=16/${parsed.data.latitude}/${parsed.data.longitude}`
      : undefined;

  const alert: SosAlert = {
    id: ref.id,
    userId: params.userId,
    rideId: parsed.data.rideId,
    bookingId: parsed.data.bookingId,
    latitude: parsed.data.latitude,
    longitude: parsed.data.longitude,
    mapUrl,
    status: 'open',
    createdAt: Date.now(),
  };

  await setDoc(ref, stripUndefined(alert));
  return alert;
}

/**
 * Files a trust & safety report into `reports` for moderation review.
 */
export async function submitSafetyReport(params: {
  reporterId: string;
  reportedUserId: string;
  rideId?: string;
  reason: string;
  details?: string;
}): Promise<SafetyReport> {
  const parsed = reportSchema.safeParse({
    reportedUserId: params.reportedUserId,
    rideId: params.rideId,
    reason: params.reason,
    details: params.details,
  });
  if (!parsed.success) {
    throw new Error(formatZodError(parsed.error));
  }

  const firestore = requireDb();
  const ref = doc(collection(firestore, REPORTS_COLLECTION));
  const report: SafetyReport = {
    id: ref.id,
    reporterId: params.reporterId,
    reportedUserId: parsed.data.reportedUserId,
    rideId: parsed.data.rideId,
    reason: parsed.data.reason,
    details: parsed.data.details,
    status: 'open',
    createdAt: Date.now(),
  };

  await setDoc(ref, stripUndefined(report));
  return report;
}
