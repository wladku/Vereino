// Input schemas of `open_events` (open tournaments spec *API, Command, and Error Contracts*, M-OE2, REQ-OE01; #1111).
// Structural bounds only; the rules that need the club event (public, start, cancelled) live in `lib/setup.ts`.
import { z } from 'zod'
import { CATEGORY_KINDS, SETUP_LIMITS } from '../lib/setup'

/** A blank text becomes null (the form sends empty inputs as ''). */
const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().max(max).nullable().optional(),
  )

const fee = z.number().int().min(0).max(SETUP_LIMITS.fee)
const birthYear = z.number().int().min(1900).max(2100)

export const categoryInputSchema = z.object({
  id: z.uuid().nullable().optional(),
  name: z.string().trim().min(1).max(SETUP_LIMITS.categoryName),
  kind: z.enum(CATEGORY_KINDS),
  birthYearFrom: birthYear,
  birthYearTo: birthYear,
  places: z.number().int().min(1).max(SETUP_LIMITS.places).nullable().optional(),
  feeStandard: fee,
  feeMember: fee.nullable().optional(),
  feePartner: fee.nullable().optional(),
})

export const partnerClubInputSchema = z.object({
  id: z.uuid().nullable().optional(),
  name: z.string().max(SETUP_LIMITS.partnerClubName),
  institutionId: z.uuid().nullable().optional(),
})

export const openEventSaveSchema = z.object({
  clubEventId: z.uuid(),
  signupEnabled: z.boolean(),
  signupClosesAt: z.iso.datetime({ offset: true }).nullable(),
  contactName: optionalText(SETUP_LIMITS.contactName),
  contactEmail: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.email().max(254).nullable().optional(),
  ),
  contactPhone: optionalText(SETUP_LIMITS.contactPhone),
  rulesUrl: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z
      .url({ protocol: /^https?$/ })
      .max(500)
      .nullable()
      .optional(),
  ),
  informationText: optionalText(SETUP_LIMITS.informationText),
  /** Ignored unless the caller names organisers (DD-OE12). */
  organizerPersonIds: z.array(z.uuid()).max(SETUP_LIMITS.organisers).optional(),
  partnerClubs: z.array(partnerClubInputSchema).max(SETUP_LIMITS.partnerClubs).default([]),
  categories: z.array(categoryInputSchema).max(SETUP_LIMITS.categories),
  /** The open event's version; null or absent for the first save. */
  updatedAt: z.string().nullable().optional(),
})

export type OpenEventSaveInput = z.output<typeof openEventSaveSchema>
