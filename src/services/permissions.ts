import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Alert, Linking, PermissionsAndroid, Platform } from 'react-native';

export type PermissionKey = 'notifications' | 'location' | 'photos' | 'camera' | 'microphone';

export type PermissionStatus = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export interface PermissionInfo {
  status: PermissionStatus;
  canAskAgain: boolean;
}

export interface PermissionItemMeta {
  key: PermissionKey;
  title: string;
  subtitle: string;
  reason: string;
  icon: 'notifications' | 'my-location' | 'photo-library' | 'photo-camera' | 'mic';
}

export const APP_PERMISSION_ITEMS: PermissionItemMeta[] = [
  {
    key: 'notifications',
    title: 'Notifications',
    subtitle: 'Booking, OTP, chat & call banners on lock screen',
    reason:
      'GoTogether sends real-time notifications to your Notification Center and Lock Screen for confirmed bookings, boarding OTPs, pool chat messages, and incoming Private ID calls.',
    icon: 'notifications',
  },
  {
    key: 'location',
    title: 'Location',
    subtitle: 'Pickup points, nearby rides & SOS GPS',
    reason:
      'GoTogether uses your location while using the app to detect pickup points, find nearby 2 km+ car and bike pools, and share your live GPS coordinates during emergencies.',
    icon: 'my-location',
  },
  {
    key: 'photos',
    title: 'Photos & Media',
    subtitle: 'Profile photo, vehicles & Aadhaar/DL uploads',
    reason:
      'GoTogether accesses selected photos so you can upload your profile picture, vehicle images, chat pickup photos, and private Aadhaar/DL verification documents.',
    icon: 'photo-library',
  },
  {
    key: 'camera',
    title: 'Camera',
    subtitle: 'Capture pickup landmarks & documents',
    reason:
      'GoTogether uses your camera so you can snap live pickup landmark photos in chat or photograph your ID and vehicle documents directly.',
    icon: 'photo-camera',
  },
  {
    key: 'microphone',
    title: 'Microphone',
    subtitle: 'Private ID voice calls (mobile hidden)',
    reason:
      'GoTogether uses your microphone during in-app Private ID calls so you can speak with matched co-travellers without ever sharing your phone number.',
    icon: 'mic',
  },
];

export function getPermissionMeta(key: PermissionKey): PermissionItemMeta {
  return APP_PERMISSION_ITEMS.find((item) => item.key === key) ?? APP_PERMISSION_ITEMS[0];
}

export function openAppSettings(key?: PermissionKey) {
  const meta = key ? getPermissionMeta(key) : null;
  if (Platform.OS === 'web') {
    Alert.alert(
      'Browser permission settings',
      meta
        ? `Click the site info / lock icon in your browser address bar and allow ${meta.title} for GoTogether, then refresh the page.`
        : 'Click the site info / lock icon in your browser address bar to manage GoTogether permissions, then refresh.'
    );
    return;
  }

  Linking.openSettings().catch(() => {
    Alert.alert(
      'Open Settings',
      meta
        ? `Please open your phone Settings → Apps → GoTogether → Permissions and allow ${meta.title}.`
        : 'Please open your phone Settings → Apps → GoTogether → Permissions.'
    );
  });
}

function showBlockedAlert(key: PermissionKey) {
  const meta = getPermissionMeta(key);
  Alert.alert(
    `${meta.title} access is off`,
    `${meta.reason}\n\nEnable ${meta.title} in Settings to use this feature.`,
    [
      { text: 'Not Now', style: 'cancel' },
      { text: 'Open Settings', onPress: () => openAppSettings(key) },
    ]
  );
}

async function queryWebPermission(name: string): Promise<PermissionInfo | null> {
  if (
    Platform.OS !== 'web' ||
    typeof navigator === 'undefined' ||
    !('permissions' in navigator) ||
    typeof navigator.permissions.query !== 'function'
  ) {
    return null;
  }
  try {
    const res = await navigator.permissions.query({ name: name as PermissionName });
    if (res.state === 'granted') return { status: 'granted', canAskAgain: true };
    if (res.state === 'denied') return { status: 'denied', canAskAgain: false };
    return { status: 'undetermined', canAskAgain: true };
  } catch {
    return null;
  }
}

