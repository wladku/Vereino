'use client'
// `/club/link/[code]` (guardian account spec J-GA01 steps 4–5, J-GA02 step 3, DD-GA05; #1139): the page a handoff code
// opens on a club's address. A `link-request` asks the signed-in person of this club to confirm the link with the
// inviting club (signing in first when needed: the platform's session refresh brings them back here); a `link` or
// `switch` asks "Continue as {name} in {club}" before anything is spent, so a code sent by someone else cannot sign a
// person into another account. A `merge` (phase 4, #1142, J-GA05) asks the signed-in person of this club to merge the
// other club's account into this one, then asks for the two e-mailed codes. The code is never shown; the page is served
// with `Referrer-Policy: no-referrer`.
import * as React from 'react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { Button } from '@open-mercato/ui/primitives/button'
import {
  confirmLink,
  openMerge,
  peekCode,
  redeemCode,
  type CallResult,
  type HandoffPeek,
  type OpenedMerge,
} from './account-links-client'
import { MergeCodes } from './MergeCodes'

type Failure = 'not_found' | 'expired' | 'email_mismatch' | 'already_linked' | 'locked' | 'error'

function failureOf(result: Extract<CallResult<unknown>, { ok: false }>): Failure {
  if (result.code === 'email_mismatch') return 'email_mismatch'
  if (result.code === 'merge_locked') return 'locked'
  if (result.code === 'already_linked' || result.code === 'club_already_linked') return 'already_linked'
  if (result.status === 410) return 'expired'
  if (result.status === 404) return 'not_found'
  return 'error'
}

const FAILURE_KEYS: Record<Failure, { title: string; body: string }> = {
  not_found: { title: 'account_links.link.notFoundTitle', body: 'account_links.link.notFoundBody' },
  expired: { title: 'account_links.link.expiredTitle', body: 'account_links.link.expiredBody' },
  email_mismatch: { title: 'account_links.link.mismatchTitle', body: 'account_links.link.mismatchBody' },
  already_linked: { title: 'account_links.link.alreadyTitle', body: 'account_links.link.alreadyBody' },
  locked: { title: 'account_links.merge.lockedTitle', body: 'account_links.merge.lockedBody' },
  error: { title: 'account_links.link.errorTitle', body: 'account_links.link.errorBody' },
}

