'use client'
// "I already have an account in another Vereino club" on the invited club's invitation page `/club/i/[token]`
// (guardian account spec J-GA01 steps 2–3, DD-GA09; #1139). Hidden while account links are off. The person types their
// club's address (`orlik` or `orlik.<domain>`); the invited club records a link request and the browser moves to that
// club's address, where the person confirms while signed in there. An unknown address and an invalid invitation answer
// alike ("We do not know this club address"); the raw invitation token stays on this club's address.
import * as React from 'react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { fetchLinkingOffered, requestLink } from './account-links-client'

type Problem = 'unknown' | 'offline' | null

export function InvitationLinkAction({ token }: { token: string }) {
  const t = useT()
  const [offered, setOffered] = React.useState(false)
  const [open, setOpen] = React.useState(false)
  const [address, setAddress] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState<Problem>(null)
  const inputId = React.useId()

  React.useEffect(() => {
    let cancelled = false
    void fetchLinkingOffered().then((result) => {
      if (!cancelled && result.ok && result.value.enabled) setOffered(true)
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (!offered || !token) return null

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (address.trim() === '') {
      setProblem('unknown')
      return
    }
    setBusy(true)
    setProblem(null)
    const result = await requestLink(token, address.trim())
    if (result.ok) {
      window.location.assign(result.value.targetAddress)
      return
    }
    setBusy(false)
    setProblem(result.status === 0 || result.status >= 500 ? 'offline' : 'unknown')
  }

  return (
    <section className="border-t pt-4" data-testid="account-link-offer">
      {open ? (
        <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)} noValidate>
          <p className="text-muted-foreground max-w-prose text-sm">{t('account_links.invitation.explain')}</p>
          <div className="flex flex-col gap-1">
            <label htmlFor={inputId} className="text-sm font-medium">
              {t('account_links.invitation.addressLabel')}
            </label>
            <Input
              id={inputId}
              name="clubAddress"
              autoComplete="url"
              inputMode="url"
              value={address}
              onChange={(event) => {
                setAddress(event.target.value)
              }}
              placeholder={t('account_links.invitation.addressPlaceholder')}
              aria-invalid={problem === 'unknown' ? true : undefined}
              aria-describedby={problem ? `${inputId}-hint ${inputId}-problem` : `${inputId}-hint`}
              className="min-h-11"
              data-testid="account-link-address"
            />
            <p id={`${inputId}-hint`} className="text-muted-foreground text-sm" data-testid="account-link-address-hint">
              {t('account_links.invitation.addressHint')}
            </p>
          </div>
          {problem ? (
            <p
              id={`${inputId}-problem`}
              role="alert"
              className="text-destructive text-sm"
              data-testid="account-link-problem"
            >
              {problem === 'unknown'
                ? t('account_links.invitation.unknownAddress')
                : t('account_links.invitation.offline')}
            </p>
          ) : null}
          <div>
            <Button
              type="submit"
              className="min-h-11"
              disabled={busy}
              aria-busy={busy}
              data-testid="account-link-continue"
            >
              {busy ? t('account_links.invitation.continuing') : t('account_links.invitation.continue')}
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => {
            setOpen(true)
          }}
          data-testid="account-link-open"
        >
          {t('account_links.invitation.open')}
        </Button>
      )}
    </section>
  )
}
