import { bootstrap } from '@/bootstrap-api'
import { GET as refreshGet, POST as refreshPost } from '@open-mercato/core/modules/auth/api/session/refresh'
// Imported from its file, not the module index: it reads the session entity and the request container, which plain-Node
// loaders of the index (the CLI, the generated registries) do not need.
import { withSignedOutReason } from '@/modules/foundation/services/signed-out-reason'
export { metadata, openApi } from '@open-mercato/core/modules/auth/api/session/refresh'

bootstrap()

// Vereino local patch (#1152): a page load whose session a role change ended (staff second factor DD-2F10; across linked
// clubs BR-GA7) reaches `/login` through this redirect. The wrapper adds `?signed_out=role_changed` to it, so the sign-in
// page says why; every other answer of the platform's handler passes unchanged.
export async function GET(request: Request): Promise<Response> {
  return withSignedOutReason(request, await refreshGet(request))
}

export function POST(request: Request): Promise<Response> {
  return refreshPost(request)
}
