'use client'
// The two codes of a merge (guardian account spec J-GA05 step 3, DD-GA10; phase 4, #1142), on the receiving club's
// link page after the request opened: one field per account, each naming the masked address its code went to. A wrong
// entry says how many attempts are left; the fifth locks the request (the page shows the locked state); success says
// which club is now linked and offers the profile.
import * as React from 'react'
import Link from 'next/link'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { confirmMerge, type CallResult, type OpenedMerge } from './account-links-client'

export type MergeEnd = 'locked' | 'expired' | 'already_linked' | 'error'

/** How a failed confirmation ends the page; null for a wrong entry that leaves attempts (the form stays). */
export function mergeEndOf(result: Extract<CallResult<unknown>, { ok: false }>): MergeEnd | null {
  if (result.code === 'merge_code_wrong') return null
  if (result.code === 'merge_locked') return 'locked'
  if (result.code === 'already_linked' || result.code === 'club_already_linked') return 'already_linked'
  if (result.status === 404 || result.status === 410) return 'expired'
  return 'error'
}

export function MergeCodes({
  opened,
  hostName,
  onEnd,
}: {
  opened: OpenedMerge
  hostName: string
  onEnd: (end: MergeEnd) => void
}) {
  const t = useT()
  const [codeReceiving, setCodeReceiving] = React.useState('')
  const [codeJoining, setCodeJoining] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [wrong, setWrong] = React.useState<number | null>(null)
  const [done, setDone] = React.useState<string | null>(null)

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    const result = await confirmMerge(codeReceiving, codeJoining)
    setBusy(false)
    if (result.ok) {
      setDone(result.value.otherClubName || opened.otherClubName)
      return
    }
    const end = mergeEndOf(result)
    if (end) {
      onEnd(end)
      return
    }
    setWrong(result.remaining ?? 0)
  }

  if (done !== null) {
    return (
      <section className="flex flex-col gap-4" data-testid="account-link-merged">
        <h1 className="text-2xl font-semibold">{t('account_links.merge.doneTitle')}</h1>
        <p className="text-muted-foreground max-w-prose">
          {t('account_links.merge.doneBody', { club: hostName, other: done })}
        </p>
        <div>
          <Button asChild className="min-h-11">
            <Link href="/club/profile" data-testid="account-link-merged-profile">
              {t('account_links.merge.toProfile')}
            </Link>
          </Button>
        </div>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-4" data-testid="account-link-merge-codes">
      <h1 className="text-2xl font-semibold">{t('account_links.merge.codesTitle')}</h1>
      <p className="text-muted-foreground max-w-prose">{t('account_links.merge.codesBody')}</p>
      <form className="flex flex-col gap-4" onSubmit={(event) => void submit(event)} noValidate>
        <div className="flex flex-col gap-1">
          <label htmlFor="account-link-code-receiving" className="text-sm font-medium">
            {t('account_links.merge.codeFor', { club: hostName, email: opened.receivingEmailHint })}
          </label>
          <Input
            id="account-link-code-receiving"
            className="min-h-11 max-w-48"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={codeReceiving}
            onChange={(event) => {
              setCodeReceiving(event.target.value)
            }}
            aria-invalid={wrong !== null}
            data-testid="account-link-code-receiving"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="account-link-code-joining" className="text-sm font-medium">
            {t('account_links.merge.codeFor', { club: opened.otherClubName, email: opened.joiningEmailHint })}
          </label>
          <Input
            id="account-link-code-joining"
            className="min-h-11 max-w-48"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={codeJoining}
            onChange={(event) => {
              setCodeJoining(event.target.value)
            }}
            aria-invalid={wrong !== null}
            data-testid="account-link-code-joining"
          />
        </div>
        {wrong !== null ? (
          <Alert style="light" status="error" data-testid="account-link-code-wrong">
            {t('account_links.merge.codeWrong', { remaining: wrong })}
          </Alert>
        ) : null}
        <div>
          <Button
            type="submit"
            className="min-h-11"
            disabled={busy || codeReceiving.trim() === '' || codeJoining.trim() === ''}
            aria-busy={busy}
            data-testid="account-link-merge-submit"
          >
            {busy ? t('account_links.link.working') : t('account_links.merge.submit')}
          </Button>
        </div>
      </form>
    </section>
  )
}
