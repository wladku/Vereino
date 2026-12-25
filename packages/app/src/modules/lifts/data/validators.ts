// Input schemas of the `lifts` commands (parent lifts spec *API, Command, and Error Contracts*; #922).
import { z } from 'zod'
import { DIRECTIONS, NOTE_MAX, OFFER_DIRECTIONS, PICKUP_PLACE_MAX, SEATS_MAX, SEATS_MIN } from '../lib/rules'

const pickupPlace = z.string().trim().min(1).max(PICKUP_PLACE_MAX)
const note = z.string().trim().max(NOTE_MAX).nullable().optional()
const pickupTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'Expected HH:MM' })
const seats = z.number().int().min(SEATS_MIN).max(SEATS_MAX)
const updatedAt = z.string().min(1)

export const offerFieldsSchema = z.object({ seats, pickupPlace, pickupTime, note }).strict()

export const createOfferSchema = z
  .object({
    occurrenceId: z.uuid(),
    direction: z.enum(OFFER_DIRECTIONS),
    seats,
    pickupPlace,
    pickupTime,
    note,
    /** "Both": the pickup of the way back (the time must fit the session's end); the place defaults to the first. */
    returnPickupPlace: pickupPlace.optional(),
    returnPickupTime: pickupTime.optional(),
  })
  .strict()

export const updateOfferSchema = z
  .object({
    id: z.uuid(),
    seats: seats.optional(),
    pickupPlace: pickupPlace.optional(),
    pickupTime: pickupTime.optional(),
    note,
    updatedAt,
  })
  .strict()

export const versionedSchema = z.object({ id: z.uuid(), updatedAt }).strict()

export const createRequestSchema = z
  .object({
    occurrenceId: z.uuid(),
    direction: z.enum(DIRECTIONS),
    passengerPersonIds: z.array(z.uuid()).min(1).max(SEATS_MAX),
    pickupPlace,
    message: note,
    targetOfferId: z.uuid().nullable().optional(),
  })
  .strict()

export const proposeSchema = z
  .object({
    id: z.uuid(),
    offerId: z.uuid().optional(),
    newOffer: offerFieldsSchema.optional(),
    updatedAt,
  })
  .strict()

export const sendSchema = z.object({ id: z.uuid(), targetOfferId: z.uuid().nullable(), updatedAt }).strict()

export const acknowledgeSchema = z.object({ version: z.string().min(1).max(64) }).strict()

export const phoneRevealSchema = z.object({ requestId: z.uuid() }).strict()

/** A system reaction to a session event; `now` is the event's version, so a redelivery sends no notice twice. */
export const sessionEventSchema = z
  .object({
    occurrenceId: z.uuid(),
    now: z.string().optional(),
    kinds: z.array(z.enum(['time', 'place', 'gathering', 'restored'])).optional(),
    /** #1948: the session was settled as not held after its end, so its lifts end without a notice. */
    quiet: z.boolean().optional(),
  })
  .strict()

export const personEventSchema = z.object({ personId: z.uuid(), now: z.string().optional() }).strict()
