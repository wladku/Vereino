// `POST /api/lifts/requests` → `lifts.requests.create` (parent lifts spec *API, Command, and Error Contracts*; #922): Asks for a seat for the caller’s wards on the roster (or themselves as an adult participant), to one offer or to the circle.
import { z } from 'zod'
import { commandDoc, runCommand } from '../shared'

export const metadata = {
  POST: { requireAuth: true, requireFeatures: ['lifts.use'] },
}

export async function POST(request: Request): Promise<Response> {
  return runCommand(request, 'lifts.requests.create', 'lifts.requests.create', null, 201)
}

const bodySchema = z.object({
  occurrenceId: z.uuid(),
  direction: z.enum(['to', 'from']),
  passengerPersonIds: z.array(z.uuid()).min(1),
  pickupPlace: z.string().max(80),
  message: z.string().max(200).nullable().optional(),
  targetOfferId: z.uuid().nullable().optional(),
})

export const openApi = commandDoc(
  'Lift requests',
  'Asks for a seat for the caller’s wards on the roster (or themselves as an adult participant), to one offer or to the circle.',
  bodySchema,
  201,
)
