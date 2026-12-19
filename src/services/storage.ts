import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';

import { requireStorage } from '@/config/firebase';

const SPARK_STORAGE_MESSAGE =
  'Cloud photo uploads require Firebase Storage (Blaze plan). Your profile details and rides still work normally on the free plan.';

export async function uploadImageAsync(params: {
  uri: string;
  storagePath: string;
}): Promise<string> {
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
