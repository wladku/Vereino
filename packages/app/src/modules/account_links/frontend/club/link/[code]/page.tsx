// `/club/link/[code]` — the page a handoff code opens on a club's address (guardian account spec DD-GA05, J-GA01,
// J-GA02; #1139). Sessionless: a `link-request` needs the person's session of this club only when they confirm; a
// `link` or `switch` signs them in after "Continue as …". `next.config.ts` serves this path with
// `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.
import { LinkPage } from '../../../../components/club/LinkPage'

export const dynamic = 'force-dynamic'

export default function AccountLinkRoute({ params }: { params?: { code?: string } }) {
  return <LinkPage code={params?.code ?? ''} />
}
