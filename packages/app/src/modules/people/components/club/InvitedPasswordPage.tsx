'use client'
// The invited person's password page (#1947; phone UX review round 3, #1903; onboarding hypotheses M1 and M2, #1880):
// `/reset/{token}` for a live token of an invited account, framed like the invitation page `/club/i/{token}` — the
// club's logo and name in the header and one heading naming the club — so the person sees their club from the
// invitation to the first sign-in. The server decided the frame (`src/app/(frontend)/reset/[token]/page.tsx`); every
// other token gets the platform's page unchanged. The form sends the same `POST /api/auth/reset/confirm` as the
// platform's page (token, password, repeat), so the token handling, expiry, rate limits and the Vereino password check
// stay the platform's; afterwards the page goes where the platform answers (`/login`, which shows the club again).
// Field ids and names (`password`, `confirmPassword`) and `data-auth-ready` stay the platform page's.
// New app style (spec phase 2, `password-reset` mockup; #2163): under `html.vr` the header is the club header — the
// club's colour, the line drawing, the name in the display face (the route page passes the logo on the header's text
// colour) — the heading takes the display face, the fields are 52 px and the card is flat; all `refresh:` classes.
import * as React from 'react'
import { useRouter } from 'next/navigation'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { PasswordInput } from '@open-mercato/ui/primitives/password-input'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import {
  buildPasswordSchema,
  formatPasswordRequirements,
  getPasswordPolicy,
} from '@open-mercato/shared/lib/auth/passwordPolicy'
import {
  ClubAccentRoot,
  ClubLineArt,
  ErrorSummary,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  fieldProblemProps,
  focusField,
  focusFirstProblem,
  type FieldProblem,
} from '@vereino/ui'
import type { ClubAccent } from '@vereino/core'
import {
  newPasswordProblems,
  passwordSetupAnswerProblem,
  passwordSetupRedirect,
  type NewPasswordValues,
  type PasswordChangeProblem,
} from '../../lib/password-change'

const CONFIRM_API = '/api/auth/reset/confirm'

type SetupField = keyof NewPasswordValues

const FIELD_ORDER: readonly (SetupField | null)[] = ['password', 'confirmPassword', null]

const HINT_ID = 'invited-password-hint'

const EMPTY: NewPasswordValues = { password: '', confirmPassword: '' }

export type InvitedPasswordClub = { name: string; accent: ClubAccent | null }

/** No store to follow: the snapshot only tells the hydrated client (true) from the server render (false). */
const subscribeNothing = () => () => undefined

/**
 * `logo` is the club's logo mark, rendered by the caller (`club_core`'s `LogoMark`), so this module imports nothing of
 * `club_core`'s components.
 */
export function InvitedPasswordPage({
  token,
  club,
  logo,
}: {
  token: string
  club: InvitedPasswordClub
  logo: React.ReactNode
}) {
  const t = useT()
  return (
    <ClubAccentRoot accent={club.accent} className="bg-background text-foreground min-h-svh">
      <header className="bg-card refresh:relative refresh:overflow-hidden refresh:border-b-0 refresh:bg-club-accent refresh:text-club-accent-foreground border-b">
        <ClubLineArt className="refresh:block absolute inset-0 hidden size-full" />
        <div className="refresh:min-h-16 relative mx-auto flex max-w-xl items-center gap-3 px-4 py-3">
          {logo}
          <span
            className="refresh:font-heading refresh:text-lg refresh:font-extrabold font-semibold"
            data-testid="invited-password-club"
          >
            {club.name}
          </span>
        </div>
      </header>
      <main className="mx-auto flex max-w-xl flex-col gap-4 px-4 py-8" data-testid="invited-password-page">
        <h1 className="refresh:font-heading refresh:text-3xl refresh:leading-tight refresh:font-extrabold refresh:tracking-tight text-2xl font-semibold">
          {t('people.invitedPassword.title', 'Set your password for {club}', { club: club.name })}
        </h1>
        <p className="text-muted-foreground max-w-prose">
          {t('people.invitedPassword.lead', 'You will sign in to {club} with your e-mail address and this password.', {
            club: club.name,
          })}
        </p>
        <SetupForm token={token} clubName={club.name} />
      </main>
    </ClubAccentRoot>
  )
}