export function LinkPage({ code }: { code: string }) {
  const t = useT()
  const [peek, setPeek] = React.useState<HandoffPeek | null>(null)
  const [failure, setFailure] = React.useState<Failure | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [opened, setOpened] = React.useState<OpenedMerge | null>(null)

  React.useEffect(() => {
    let cancelled = false
    void peekCode(code).then((result) => {
      if (cancelled) return
      if (result.ok) setPeek(result.value)
      else setFailure(failureOf(result))
    })
    return () => {
      cancelled = true
    }
  }, [code])

  const act = async () => {
    if (!peek) return
    setBusy(true)
    if (peek.purpose === 'merge') {
      const merge = await openMerge(code)
      setBusy(false)
      if (merge.ok) setOpened(merge.value)
      else setFailure(failureOf(merge))
      return
    }
    const result = peek.purpose === 'link-request' ? await confirmLink(code) : await redeemCode(code)
    if (result.ok) {
      const next = 'targetAddress' in result.value ? result.value.targetAddress : result.value.redirect
      window.location.assign(next)
      return
    }
    setBusy(false)
    setFailure(failureOf(result))
  }

  const clubName = peek?.clubName || t('account_links.link.product')
  // The club whose address this page runs at: the top bar and the confirmation name it (QA of #1146, finding 1).
  const hostName = peek?.hostClubName || clubName
  const goBack = () => {
    if (window.history.length > 1) window.history.back()
    else window.location.assign('/club')
  }
  let body: React.ReactNode
  if (failure) {
    const keys = FAILURE_KEYS[failure]
    body = (
      <section className="flex flex-col gap-3" data-testid="account-link-failure" data-failure={failure}>
        <h1 className="text-2xl font-semibold">{t(keys.title)}</h1>
        <p className="text-muted-foreground max-w-prose">{t(keys.body, { club: clubName })}</p>
        <div>
          <Button type="button" variant="outline" className="min-h-11" onClick={goBack} data-testid="account-link-back">
            {t('account_links.link.back')}
          </Button>
        </div>
      </section>
    )
  } else if (!peek) {
    body = (
      <p className="text-muted-foreground" role="status" data-testid="account-link-loading">
        {t('account_links.link.loading')}
      </p>
    )
  } else if (opened) {
    body = (
      <MergeCodes
        opened={opened}
        hostName={hostName}
        onEnd={(end) => {
          setFailure(end)
        }}
      />
    )
  } else if (peek.purpose === 'merge') {
    body = (
      <section className="flex flex-col gap-4" data-testid="account-link-merge-confirm">
        <h1 className="text-2xl font-semibold">
          {t('account_links.merge.confirmTitle', { club: clubName, host: hostName })}
        </h1>
        <p className="text-muted-foreground max-w-prose">
          {t('account_links.merge.confirmBody', { club: clubName, host: hostName })}
        </p>
        {peek.signedIn ? null : (
          <p className="max-w-prose font-medium" data-testid="account-link-sign-in-first">
            {t('account_links.merge.signInFirst', { club: clubName, host: hostName })}
          </p>
        )}
        <p className="text-muted-foreground max-w-prose text-sm" data-testid="account-link-information">
          {t('account_links.link.information')}
        </p>
        <div>
          <Button
            type="button"
            className="min-h-11"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void act()}
            data-testid="account-link-merge-start"
          >
            {busy
              ? t('account_links.link.working')
              : peek.signedIn
                ? t('account_links.merge.sendCodes')
                : t('account_links.link.signInToConfirm')}
          </Button>
        </div>
      </section>
    )
  } else if (peek.purpose === 'link-request') {
    body = (
      <section className="flex flex-col gap-4" data-testid="account-link-confirm">
        <h1 className="text-2xl font-semibold">
          {t('account_links.link.confirmTitle', { club: clubName, host: hostName })}
        </h1>
        <p className="text-muted-foreground max-w-prose">
          {t('account_links.link.confirmBody', { club: clubName, host: hostName })}
        </p>
        {peek.signedIn ? null : (
          <p className="max-w-prose font-medium" data-testid="account-link-sign-in-first">
            {t('account_links.link.signInFirst', { club: clubName, host: hostName })}
          </p>
        )}
        <p className="text-muted-foreground max-w-prose text-sm" data-testid="account-link-information">
          {t('account_links.link.information')}
        </p>
        <div>
          <Button
            type="button"
            className="min-h-11"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void act()}
            data-testid="account-link-confirm-button"
          >
            {busy
              ? t('account_links.link.working')
              : peek.signedIn
                ? t('account_links.link.confirm')
                : t('account_links.link.signInToConfirm')}
          </Button>
        </div>
      </section>
    )
  } else {
    const name = peek.firstName ?? ''
    body = (
      <section className="flex flex-col gap-4" data-testid="account-link-continue" data-purpose={peek.purpose}>
        <h1 className="text-2xl font-semibold">
          {name
            ? t('account_links.link.continueTitle', { name, club: clubName })
            : t('account_links.link.continueTitleNoName', { club: clubName })}
        </h1>
        <p className="text-muted-foreground max-w-prose">
          {peek.purpose === 'switch'
            ? t('account_links.link.continueSwitchBody', { club: clubName })
            : peek.otherClubName
              ? t('account_links.link.continueLinkBodyOther', { club: clubName, other: peek.otherClubName })
              : t('account_links.link.continueLinkBody', { club: clubName })}
        </p>
        <div>
          <Button
            type="button"
            className="min-h-11"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void act()}
            data-testid="account-link-continue-button"
          >
            {busy ? t('account_links.link.working') : t('account_links.link.continue')}
          </Button>
        </div>
      </section>
    )
  }

  return (
    <div className="bg-background text-foreground min-h-svh">
      <header className="bg-card border-b">
        <div className="mx-auto flex max-w-xl items-center px-4 py-3">
          <span className="font-semibold" data-testid="account-link-club">
            {hostName}
          </span>
        </div>
      </header>
      <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-8" data-testid="account-link-page">
        {body}
      </main>
    </div>
  )
}
