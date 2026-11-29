// `POST /api/lifts/offers` → `lifts.offers.create` (parent lifts spec *API, Command, and Error Contracts*; #922): Offers 1–8 seats on a session in one direction or both (two offers). The first write needs the notice acknowledged.
import { z } from 'zod'
import { commandDoc, runCommand } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request): Promise<Response> {
  return runCommand(request, 'lifts.offers.create', 'lifts.offers.create', null, 201)
}

const bodySchema = z.object({
  occurrenceId: z.uuid(),
  direction: z.enum(['to', 'from', 'both']),
  seats: z.number().int().min(1).max(8),
  pickupPlace: z.string().max(80),
  pickupTime: z.string(),
  note: z.string().max(200).nullable().optional(),
  returnPickupPlace: z.string().max(80).optional(),
  returnPickupTime: z.string().optional(),
})

export const openApi = commandDoc(
  'Lift offers',
  'Offers 1–8 seats on a session in one direction or both (two offers). The first write needs the notice acknowledged.',
  bodySchema,
  201,
)
