# GoTogether

Intercity **Car Pooling & Bike Pooling** mobile app built with **React Native (Expo SDK 58)**, **Expo Router**, **NativeWind v5**, **Firebase**, and **free OpenStreetMap + OSRM routing** — designed directly from the **GoTogether** Google Stitch design system with **zero hardcoded customer profiles or fake rides**.

## Features
- **Car Pool & Bike Pool:** Separate emerald (Car Pool, 5/6/7/8-seater cabin maps) and warm amber (Bike Pool, locked `1 pillion` + spare helmet option) flows.
- **Free Live Maps & Accurate Matching:** Photon (OpenStreetMap) India-biased autocomplete, `expo-location` GPS detection, **Leaflet + OpenStreetMap** interactive route preview inside Expo Go, OSRM multi-route alternatives, **`2 km` minimum rule**, and `geofire-common` polyline corridor + direction matching.
- **Direct Cash Settlement:** Atomic Firestore `runTransaction` seat reservations and cancellations, real 4-digit **Boarding OTP** verification, and `₹0` online platform fee.
- **Real-Time Chat & Privacy:** Live Firestore inbox & messaging (`text`, GPS location pin, photo upload), GoTogether ID–based privacy (`mobile number never shared`), and private-ID Voice Call preview UI.
- **Safety & Verification:** Emergency SOS GPS share (`112` / `108` / `1091` quick dialers), Live Trip Sharing toggle, real Firestore Trusted Contacts, and Aadhaar/DL document upload to Firebase Storage.
- **Optional Google Maps Upgrade:** Leave `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` empty to stay 100% free on Photon + OSRM; paste a key in `.env` anytime to auto-upgrade to Google Places API (New) and Routes API.

## Run Locally
```bash
npm install
npx expo start --clear
```
Scan the QR code with **Expo Go** on Android or iOS.

## Firebase Setup (`gotogether-pool-2026`)
1. Copy `.env.example` to `.env` (already populated in this workspace, git-ignored).
2. In [Firebase Console](https://console.firebase.google.com/project/gotogether-pool-2026), enable:
   - **Authentication** → Email/Password
   - **Cloud Firestore** → Create database
   - **Storage** → Get started *(required only for photo/document uploads)*
3. Deploy security rules & composite indexes:
   ```bash
   npx firebase-tools deploy --only firestore,storage
   ```

## Build an Installable Android APK (Cloud Build)
```bash
npx eas-cli@latest build --profile preview --platform android
```

## Verification Commands
```bash
npx tsc --noEmit
npx expo lint
npx expo-doctor
```
