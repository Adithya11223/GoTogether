import { Alert, Linking } from 'react-native';

/**
 * Keeps a leading `+` (if present) and digits only so Android/iOS phone dialers
 * accept the number cleanly.
 */
export function sanitizePhoneForDialer(raw?: string | null): string {
  if (!raw) return '';
  const hasPlus = /^[(\s]*\+/.test(raw);
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

/**
 * Opens the user's native mobile dialer (`tel:`) after showing the real mobile number.
 * Does NOT make in-app VoIP calls or expose phone numbers publicly — callers only
 * receive numbers stored on their private matched booking or conversation.
 */
export function openPhoneDialer(phoneNumber?: string | null, peerName?: string): void {
  const clean = sanitizePhoneForDialer(phoneNumber);
  const digitsOnly = clean.replace(/\D/g, '');
  const label = peerName?.trim() || 'this member';

  if (digitsOnly.length < 7) {
    Alert.alert(
      'Mobile number unavailable',
      `${label}'s mobile number hasn't synced yet. Ask them in chat or wait until they open the chat / confirm the booking.`
    );
    return;
  }

  const display = phoneNumber?.trim() || clean;
  Alert.alert(
    `Call ${label}`,
    `Mobile number: ${display}\n\nOpen your phone dialer to call this number directly?`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Call Now',
        onPress: () => {
          Linking.openURL(`tel:${clean}`).catch(() => {
            Alert.alert(
              'Unable to open dialer',
              `Please dial ${display} manually from your Phone app.`
            );
          });
        },
      },
    ]
  );
}
