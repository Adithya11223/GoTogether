import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { auth, requireStorage } from '@/config/firebase';

export type UploadPurpose =
  | 'avatar'
  | 'vehicle'
  | 'chat'
  | 'verification_id'
  | 'verification_dl';

const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || '').replace(/\/+$/, '');
const SUPABASE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || '';

export const isSupabaseStorageConfigured = Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY);

const SPARK_STORAGE_MESSAGE =
  'Cloud photo uploads require Supabase Storage setup or Firebase Blaze plan. Your profile details and rides still work normally on the free plan.';

function inferUploadPurpose(storagePath: string): UploadPurpose {
  const lower = storagePath.toLowerCase();
  if (lower.startsWith('avatars/')) return 'avatar';
  if (lower.startsWith('vehicles/')) return 'vehicle';
  if (lower.startsWith('chat/') || lower.startsWith('chats/')) return 'chat';
  if (lower.includes('driver_license') || lower.includes('/dl_')) return 'verification_dl';
  return 'verification_id';
}

function inferMimeType(uri: string, storagePath: string): string {
  const clean = `${uri} ${storagePath}`.toLowerCase();
  if (clean.includes('.png')) return 'image/png';
  if (clean.includes('.webp')) return 'image/webp';
  if (clean.includes('.pdf')) return 'application/pdf';
  return 'image/jpeg';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(blob);
  });
}

async function uploadToSupabaseEdge(params: {
  uri: string;
  storagePath: string;
  purpose?: UploadPurpose;
  base64?: string;
  mimeType?: string;
}): Promise<string> {
  const currentUser = auth?.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in before uploading files.');
  }

  const firebaseToken = await currentUser.getIdToken();
  const purpose = params.purpose ?? inferUploadPurpose(params.storagePath);
  const inferredMime = inferMimeType(params.uri, params.storagePath);

  // Use base64 JSON payload (100% immune to Expo SDK 58 / RN 0.88 FormDataPart issues across iOS, Android & Web)
  let base64Data = params.base64;
  let mimeType =
    params.mimeType && params.mimeType !== 'application/octet-stream'
      ? params.mimeType
      : inferredMime;

  if (!base64Data) {
    const localRes = await fetch(params.uri);
    if (!localRes.ok) {
      throw new Error('Could not read the selected image file. Please try picking it again.');
    }
    const blob = await localRes.blob();
    if (blob.size < 100) {
      throw new Error('Selected file appears empty or unreadable. Please choose another image.');
    }
    if (blob.type && blob.type !== 'application/octet-stream') {
      mimeType = blob.type;
    }
    base64Data = await blobToBase64(blob);
  }

  if (mimeType.toLowerCase() === 'image/jpg') {
    mimeType = 'image/jpeg';
  }
  const rawBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
  if (!rawBase64 || rawBase64.length < 120) {
    throw new Error('Selected image data was invalid. Please try picking another photo.');
  }

  const response = await fetch(`${SUPABASE_URL}/functions/v1/upload-file`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${firebaseToken}`,
      apikey: SUPABASE_PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
      'x-upload-purpose': purpose,
    },
    body: JSON.stringify({
      purpose,
      mimeType,
      base64: base64Data,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    url?: string;
    error?: string;
    message?: string;
  };

  if (!response.ok || !payload.url) {
    if (response.status === 404) {
      throw new Error(
        'Upload server is almost ready! Run the Supabase deploy command in Terminal once to enable photo & ID uploads.'
      );
    }
    throw new Error(payload.error || payload.message || `Upload failed (${response.status})`);
  }

  return payload.url;
}

/**
 * Uploads an image/document securely.
 * Uses Supabase Storage (via Firebase-JWT-verified Edge Function `upload-file`) when configured,
 * otherwise falls back to Firebase Storage (requires Blaze plan).
 */
export async function uploadImageAsync(params: {
  uri: string;
  storagePath: string;
  purpose?: UploadPurpose;
  base64?: string;
  mimeType?: string;
}): Promise<string> {
  if (isSupabaseStorageConfigured) {
    return uploadToSupabaseEdge(params);
  }

  try {
    const response = await fetch(params.uri);
    const blob = await response.blob();
    const fileRef = ref(requireStorage(), params.storagePath);
    await uploadBytes(fileRef, blob);
    return await getDownloadURL(fileRef);
  } catch (error) {
    const code = (error as { code?: string })?.code ?? '';
    const message = error instanceof Error ? error.message : '';
    if (
      code === 'storage/unauthorized' ||
      code === 'storage/unknown' ||
      code === 'storage/bucket-not-found' ||
      code === 'storage/quota-exceeded' ||
      /storage|billing|bucket/i.test(message)
    ) {
      throw new Error(SPARK_STORAGE_MESSAGE);
    }
    throw error;
  }
}
