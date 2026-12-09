'use client'
// `/club/profile/delete-account` (Google Play spec *UI* row and wireframe "Usuń konto", REQ-GP06, J-GP03, DD-GP06;
// E40-S03 #1192): the member deletes their own login in this club. The page reads `GET /api/people/me/account` first:
// with a blocker (the club's last active administrator, cash still held) the form is replaced by the reasons; otherwise
// it lists what is deleted and what the club keeps and why, offers an adult the tick "Ask the club to delete my data"
// (a minor reads that the guardians will be told) and asks for the typed phrase ("USUŃ" in Polish, "DELETE" in
// English) before the destructive button is enabled. `DELETE /api/people/me/account` clears the session cookies; the
// page then opens the signed-out `/account-deleted`. A failure keeps the choices, shows the error and returns the
// focus to the phrase field. 375 px: one column, the button full width at the bottom; touch targets at least 44 px.
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { errorCodeOf } from '@vereino/core'
import { Notice } from '@vereino/ui'
import type { AccountDeleteBlocker, AccountDeletionView } from '../../lib/account-deletion'
import { retryAfterMinutes } from '../../lib/account-limits'
import { ClubFrame } from './ClubFrame'
import { CLUB_PROFILE_HREF, type MemberProfile } from './member-client'

const ACCOUNT_API = '/api/people/me/account'
const ACCOUNT_DELETED_HREF = '/account-deleted'
const PHRASE_ID = 'club-delete-account-phrase'
const QUERY_KEY = ['people-me-account']

export function ClubDeleteAccountPage() {
  return <ClubFrame skeleton="fields">{(profile) => <DeleteAccountContent profile={profile} />}</ClubFrame>
}

function clubLabel(profile: MemberProfile): string {
  return profile.club.shortName ?? profile.club.name ?? ''
}

function DeleteAccountContent({ profile }: { profile: MemberProfile }) {
  const t = useT()
  const state = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const call = await apiCall<AccountDeletionView>(ACCOUNT_API)
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return call.result
    },
  })

  const header = (
    <div className="flex flex-col gap-1">
      <Link href={CLUB_PROFILE_HREF} className="text-primary inline-flex min-h-11 items-center text-sm underline">
        {t('people.club.leave.back')}
      </Link>
      <h1 className="text-2xl font-semibold">{t('people.club.deleteAccount.title')}</h1>
      <p className="text-muted-foreground max-w-prose text-sm">{t('people.club.deleteAccount.lead')}</p>
    </div>
  )

  if (state.isLoading) return <LoadingMessage label={t('people.club.deleteAccount.loading')} />
  if (state.error || !state.data) {
    return (
      <ErrorMessage
        label={t('people.club.deleteAccount.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void state.refetch()}>
            {t('people.club.actions.retry')}
          </Button>
        }
      />
    )
  }
  const view = state.data
  return (
    <div className="flex flex-col gap-4">
      {header}
      {view.canDelete ? (
        <DeleteForm
          view={view}
          club={clubLabel(profile)}
          onRefused={async () => {
            await state.refetch()
          }}
        />
      ) : (
        <Blocked blockers={view.blockers} />
      )}
    </div>
  )
}

function Blocked({ blockers }: { blockers: readonly AccountDeleteBlocker[] }) {
  const t = useT()
  return (
    <Notice data-testid="club-delete-account-blocked">
      <div className="flex flex-col gap-2">
        <p className="font-semibold">{t('people.club.deleteAccount.blocked.title')}</p>
        <ul className="list-disc pl-5 text-sm">
          {blockers.map((blocker) => (
            <li key={blocker} data-testid={`club-delete-account-blocker-${blocker}`}>
              {t(`people.club.deleteAccount.blocked.${blocker}`)}
            </li>
          ))}
        </ul>
        <p className="text-sm">{t('people.club.deleteAccount.blocked.contact')}</p>
      </div>
    </Notice>
  )
}