export async function checkPermissionInfo(key: PermissionKey): Promise<PermissionInfo> {
  try {
    if (key === 'notifications') {
      if (Platform.OS === 'web') {
        const webRes = await queryWebPermission('notifications');
        return webRes ?? { status: 'undetermined', canAskAgain: true };
      }
      const res = await Notifications.getPermissionsAsync();
      return {
        status: res.granted
          ? 'granted'
          : res.status === 'undetermined'
            ? 'undetermined'
            : 'denied',
        canAskAgain: res.canAskAgain ?? true,
      };
    }

    if (key === 'location') {
      const webRes = await queryWebPermission('geolocation');
      if (webRes) return webRes;
      const res = await Location.getForegroundPermissionsAsync();
      return {
        status: res.granted
          ? 'granted'
          : res.status === 'undetermined'
            ? 'undetermined'
            : 'denied',
        canAskAgain: res.canAskAgain ?? true,
      };
    }

    if (key === 'photos') {
      if (Platform.OS === 'web') return { status: 'granted', canAskAgain: true };
      const res = await ImagePicker.getMediaLibraryPermissionsAsync();
      return {
        status: res.granted
          ? 'granted'
          : res.status === 'undetermined'
            ? 'undetermined'
            : 'denied',
        canAskAgain: res.canAskAgain ?? true,
      };
    }

    if (key === 'camera') {
      if (Platform.OS === 'web') {
        const webRes = await queryWebPermission('camera');
        return webRes ?? { status: 'undetermined', canAskAgain: true };
      }
      const res = await ImagePicker.getCameraPermissionsAsync();
      return {
        status: res.granted
          ? 'granted'
          : res.status === 'undetermined'
            ? 'undetermined'
            : 'denied',
        canAskAgain: res.canAskAgain ?? true,
      };
    }

    // Microphone
    if (Platform.OS === 'web') {
      const webRes = await queryWebPermission('microphone');
      return webRes ?? { status: 'undetermined', canAskAgain: true };
    }
    if (
      Platform.OS === 'android' &&
      Constants.executionEnvironment !== ExecutionEnvironment.StoreClient
    ) {
      const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
      return { status: granted ? 'granted' : 'undetermined', canAskAgain: true };
    }
    if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
      return { status: 'unavailable', canAskAgain: true };
    }
    return { status: 'undetermined', canAskAgain: true };
  } catch {
    return { status: 'undetermined', canAskAgain: true };
  }
}

export async function checkAllPermissions(): Promise<Record<PermissionKey, PermissionInfo>> {
  const [notifications, location, photos, camera, microphone] = await Promise.all([
    checkPermissionInfo('notifications'),
    checkPermissionInfo('location'),
    checkPermissionInfo('photos'),
    checkPermissionInfo('camera'),
    checkPermissionInfo('microphone'),
  ]);
  return { notifications, location, photos, camera, microphone };
}

export async function requestOsPermission(
  key: PermissionKey,
  options?: { silent?: boolean }
): Promise<boolean> {
  try {
    const current = await checkPermissionInfo(key);
    if (current.status === 'granted') return true;

    if (current.status === 'denied' && !current.canAskAgain) {
      if (!options?.silent) showBlockedAlert(key);
      return false;
    }

    if (key === 'notifications') {
      if (Platform.OS === 'web') {
        if (typeof Notification !== 'undefined' && Notification.requestPermission) {
          const perm = await Notification.requestPermission();
          return perm === 'granted';
        }
        return false;
      }
      const res = await Notifications.requestPermissionsAsync();
      if (res.granted) return true;
      if (!options?.silent && !res.canAskAgain) showBlockedAlert('notifications');
      return false;
    }

    if (key === 'location') {
      const res = await Location.requestForegroundPermissionsAsync();
      if (res.granted) return true;
      if (!options?.silent && !res.canAskAgain) showBlockedAlert(key);
      return false;
    }

    if (key === 'photos') {
      if (Platform.OS === 'web') return true;
      const res = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (res.granted) return true;
      if (!options?.silent && !res.canAskAgain) showBlockedAlert(key);
      return false;
    }

    if (key === 'camera') {
      if (Platform.OS === 'web') {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
          return true;
        }
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        stream.getTracks().forEach((t) => t.stop());
        return true;
      }
      const res = await ImagePicker.requestCameraPermissionsAsync();
      if (res.granted) return true;
      if (!options?.silent && !res.canAskAgain) showBlockedAlert(key);
      return false;
    }

    // Microphone
    if (Platform.OS === 'web') {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (!options?.silent) {
          Alert.alert(
            'Microphone unavailable',
            'Your browser does not expose microphone access on this page. Use HTTPS or localhost.'
          );
        }
        return false;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      return true;
    }

    if (Platform.OS === 'android' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient) {
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
        title: 'Microphone Permission',
        message:
          'GoTogether uses your microphone for Private ID voice calls without sharing your phone number.',
        buttonPositive: 'Allow',
        buttonNegative: 'Not Now',
      });
      if (result === PermissionsAndroid.RESULTS.GRANTED) return true;
      if (!options?.silent && result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
        showBlockedAlert('microphone');
      }
      return false;
    }

    if (Constants.executionEnvironment !== ExecutionEnvironment.StoreClient) {
      return true;
    }

    if (!options?.silent) {
      Alert.alert(
        'Microphone permission ready for APK build',
        'GoTogether declares RECORD_AUDIO & NSMicrophoneUsageDescription for Private ID calling. Live voice streaming works inside the installed Android APK (Expo Go cannot run native WebRTC audio).'
      );
    }
    return false;
  } catch {
    if (!options?.silent) showBlockedAlert(key);
    return false;
  }
}

/**
 * Modern just-in-time permission helper:
 * - Already granted -> returns true immediately.
 * - Permanently denied -> shows Settings guidance alert.
 * - Undetermined / soft-denied -> shows OS prompt and guides to Settings if blocked afterward.
 */
export async function ensurePermission(
  key: PermissionKey,
  options?: { silent?: boolean }
): Promise<boolean> {
  return requestOsPermission(key, options);
}
