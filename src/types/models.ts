export type VehicleType = 'car' | 'bike';

export type TravelRole = 'passenger' | 'pooler' | 'both';

export type RideStatus = 'active' | 'full' | 'in_progress' | 'completed' | 'cancelled';

export type BookingStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled' | 'completed';

export interface TrustedContact {
  id: string;
  name: string;
  phone: string;
  relation?: string;
}

export interface UserProfile {
  uid: string;
  /** Unique masked GoTogether ID (e.g. GT-A4K9P2) used for private calls/chat */
  privateId?: string;
  fullName: string;
  email: string;
  phoneNumber?: string;
  photoURL?: string;
  bio?: string;
  travelRole?: TravelRole;
  isVerified: boolean;
  isGovernmentIdVerified: boolean;
  isDriverLicenseVerified: boolean;
  governmentIdDocURL?: string;
  driverLicenseDocURL?: string;
  trustedContacts?: TrustedContact[];
  liveTripSharingEnabled?: boolean;
  ridePreferences?: string[];
  expoPushToken?: string;
  expoPushPlatform?: 'ios' | 'android' | 'web';
  appSettings?: {
    defaultBikePool?: boolean;
    otpAlerts?: boolean;
    chatAlerts?: boolean;
    routeAlerts?: boolean;
  };
  ratingSum?: number;
  ratingCount?: number;
  rating: number | null;
  totalRidesPublished: number;
  totalRidesCompleted: number;
  totalBookingsCancelled?: number;
  createdAt: number;
  updatedAt: number;
}

export interface PrivateUserAccount {
  email?: string;
  phoneNumber?: string;
  trustedContacts?: TrustedContact[];
  liveTripSharingEnabled?: boolean;
  governmentIdDocURL?: string;
  driverLicenseDocURL?: string;
  appSettings?: UserProfile['appSettings'];
  updatedAt?: number;
}

export type VerificationDocType = 'government_id' | 'driver_license';
export type VerificationRequestStatus = 'pending' | 'approved' | 'rejected';

export interface VerificationRequest {
  id: string;
  userId: string;
  docType: VerificationDocType;
  documentURL: string;
  status: VerificationRequestStatus;
  rejectionReason?: string;
  submittedAt: number;
  reviewedAt?: number;
}

export interface Vehicle {
  id: string;
  ownerId: string;
  type: VehicleType;
  make: string;
  model: string;
  color: string;
  plateNumber: string;
  year?: number;
  photoURL?: string;
  /** Number of passenger seats available (typically 1 for bike, 1-7 for car) */
  maxSeats: number;
  /** Total cabin capacity label (e.g., 5, 6, 7, 8 for cars; 2 for bikes) */
  totalSeatingCapacity?: number;
  seatStyle?: 'captain' | 'bench';
  drivingSide?: 'rhd' | 'lhd';
  comfortTags?: string[];
  /** Bike-specific option: whether rider provides an extra helmet */
  extraHelmetProvided?: boolean;
  /** Set while assigned to an active/in-progress ride (blocks double-publish & deletion) */
  activeRideId?: string | null;
  createdAt: number;
}

export interface LocationPoint {
  name: string;
  address: string;
  city: string;
  latitude: number;
  longitude: number;
  placeId?: string;
  geohash?: string;
}

