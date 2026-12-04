'use client'
// The "Other clubs" tile of `/club` — Today (guardian account spec *UI architecture*, J-GA04, DD-GA11; #1141): shown
// only to a person whose account has at least two clubs. It makes no call the person would be refused (lesson
// `club-spot-widgets-hide-themselves-when-refused`, ISSUE-483): it checks `account_links.use` first, then reads `me`
// (an empty list, never a 404, while account links are off), and reads `all/actions` only for a linked account. It
// counts the things to do in the other clubs and links to `/club/all`. A failed read shows the tile with its link
// only.
import * as React from 'react'
import Link from 'next/link'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import { pendingCount } from '../../../lib/all-clubs'
import {
  fetchAllClubsActions,
  fetchLinkedClubs,
  mayUseAccountLinks,
} from '../../../components/club/account-links-client'

const TILE_CLASS = 'bg-card flex h-full flex-col gap-3 rounded-lg border p-4'
const LINK_CLASS = 'inline-flex min-h-11 min-w-11 items-center underline underline-offset-4'

type TileState = { status: 'hidden' } | { status: 'loading' } | { status: 'ready'; pending: number | null }

export default function AllClubsTodayWidget() {
  const t = useT()
  const [state, setState] = React.useState<TileState>({ status: 'hidden' })

  React.useEffect(() => {
    // An object, so the check after each await reads the flag the cleanup set.
    const run = { cancelled: false }
    void (async () => {
      if (!(await mayUseAccountLinks())) return
      const linked = await fetchLinkedClubs()
      if (run.cancelled || !linked.ok || linked.value.clubs.length < 2) return
      setState({ status: 'loading' })
      const actions = await fetchAllClubsActions()
      if (run.cancelled) return
      setState({ status: 'ready', pending: actions.ok ? pendingCount(actions.value.clubs) : null })
    })()
    return () => {
      run.cancelled = true
    }
  }, [])

  if (state.status === 'hidden') return null
  return (
    <section aria-labelledby="club-today-other-clubs" className={TILE_CLASS} data-testid="club-today-other-clubs">
      <h2 id="club-today-other-clubs" className="font-semibold">
        {t('account_links.today.title')}
      </h2>
      {state.status === 'loading' ? (
        <MemberSkeleton shape="rows" count={1} label={t('account_links.club.loading')} />
      ) : state.pending === null ? null : state.pending > 0 ? (
        <span data-testid="club-today-other-clubs-pending" data-count={String(state.pending)}>
          <StatusTag status="info">{t('account_links.today.pending', { count: String(state.pending) })}</StatusTag>
        </span>
      ) : (
        <p className="text-muted-foreground text-sm" data-testid="club-today-other-clubs-pending" data-count="0">
          {t('account_links.today.nothing')}
        </p>
      )}
      <Link href="/club/all" className={`${LINK_CLASS} text-sm`} data-testid="club-today-other-clubs-open">
        {t('account_links.today.open')}
      </Link>
    </section>
  )
}
