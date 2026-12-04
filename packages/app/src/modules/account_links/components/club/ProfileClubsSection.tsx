'use client'
// "Accounts in other clubs" on `/club/profile` (guardian account spec phase 2, J-GA03, *UI* → profile section, BR-GA8;
// #1140), on `people`'s spot `vereino:club:profile:sections`. Lists the person's other linked clubs with their password
// state: the same password as here (with the time the person's own change last reached the club), or not yet changed
// there — a copy still pending, or a staff reset in that club; the next own change applies it again. Rendered only for
// an account linked to at least two clubs (DD-GA11): it checks `account_links.use` before its first read (lesson
// `club-spot-widgets-hide-themselves-when-refused`), and `me` answers an empty list for everyone else. Merge and
// unlink join this section in phase 4.
import * as React from 'react'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { Button } from '@open-mercato/ui/primitives/button'
import { Notice } from '@vereino/ui'
import { fetchLinkedClubs, mayUseAccountLinks, type LinkedClub } from './account-links-client'

type Load =
  { status: 'loading' } | { status: 'hidden' } | { status: 'error' } | { status: 'ready'; clubs: LinkedClub[] }

async function load(): Promise<Load> {
  if (!(await mayUseAccountLinks())) return { status: 'hidden' }
  const result = await fetchLinkedClubs()
  if (!result.ok) return { status: 'error' }
  const others = result.value.clubs.filter((club) => !club.current)
  return others.length === 0 ? { status: 'hidden' } : { status: 'ready', clubs: others }
}

function syncedDate(value: string | null, locale: string): string | null {
  if (!value) return null
  const time = new Date(value)
  return Number.isNaN(time.getTime())
    ? null
    : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(time)
}

export function ProfileClubsSection() {
  const t = useT()
  const locale = useLocale()
  const [state, setState] = React.useState<Load>({ status: 'loading' })

  const reload = React.useCallback(async () => {
    setState({ status: 'loading' })
    setState(await load().catch((): Load => ({ status: 'error' })))
  }, [])

  React.useEffect(() => {
    let active = true
    void load()
      .catch((): Load => ({ status: 'error' }))
      .then((next) => {
        if (active) setState(next)
      })
    return () => {
      active = false
    }
  }, [])

  // Nothing while loading too: a single-club person (most people) never sees a flash of this section.
  if (state.status === 'hidden' || state.status === 'loading') return null
  return (
    <section
      aria-labelledby="club-profile-linked-clubs"
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="club-profile-linked-clubs"
    >
      <h2 id="club-profile-linked-clubs" className="text-lg font-semibold">
        {t('account_links.profile.title')}
      </h2>
      {state.status === 'error' ? (
        <div className="flex flex-col gap-2" data-testid="club-profile-linked-clubs-error">
          <p className="text-sm">{t('account_links.profile.loadError')}</p>
          <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void reload()}>
            {t('account_links.profile.retry')}
          </Button>
        </div>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">{t('account_links.profile.explain')}</p>
          <ul className="flex flex-col gap-3">
            {state.clubs.map((club) => {
              const when = syncedDate(club.passwordSyncedAt, locale)
              return (
                <li
                  key={club.membershipId}
                  className="flex flex-col gap-1"
                  data-testid={`club-profile-linked-club-${club.membershipId}`}
                  data-password-synced={club.passwordSynced ? 'true' : 'false'}
                >
                  <span className="font-medium">{club.name}</span>
                  {club.passwordSynced ? (
                    <span className="text-muted-foreground text-sm">
                      {when
                        ? t('account_links.profile.passwordSyncedAt', { date: when })
                        : t('account_links.profile.passwordSame')}
                    </span>
                  ) : (
                    <Notice>
                      <p className="text-sm">{t('account_links.profile.passwordPending', { club: club.name })}</p>
                    </Notice>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
