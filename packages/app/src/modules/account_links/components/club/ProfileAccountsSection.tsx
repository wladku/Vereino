'use client'
// "Accounts in other clubs" on `/club/profile` (guardian account spec *UI* → profile section, J-GA05, J-GA06; phase 4,
// #1142), on `people`'s spot `vereino:club:profile:sections`. A linked person sees the clubs of their account with
// each club's password state (phase 2, J-GA03, BR-GA8; #1140: the same password as here, with the time the person's
// own change last reached the club, or not yet changed there — a copy still pending, or a staff reset in that club)
// and unlinks one after a confirmation (with the row's version: a 409 reloads the list); a person with an account in this
// club only starts merging it into an account they already have in another club, by that club's address. The section
// renders nothing without `account_links.use` (checked before any other read, so a refusal never reaches the page)
// and while account links are off.
import * as React from 'react'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { MemberSkeleton, Notice } from '@vereino/ui'
import {
  fetchLinkedClubs,
  fetchLinkingOffered,
  mayUseAccountLinks,
  startMerge,
  unlinkClub,
  type CallResult,
  type LinkedClub,
} from './account-links-client'

type Load =
  { status: 'loading' } | { status: 'hidden' } | { status: 'error' } | { status: 'ready'; clubs: LinkedClub[] }

async function load(): Promise<Load> {
  if (!(await mayUseAccountLinks())) return { status: 'hidden' }
  const offered = await fetchLinkingOffered()
  // 403: refused by design (the club access state of a lapsed club, #1727): nothing to offer there.
  if (!offered.ok) return offered.status === 403 ? { status: 'hidden' } : { status: 'error' }
  if (!offered.value.enabled) return { status: 'hidden' }
  const linked = await fetchLinkedClubs()
  return linked.ok ? { status: 'ready', clubs: linked.value.clubs } : { status: 'error' }
}

function syncedDate(value: string | null, locale: string): string | null {
  if (!value) return null
  const time = new Date(value)
  return Number.isNaN(time.getTime())
    ? null
    : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(time)
}

type Message = { tone: 'error' | 'info'; key: string }

function mergeStartError(result: Extract<CallResult<unknown>, { ok: false }>): Message {
  if (result.code === 'merge_address_unknown') return { tone: 'error', key: 'account_links.profile.unknownAddress' }
  if (result.code === 'already_linked') return { tone: 'error', key: 'account_links.profile.alreadyLinked' }
  if (result.status === 429) return { tone: 'error', key: 'account_links.profile.tooMany' }
  return { tone: 'error', key: 'account_links.profile.error' }
}

