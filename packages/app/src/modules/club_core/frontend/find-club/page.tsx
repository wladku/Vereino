// `/find-club` — the club finder (Google Play spec REQ-GP02, DD-GP02, J-GP01; #1191), the store app's start URL. It
// answers on the instance's own address: a club's address sends it there (the finder's lookup and its last club live on
// that origin), a one-club instance has no club addresses and goes to its sign-in page, and an unknown host is not found.
// Sessionless; `?next=` is kept only when it is a path under `/club/` or `/p/` on the found club's origin.
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { clubDomain } from '@vereino/core'
import { ClubFinder } from '../../components/ClubFinder'
import { requestHost } from '../../lib/club-host'
import { CLUB_FINDER_PATH, finderNextPath } from '../../lib/store-app'

type Props = { searchParams?: Record<string, string | string[] | undefined> }

export default async function FindClubPage({ searchParams }: Props) {
  const host = requestHost((await headers()).get('host'), process.env)
  const next = finderNextPath(searchParams?.next)
  if (host.kind === 'single') redirect('/login')
  if (host.kind === 'unknown') notFound()
  if (host.kind === 'club') {
    const appUrl = (process.env.APP_URL ?? '').trim().replace(/\/+$/, '')
    if (!appUrl) notFound()
    redirect(`${appUrl}${CLUB_FINDER_PATH}${next ? `?next=${encodeURIComponent(next)}` : ''}`)
  }
  return <ClubFinder domain={clubDomain(process.env) ?? ''} next={next} />
}