function DeleteForm({
  view,
  club,
  onRefused,
}: {
  view: AccountDeletionView
  club: string
  onRefused: () => Promise<void>
}) {
  const t = useT()
  const router = useRouter()
  const phrase = t('people.club.deleteAccount.phrase')
  const [typed, setTyped] = React.useState('')
  const [erasure, setErasure] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const phraseRef = React.useRef<HTMLInputElement>(null)
  const confirmed = typed.trim() === phrase

  const fail = (message: string) => {
    setProblem(message)
    phraseRef.current?.focus()
  }

  const submit = async () => {
    if (!confirmed || busy) return
    setBusy(true)
    setProblem(null)
    try {
      const call = await apiCall<{ error?: string; code?: string; retryAfterSeconds?: number }>(ACCOUNT_API, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ confirm: typed.trim(), requestErasure: view.canRequestErasure && erasure }),
      })
      if (call.ok) {
        router.replace(ACCOUNT_DELETED_HREF)
        return
      }
      if (call.status === 429) {
        const minutes = retryAfterMinutes(
          Number(call.result?.retryAfterSeconds ?? call.response.headers.get('Retry-After')),
        )
        fail(t('people.club.deleteAccount.errors.rateLimited', { minutes: String(minutes) }))
        return
      }
      const code = errorCodeOf(call.result)
      if (code === 'last_club_admin' || code === 'account_delete_blocked') {
        await onRefused()
        return
      }
      fail(t('people.club.deleteAccount.errors.delete'))
    } catch {
      fail(t('people.club.deleteAccount.errors.delete'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-4 pb-24"
      data-testid="club-delete-account-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <section
        aria-labelledby="club-delete-account-deleted"
        className="bg-card flex flex-col gap-2 rounded-lg border p-4"
      >
        <h2 id="club-delete-account-deleted" className="text-lg font-semibold">
          {t('people.club.deleteAccount.deleted.title')}
        </h2>
        <ul className="list-disc pl-5 text-sm" data-testid="club-delete-account-deleted">
          <li>{t('people.club.deleteAccount.deleted.login', { club })}</li>
          <li>{t('people.club.deleteAccount.deleted.sessions')}</li>
          {view.hasSocialLinks ? <li>{t('people.club.deleteAccount.deleted.social')}</li> : null}
          <li>{t('people.club.deleteAccount.deleted.notifications')}</li>
        </ul>
      </section>
      <section aria-labelledby="club-delete-account-kept" className="bg-card flex flex-col gap-2 rounded-lg border p-4">
        <h2 id="club-delete-account-kept" className="text-lg font-semibold">
          {t('people.club.deleteAccount.kept.title')}
        </h2>
        <ul className="list-disc pl-5 text-sm">
          <li>{t('people.club.deleteAccount.kept.payments')}</li>
          <li>{t('people.club.deleteAccount.kept.attendance')}</li>
        </ul>
        <p className="text-muted-foreground max-w-prose text-sm">{t('people.club.deleteAccount.kept.why')}</p>
      </section>
      <div className="bg-card flex flex-col gap-4 rounded-lg border p-4">
        {view.canRequestErasure ? (
          <div className="flex flex-col gap-1">
            <div className="flex min-h-11 items-center gap-3">
              <Checkbox
                id="club-delete-account-erasure"
                checked={erasure}
                disabled={busy}
                onCheckedChange={(checked) => {
                  setErasure(checked === true)
                }}
              />
              {/* The label fills the 44 px row, so a tap anywhere beside the checkbox toggles it (R05.1, #1311). */}
              <Label htmlFor="club-delete-account-erasure" className="flex-1 self-stretch leading-snug">
                {t('people.club.deleteAccount.erasure')}
              </Label>
            </div>
            <p className="text-muted-foreground max-w-prose text-xs">{t('people.club.deleteAccount.erasureHint')}</p>
          </div>
        ) : null}
        {view.isMinor ? (
          <p className="text-sm" data-testid="club-delete-account-minor">
            {t('people.club.deleteAccount.minor')}
          </p>
        ) : null}
        <div className="flex flex-col gap-1">
          <Label htmlFor={PHRASE_ID}>{t('people.club.deleteAccount.confirm', { phrase })}</Label>
          <Input
            id={PHRASE_ID}
            ref={phraseRef}
            className="min-h-11"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={typed}
            disabled={busy}
            aria-describedby={problem ? 'club-delete-account-problem' : undefined}
            onChange={(event) => {
              setTyped(event.target.value)
            }}
          />
        </div>
      </div>
      <div aria-live="polite">
        {problem ? (
          <Alert style="light" status="error" data-testid="club-delete-account-problem">
            <p id="club-delete-account-problem">{problem}</p>
          </Alert>
        ) : null}
      </div>
      <div className="bg-background sticky bottom-16 z-10 -mx-4 border-t px-4 py-3 sm:bottom-0">
        <Button
          type="submit"
          variant="destructive"
          className="min-h-11 w-full"
          disabled={!confirmed || busy}
          data-testid="club-delete-account-submit"
        >
          {t('people.club.deleteAccount.submit')}
        </Button>
      </div>
    </form>
  )
}
