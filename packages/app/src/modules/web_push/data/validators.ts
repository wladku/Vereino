// Input schemas of the `web_push` routes and commands (web push spec *API, Command, and Error Contracts*; #1123).
// Shapes only; the subscription's keys and endpoint are checked in `lib/subscription-input.ts`, the quiet window in
// `lib/quiet-hours.ts` and the categories in `lib/categories.ts`.
import { z } from 'zod'
import { ENDPOINT_MAX_LENGTH } from '../lib/endpoint-allow-list'

export const subscribeInputSchema = z.object({
  endpoint: z.string().min(1).max(ENDPOINT_MAX_LENGTH),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  deviceLabel: z.string().trim().min(1).max(60).optional(),
  locale: z
    .string()
    .regex(/^[a-z]{2}(-[A-Za-z]{2})?$/)
    .optional(),
})

export const removeInputSchema = z
  .object({ id: z.uuid().optional(), endpoint: z.string().min(1).max(ENDPOINT_MAX_LENGTH).optional() })
  .refine((value) => Boolean(value.id) !== Boolean(value.endpoint))

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

export const preferencesInputSchema = z.object({
  updatedAt: z.string().nullable().optional(),
  categories: z.record(z.string(), z.unknown()).optional(),
  quietEnabled: z.boolean().optional(),
  quietStart: clock.optional(),
  quietEnd: clock.optional(),
  offerDismissed: z.boolean().optional(),
})

export const testInputSchema = z.object({ subscriptionId: z.uuid() })

export const clickInputSchema = z.object({ deliveryId: z.uuid() })