export function ProfileAccountsSection() {
  const t = useT()
  const locale = useLocale()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [state, setState] = React.useState<Load>({ status: 'loading' })
  const [message, setMessage] = React.useState<Message | null>(null)
  const [address, setAddress] = React.useState('')
  const [busy, setBusy] = React.useState<string | null>(null)

  const reload = React.useCallback(async () => {
    setState(await load())
  }, [])

  React.useEffect(() => {
    let cancelled = false
    void load().then((next) => {
      if (!cancelled) setState(next)
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (state.status === 'hidden') return null

  const unlink = async (club: LinkedClub) => {
    const confirmed = await confirm({
      title: t('account_links.profile.unlinkConfirmTitle', { club: club.name }),
      text: t('account_links.profile.unlinkConfirmText', { club: club.name }),
      confirmText: t('account_links.profile.unlinkConfirm'),
      cancelText: t('account_links.profile.unlinkCancel'),
      variant: 'destructive',
    })
    if (!confirmed) return
    setBusy(club.membershipId)
    setMessage(null)
    const result = await unlinkClub(club.membershipId, club.updatedAt)
    setBusy(null)
    if (result.ok) setMessage({ tone: 'info', key: 'account_links.profile.unlinked' })
    else if (result.status === 409) setMessage({ tone: 'error', key: 'account_links.profile.conflict' })
    else setMessage({ tone: 'error', key: 'account_links.profile.error' })
    await reload()
  }

  const merge = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (address.trim() === '') return
    setBusy('merge')
    setMessage(null)
    const result = await startMerge(address.trim())
    if (result.ok) {
      window.location.assign(result.value.targetAddress)
      return
    }
    setBusy(null)
    setMessage(mergeStartError(result))
  }

  let body: React.ReactNode
  if (state.status === 'loading') {
    body = <MemberSkeleton shape="rows" count={2} label={t('account_links.link.loading')} />
  } else if (state.status === 'error') {
    body = (
      <div className="flex flex-col gap-2" data-testid="club-profile-accounts-error">
        <p className="text-sm">{t('account_links.profile.loadError')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void reload()}>
          {t('account_links.profile.retry')}
        </Button>
      </div>
    )
  } else {
    const others = state.clubs.filter((club) => !club.current)
    body = (
      <div className="flex flex-col gap-4">
        {others.length === 0 ? (
          <p className="text-muted-foreground text-sm" data-testid="club-profile-accounts-single">
            {t('account_links.profile.single')}
          </p>
        ) : (
          <>
            <p className="text-muted-foreground text-sm">{t('account_links.profile.explain')}</p>
            <ul className="flex flex-col gap-3" data-testid="club-profile-accounts-list">
              {others.map((club) => {
                const when = syncedDate(club.passwordSyncedAt, locale)
                return (
                  <li
                    key={club.membershipId}
                    className="flex min-h-11 flex-wrap items-center justify-between gap-2"
                    data-testid="club-profile-accounts-club"
                    data-password-synced={club.passwordSynced ? 'true' : 'false'}
                  >
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="text-sm font-medium">{club.name}</span>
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
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={busy !== null}
                      aria-busy={busy === club.membershipId}
                      aria-label={t('account_links.profile.unlinkLabel', { club: club.name })}
                      onClick={() => void unlink(club)}
                      data-testid="club-profile-accounts-unlink"
                    >
                      {t('account_links.profile.unlink')}
                    </Button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
        {message ? (
          message.tone === 'error' ? (
            <Alert style="light" status="error" data-testid="club-profile-accounts-message">
              {t(message.key)}
            </Alert>
          ) : (
            <div role="status">
              <Notice data-testid="club-profile-accounts-message">{t(message.key)}</Notice>
            </div>
          )
        ) : null}
        {others.length === 0 ? (
          <form className="flex flex-col gap-2" onSubmit={(event) => void merge(event)} noValidate>
            <h3 className="text-base font-semibold">{t('account_links.profile.mergeTitle')}</h3>
            <p className="text-muted-foreground max-w-prose text-sm">{t('account_links.profile.mergeExplain')}</p>
            <label htmlFor="club-profile-accounts-address" className="text-sm font-medium">
              {t('account_links.invitation.addressLabel')}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="club-profile-accounts-address"
                className="min-h-11 max-w-72"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder={t('account_links.invitation.addressPlaceholder')}
                value={address}
                onChange={(event) => {
                  setAddress(event.target.value)
                }}
                data-testid="club-profile-accounts-address"
              />
              <Button
                type="submit"
                className="min-h-11"
                disabled={busy !== null || address.trim() === ''}
                aria-busy={busy === 'merge'}
                data-testid="club-profile-accounts-merge"
              >
                {busy === 'merge' ? t('account_links.invitation.continuing') : t('account_links.profile.mergeStart')}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-muted-foreground max-w-prose text-sm">{t('account_links.profile.mergeFromOther')}</p>
        )}
      </div>
    )
  }

  return (
    <section
      aria-labelledby="club-profile-accounts"
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="club-profile-accounts"
    >
      <h2 id="club-profile-accounts" className="text-lg font-semibold">
        {t('account_links.profile.title')}
      </h2>
      {body}
      {ConfirmDialogElement}
    </section>
  )
}