export interface Ride {
  id: string;
  driverId: string;
  driverSnapshot: {
    fullName: string;
    photoURL?: string;
    rating: number | null;
    isVerified: boolean;
  };
  vehicleId: string;
  vehicleType: VehicleType;
  vehicleSnapshot: {
    make: string;
    model: string;
    color: string;
    plateNumber: string;
    photoURL?: string;
    extraHelmetProvided?: boolean;
  };
  origin: LocationPoint;
  destination: LocationPoint;
  originGeohash?: string;
  destinationGeohash?: string;
  /** Encoded precision-5 polyline from OSRM or Google Routes for accurate corridor matching */
  routePolyline?: string;
  /** Deduplicated geohash prefixes along the route for fast Firestore corridor lookup */
  routeCorridorGeohashes?: string[];
  routeSummary?: string;
  departureTime: number;
  estimatedArrivalTime?: number;
  estimatedDistanceKm?: number;
  estimatedDurationMin?: number;
  totalDurationSec?: number;
  /** Maximum road detour allowed by driver for en-route pickup/drop (default 900s = 15 min) */
  maxDetourSec?: number;
  pricePerSeat: number;
  currency: string;
  totalSeats: number;
  availableSeats: number;
  bookedSeatIds?: string[];
  totalSeatingCapacity?: number;
  seatStyle?: 'captain' | 'bench';
  drivingSide?: 'rhd' | 'lhd';
  instantBooking: boolean;
  /** Driver pause toggle inside Manage Ride (default true) */
  acceptingBookings?: boolean;
  notes?: string;
  preferences?: {
    smokingAllowed?: boolean;
    petsAllowed?: boolean;
    musicAllowed?: boolean;
    luggageAllowed?: boolean;
    helmetProvided?: boolean;
    womenOnly?: boolean;
  };
  status: RideStatus;
  cancellationReason?: string;
  cancelledAt?: number;
  createdAt: number;
  updatedAt: number;
}

/** Public-safe passenger roster mirrored at `rides/{rideId}/coTravellers/{bookingId}` (never contains OTP or private info). */
export interface CoTraveller {
  bookingId: string;
  passengerId: string;
  fullName: string;
  photoURL?: string;
  isVerified: boolean;
  rating: number | null;
  seatsBooked: number;
  seatLabels?: string[];
  pickupPos?: number;
  dropPos?: number;
  boardingStatus: 'waiting' | 'arriving' | 'boarded';
  status: 'pending' | 'confirmed';
}

export interface RideSnapshot {
  originCity: string;
  destinationCity: string;
  originName?: string;
  vehicleType: VehicleType;
  departureTime: number;
  estimatedDistanceKm?: number;
  driverName: string;
  driverPhotoURL?: string;
  driverVerified: boolean;
  vehicleModel: string;
  plateNumber: string;
}

