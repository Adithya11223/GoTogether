import { z } from 'zod';

import type { VehicleType } from '@/types/models';

export const MIN_RIDE_DISTANCE_KM = 2;
export const MAX_CAR_SEATS = 7;
export const MAX_BIKE_SEATS = 1;
export const MIN_PRICE_PER_SEAT_INR = 10;

export const vehicleTypeSchema = z.enum(['car', 'bike']);

export const travelRoleSchema = z.enum(['passenger', 'pooler', 'both']);

export const locationPointSchema = z.object({
  name: z.string().trim().min(1, 'Location name is required').max(120),
  address: z.string().trim().min(1, 'Address is required').max(260),
  city: z.string().trim().min(1, 'City is required').max(100),
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  placeId: z.string().max(160).optional(),
  geohash: z.string().max(20).optional(),
});

export const trustedContactSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(2, 'Enter contact name').max(80),
  phone: z
    .string()
    .trim()
    .regex(/^[+\d][\d\s-]{7,16}$/, 'Enter a valid phone number'),
  relation: z.string().trim().max(40).optional(),
});

export const appSettingsSchema = z.object({
  defaultBikePool: z.boolean().optional(),
  otpAlerts: z.boolean().optional(),
  chatAlerts: z.boolean().optional(),
  routeAlerts: z.boolean().optional(),
});

export const userProfileUpdateSchema = z.object({
  fullName: z.string().trim().min(2, 'Name must be at least 2 characters').max(80).optional(),
  bio: z.string().trim().max(280, 'Bio must be 280 characters or fewer').optional(),
  phoneNumber: z
    .string()
    .trim()
    .regex(/^[+\d][\d\s-]{7,16}$/, 'Enter a valid phone number')
    .optional(),
  travelRole: travelRoleSchema.optional(),
  ridePreferences: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  liveTripSharingEnabled: z.boolean().optional(),
  trustedContacts: z.array(trustedContactSchema).max(5, 'Maximum 5 trusted contacts').optional(),
  appSettings: appSettingsSchema.optional(),
});

export const vehicleSchema = z
  .object({
    type: vehicleTypeSchema,
    make: z.string().trim().min(1, 'Vehicle make is required').max(50),
    model: z.string().trim().min(1, 'Vehicle model is required').max(60),
    color: z.string().trim().min(1, 'Vehicle color is required').max(30),
    plateNumber: z
      .string()
      .trim()
      .transform((val) => val.toUpperCase().replace(/\s+/g, ' '))
      .refine((val) => val.length >= 4 && val.length <= 20, 'Enter a valid plate number'),
    year: z.number().int().min(1985).max(new Date().getFullYear() + 1).optional(),
    maxSeats: z.number().int().min(1).max(MAX_CAR_SEATS),
    totalSeatingCapacity: z.number().int().min(2).max(8).optional(),
    seatStyle: z.enum(['captain', 'bench']).optional(),
    drivingSide: z.enum(['rhd', 'lhd']).optional(),
    comfortTags: z.array(z.string().trim().min(1).max(32)).max(10).optional(),
    extraHelmetProvided: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'bike' && data.maxSeats !== MAX_BIKE_SEATS) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxSeats'],
        message: 'Bike Pool strictly allows at most 1 pillion seat.',
      });
    }
    if (data.type === 'car' && data.maxSeats > MAX_CAR_SEATS) {
      ctx.addIssue({
        code: 'custom',
        path: ['maxSeats'],
        message: `Car Pool supports between 1 and ${MAX_CAR_SEATS} seats.`,
      });
    }
  });

