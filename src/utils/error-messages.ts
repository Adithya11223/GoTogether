import { getFriendlyErrorMessage, logError } from '@/utils/errors';

/**
 * Converts any auth, database, or network error into a safe, plain-English
 * message without ever exposing internal service names, rules, or schemas.
 */
export function getFriendlyFirebaseError(error: unknown, fallback: string): string {
  logError('AppError', error);
  return getFriendlyErrorMessage(error, fallback);
}