export interface Booking {
  id: string;
  rideId: string;
  driverId: string;
  passengerId: string;
  passengerSnapshot: {
    fullName: string;
    photoURL?: string;
    rating: number | null;
    isVerified: boolean;
  };
  seatsBooked: number;
  seatLabels?: string[];
  /** Normalized route positions [0.0..1.0] for interval seat reuse */
  pickupPos?: number;
  dropPos?: number;
  pickupPoint?: LocationPoint;
  dropPoint?: LocationPoint;
  boardingOtp?: string;
  boardingVerifiedAt?: number;
  boardingStatus?: 'waiting' | 'arriving' | 'boarded';
  rideSnapshot?: RideSnapshot;
  cashCollected?: boolean;
  cashCollectedAt?: number;
  totalPrice: number;
  currency: string;
  pickupNote?: string;
  status: BookingStatus;
  cancellationReason?: string;
  cancelledBy?: 'passenger' | 'driver';
  cancelledAt?: number;
  reviewedByPassenger?: boolean;
  reviewedByDriver?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ConversationParticipant {
  uid: string;
  fullName: string;
  photoURL?: string;
  isVerified: boolean;
}

export interface Conversation {
  id: string;
  rideId?: string;
  rideSummary?: {
    originCity: string;
    destinationCity: string;
    vehicleType: VehicleType;
    departureTime: number;
  };
  participantIds: string[];
  participants?: Record<string, ConversationParticipant>;
  lastMessageText?: string;
  lastMessageAt?: number;
  unreadBy: Record<string, number>;
  /** Automatically closed after ride completion or cancellation */
  isClosed?: boolean;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  type?: 'text' | 'location' | 'image';
  text: string;
  location?: {
    latitude: number;
    longitude: number;
    label: string;
  };
  imageURL?: string;
  createdAt: number;
}

export interface AppNotification {
  id: string;
  userId: string;
  category: 'trips' | 'alerts' | 'chat' | 'reviews';
  type: string;
  title: string;
  body: string;
  targetRoute?: string;
  targetParams?: Record<string, string>;
  isRead: boolean;
  readAt?: number;
  createdAt: number;
}

export interface SosAlert {
  id: string;
  userId: string;
  rideId?: string;
  bookingId?: string;
  latitude?: number;
  longitude?: number;
  mapUrl?: string;
  status: 'open' | 'resolved';
  createdAt: number;
}

export interface SafetyReport {
  id: string;
  reporterId: string;
  reportedUserId: string;
  rideId?: string;
  reason: string;
  details?: string;
  status: 'open' | 'reviewed';
  createdAt: number;
}

export type CallStatus = 'ringing' | 'accepted' | 'declined' | 'ended' | 'missed' | 'busy';

export interface CallParticipant {
  uid: string;
  name: string;
  privateId?: string;
}

export interface CallSession {
  id: string;
  conversationId?: string;
  roomName: string;
  callerId: string;
  callerName: string;
  callerPrivateId?: string;
  calleeId: string;
  calleeName: string;
  calleePrivateId?: string;
  routeLabel?: string;
  vehicleType?: VehicleType;
  status: CallStatus;
  /** Set automatically when the receiver's device acknowledges ringing (Calling... -> Ringing...) */
  calleeRingingAt?: number;
  /** UIDs that currently have this call placed on hold */
  heldBy?: string[];
  /** Shared LiveKit conference room name when two calls are merged */
  mergedIntoRoom?: string;
  /** All participants inside a merged conference call */
  participants?: CallParticipant[];
  createdAt: number;
  answeredAt?: number;
  endedAt?: number;
  updatedAt: number;
}

export interface Review {
  id: string;
  bookingId: string;
  rideId: string;
  reviewerId: string;
  revieweeId: string;
  reviewerRole: 'passenger' | 'driver';
  reviewerSnapshot: {
    fullName: string;
    photoURL?: string;
    isVerified: boolean;
  };
  rating: 1 | 2 | 3 | 4 | 5;
  tags: string[];
  comment?: string;
  routeLabel: string;
  createdAt: number;
}

export interface LiveTripShare {
  token: string;
  rideId: string;
  bookingId?: string;
  ownerId: string;
  ownerName: string;
  ownerRole: 'driver' | 'passenger';
  driverName: string;
  originCity: string;
  destinationCity: string;
  origin: LocationPoint;
  destination: LocationPoint;
  routePolyline?: string;
  vehicleType: VehicleType;
  vehicleLabel: string;
  plateNumber: string;
  latitude: number;
  longitude: number;
  status: 'active' | 'ended' | 'cancelled';
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
}

export type RideSortOption = 'best_match' | 'earliest' | 'lowest_price' | 'closest_pickup';

export interface RideSearchFilters {
  originCity?: string;
  destinationCity?: string;
  originPoint?: LocationPoint;
  destinationPoint?: LocationPoint;
  maxDetourKm?: number;
  /** Corridor width in meters for Stage 1 matching (default 5000m for intra/corridor, adaptive) */
  maxCorridorMeters?: number;
  departureDateStart?: number;
  departureDateEnd?: number;
  /** Optional target departure timestamp (epoch ms) for time-proximity ranking */
  preferredDepartureTime?: number;
  /** Exclude expired rides whose departureTime has already passed */
  excludePastRides?: boolean;
  /** Exclude rides published by this user (e.g., current logged-in user) */
  excludeDriverId?: string;
  vehicleType?: VehicleType | 'all';
  minSeats?: number;
  maxPrice?: number;
  instantBookingOnly?: boolean;
  verifiedOnly?: boolean;
  helmetProvidedOnly?: boolean;
  womenOnly?: boolean;
  luggageAllowedOnly?: boolean;
  flexibleDates?: boolean;
  sortBy?: RideSortOption;
}