export const publishRideSchema = z
  .object({
    vehicleId: z.string().min(1, 'Select a vehicle'),
    vehicleType: vehicleTypeSchema,
    origin: locationPointSchema,
    destination: locationPointSchema,
    departureTime: z.number().int().positive(),
    estimatedDistanceKm: z
      .number()
      .finite()
      .min(MIN_RIDE_DISTANCE_KM, 'GoTogether requires rides to be at least 2 km.'),
    estimatedDurationMin: z.number().int().min(1).optional(),
    totalDurationSec: z.number().int().min(60).optional(),
    maxDetourSec: z.number().int().min(0).max(3600).default(900),
    pricePerSeat: z
      .number()
      .finite()
      .min(MIN_PRICE_PER_SEAT_INR, `Minimum fare per seat is ₹${MIN_PRICE_PER_SEAT_INR}.`)
      .max(25000, 'Fare per seat cannot exceed ₹25,000.'),
    totalSeats: z.number().int().min(1).max(MAX_CAR_SEATS),
    instantBooking: z.boolean().default(true),
    notes: z.string().trim().max(400).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.vehicleType === 'bike' && data.totalSeats !== MAX_BIKE_SEATS) {
      ctx.addIssue({
        code: 'custom',
        path: ['totalSeats'],
        message: 'Bike Pool rides strictly allow at most 1 pillion seat.',
      });
    }
    if (data.vehicleType === 'car' && data.totalSeats > MAX_CAR_SEATS) {
      ctx.addIssue({
        code: 'custom',
        path: ['totalSeats'],
        message: `Car Pool rides support between 1 and ${MAX_CAR_SEATS} seats.`,
      });
    }
    if (data.departureTime < Date.now() - 5 * 60_000) {
      ctx.addIssue({
        code: 'custom',
        path: ['departureTime'],
        message: 'Departure time must be in the future.',
      });
    }
  });

export const createBookingSchema = z
  .object({
    rideId: z.string().min(1, 'Ride ID is required'),
    vehicleType: vehicleTypeSchema.optional(),
    seatsBooked: z.number().int().min(1).max(MAX_CAR_SEATS),
    seatLabels: z.array(z.string().trim().min(1).max(16)).max(MAX_CAR_SEATS).optional(),
    pickupPos: z.number().min(0).max(1).default(0),
    dropPos: z.number().min(0).max(1).default(1),
    pickupNote: z.string().trim().max(240).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.pickupPos >= data.dropPos) {
      ctx.addIssue({
        code: 'custom',
        path: ['dropPos'],
        message: 'Drop-off point must come after pickup point along the route.',
      });
    }
    if (data.vehicleType === 'bike' && data.seatsBooked !== MAX_BIKE_SEATS) {
      ctx.addIssue({
        code: 'custom',
        path: ['seatsBooked'],
        message: 'Only 1 pillion seat can be booked on a Bike Pool ride.',
      });
    }
  });

export const reviewSchema = z.object({
  bookingId: z.string().min(1),
  rideId: z.string().min(1),
  revieweeId: z.string().min(1),
  reviewerRole: z.enum(['passenger', 'driver']),
  rating: z.number().int().min(1, 'Select 1 to 5 stars').max(5),
  tags: z.array(z.string().trim().min(1).max(32)).max(6).default([]),
  comment: z.string().trim().max(400, 'Review comment max 400 characters').optional(),
});

export const notificationCreateSchema = z.object({
  userId: z.string().min(1),
  category: z.enum(['trips', 'alerts', 'chat', 'reviews']),
  type: z.string().min(1).max(60),
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(400),
  targetRoute: z.string().min(1).max(120).optional(),
});

export const sosAlertSchema = z.object({
  rideId: z.string().min(1).optional(),
  bookingId: z.string().min(1).optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
});

export const verificationRequestSchema = z.object({
  docType: z.enum(['government_id', 'driver_license']),
  documentURL: z.string().min(1, 'Document reference is required').max(1000),
});

export const reportSchema = z.object({
  reportedUserId: z.string().min(1),
  rideId: z.string().min(1).optional(),
  reason: z.string().trim().min(3, 'Please select or enter a reason').max(120),
  details: z.string().trim().max(500).optional(),
});

export function getMaxAllowedSeats(vehicleType: VehicleType): number {
  return vehicleType === 'bike' ? MAX_BIKE_SEATS : MAX_CAR_SEATS;
}

export function formatZodError(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return 'Please check your input and try again.';
  return first.message;
}