function SetupForm({ token, clubName }: { token: string; clubName: string }) {
  const t = useT()
  const router = useRouter()
  const policy = React.useMemo(() => getPasswordPolicy(), [])
  const requirements = React.useMemo(() => formatPasswordRequirements(policy, t), [policy, t])
  const passwordSchema = React.useMemo(() => buildPasswordSchema({ policy }), [policy])
  // `data-auth-ready` and the enabled button wait for hydration, as on the platform page (#352).
  const ready = React.useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false,
  )
  const [values, setValues] = React.useState<NewPasswordValues>(EMPTY)
  const [busy, setBusy] = React.useState(false)
  // After the first send the summary follows the typing, so a fixed field drops out of it at once.
  const [attempted, setAttempted] = React.useState(false)
  const [serverProblem, setServerProblem] = React.useState<PasswordChangeProblem | null>(null)
  const focusAfterSave = React.useRef<SetupField | null>(null)

  React.useEffect(() => {
    if (busy || !focusAfterSave.current) return
    focusField(focusAfterSave.current)
    focusAfterSave.current = null
  }, [busy, serverProblem])

  const toFieldProblem = (entry: PasswordChangeProblem): FieldProblem | null =>
    entry.field && entry.field !== 'currentPassword'
      ? { fieldId: entry.field, message: entry.message ?? t(entry.messageKey) }
      : null
  const found = newPasswordProblems(values, (password) => passwordSchema.safeParse(password).success)
  const local = attempted ? found : []
  const problems: FieldProblem[] = [
    ...local,
    ...(serverProblem && !local.some((entry) => entry.field === serverProblem.field) ? [serverProblem] : []),
  ]
    .sort((a, b) => order(a.field) - order(b.field))
    .map(toFieldProblem)
    .filter((entry): entry is FieldProblem => entry !== null)
  const generalProblem = serverProblem && !serverProblem.field ? t(serverProblem.messageKey, { club: clubName }) : null
  const messageOf = (field: SetupField) => problems.find((entry) => entry.fieldId === field)?.message ?? null

  const change = (field: SetupField) => (event: React.ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value
    setValues((current) => ({ ...current, [field]: next }))
    if (serverProblem?.field === field) setServerProblem(null)
  }

  const submit = async () => {
    setServerProblem(null)
    if (found.length > 0) {
      setAttempted(true)
      focusFirstProblem(found.map(toFieldProblem).filter((entry): entry is FieldProblem => entry !== null))
      return
    }
    setBusy(true)
    try {
      const body = new FormData()
      body.set('token', token)
      body.set('password', values.password)
      body.set('confirmPassword', values.confirmPassword)
      const call = await apiCall<unknown>(CONFIRM_API, { method: 'POST', body })
      const answer = call.result as { ok?: unknown } | null
      if (call.ok && answer?.ok !== false) {
        router.replace(passwordSetupRedirect(call.result))
        return
      }
      const refused = passwordSetupAnswerProblem(call.status, call.result)
      focusAfterSave.current = refused.field === 'password' ? 'password' : null
      setServerProblem(refused)
    } catch {
      setServerProblem(passwordSetupAnswerProblem(0, null))
    } finally {
      setBusy(false)
    }
  }

  const hint = requirements
    ? t('people.club.password.requirements', { requirements })
    : t('people.club.password.requirementsNone')

  return (
    <form
      className="flex flex-col gap-4"
      data-testid="invited-password-form"
      data-auth-ready={ready ? '1' : '0'}
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <ErrorSummary
        title={t('people.club.password.errors.summary')}
        problems={problems}
        data-testid="invited-password-problems"
      />
      <div className="bg-card refresh:rounded-card refresh:border-transparent refresh:p-5 flex flex-col gap-4 rounded-lg border p-4">
        <RequiredNote text={t('foundation.forms.requiredNote')} />
        <SetupPasswordField
          field="password"
          label={t('people.club.password.new')}
          value={values.password}
          onChange={change('password')}
          busy={busy}
          minLength={policy.minLength}
          problems={problems}
          message={messageOf('password')}
          hint={hint}
        />
        <SetupPasswordField
          field="confirmPassword"
          label={t('people.club.password.repeat')}
          value={values.confirmPassword}
          onChange={change('confirmPassword')}
          busy={busy}
          minLength={policy.minLength}
          problems={problems}
          message={messageOf('confirmPassword')}
        />
      </div>
      {generalProblem ? (
        <Alert style="light" status="error" data-testid="invited-password-problem">
          <p>{generalProblem}</p>
        </Alert>
      ) : null}
      <Button
        type="submit"
        className="refresh:h-auto refresh:min-h-12 refresh:font-heading refresh:text-lg refresh:font-bold refresh:whitespace-normal min-h-11 w-full"
        disabled={busy || !ready}
        aria-busy={busy}
        data-testid="invited-password-save"
      >
        {busy ? t('people.invitedPassword.saving', 'Saving…') : t('people.invitedPassword.save', 'Set password')}
      </Button>
    </form>
  )
}

function order(field: PasswordChangeProblem['field']): number {
  return FIELD_ORDER.indexOf(field === 'currentPassword' ? null : field)
}

function SetupPasswordField({
  field,
  label,
  value,
  onChange,
  busy,
  minLength,
  problems,
  message,
  hint,
}: {
  field: SetupField
  label: string
  value: string
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void
  busy: boolean
  minLength: number
  problems: readonly FieldProblem[]
  message: string | null
  hint?: string
}) {
  const t = useT()
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={field} className="refresh:text-base refresh:font-bold">
        {label}
        <RequiredMark srLabel={t('foundation.forms.required')} />
      </Label>
      <PasswordInput
        id={field}
        name={field}
        autoComplete="new-password"
        className="refresh:h-13 min-h-11"
        inputClassName="refresh:text-base"
        minLength={minLength}
        value={value}
        disabled={busy}
        onChange={onChange}
        aria-required="true"
        {...fieldProblemProps(problems, field, hint ? HINT_ID : undefined)}
      />
      {hint ? (
        <p id={HINT_ID} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
      <FieldErrorMessage fieldId={field} message={message} data-testid={`invited-password-${field}-error`} />
    </div>
  )
}
