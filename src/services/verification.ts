import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  where,
} from 'firebase/firestore';

import { db, requireDb } from '@/config/firebase';
import { updateUserProfile } from '@/services/users';
import type { VerificationDocType, VerificationRequest } from '@/types/models';
import { stripUndefined } from '@/utils/firestore';
import { formatZodError, verificationRequestSchema } from '@/utils/validators';

const VERIFICATION_REQUESTS_COLLECTION = 'verificationRequests';

/**
 * Submits a pending KYC verification request to `verificationRequests`.
 * Verification flags (`isVerified`, `isGovernmentIdVerified`, `isDriverLicenseVerified`)
 * remain strictly locked from client writes and are only updated by admin/backend review.
 */
export async function submitVerificationRequest(params: {
  userId: string;
  docType: VerificationDocType;
  documentURL: string;
}): Promise<VerificationRequest> {
  const parsed = verificationRequestSchema.safeParse({
    docType: params.docType,
    documentURL: params.documentURL,
  });
  if (!parsed.success) {
    throw new Error(formatZodError(parsed.error));
  }

  const firestore = requireDb();
  const ref = doc(collection(firestore, VERIFICATION_REQUESTS_COLLECTION));
  const request: VerificationRequest = {
    id: ref.id,
    userId: params.userId,
    docType: parsed.data.docType,
    documentURL: parsed.data.documentURL,
    status: 'pending',
    submittedAt: Date.now(),
  };

  await setDoc(ref, stripUndefined(request));

  // Mirror document URL in owner-only private account doc
  if (parsed.data.docType === 'government_id') {
    await updateUserProfile(params.userId, { governmentIdDocURL: parsed.data.documentURL });
  } else {
    await updateUserProfile(params.userId, { driverLicenseDocURL: parsed.data.documentURL });
  }

  return request;
}

/**
 * Loads the signed-in user's verification request history sorted newest first.
 */
export async function getUserVerificationRequests(
  userId: string
): Promise<VerificationRequest[]> {
  if (!db) return [];
  const snapshot = await getDocs(
    query(collection(db, VERIFICATION_REQUESTS_COLLECTION), where('userId', '==', userId))
  );
  return snapshot.docs
    .map((d) => d.data() as VerificationRequest)
    .sort((a, b) => b.submittedAt - a.submittedAt);
}
