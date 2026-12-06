'use client'
// The club finder on the instance's own address (Google Play spec REQ-GP02, DD-GP02, J-GP01; #1191): a person types the
// label of their club's address and goes to that club's sign-in page, or reopens the last club found on this device.
// The last club is stored only after a successful lookup and is looked up again before each use, so a value nobody
// but the finder wrote is dropped. Inside the store app the target carries the one-time TWA parameter, and an app launch
// with a last club opens it at once (J-GP01 step 4). `next` is already guarded by the server (`finderNextPath`).
import * as React from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import {
  ACCOUNT_DELETION_PATH,
  LAST_CLUB_STORAGE_KEY,
  VEREINO_PRIVACY_PATH,
  clubLabel,
  finderTarget,
  isTwaLaunchReferrer,
  lastClubLabel,
} from '../lib/store-app'
import { readTwaFlag } from './twa-flag'

type Problem = 'invalid' | 'not_found' | 'rate_limited' | 'error'

type Lookup = { ok: true; origin: string } | { ok: false; problem: Problem }

const LABEL_ID = 'club-finder-label'
const HINT_ID = 'club-finder-hint'
const PROBLEM_ID = 'club-finder-problem'

async function lookUp(label: string): Promise<Lookup> {
  try {
    const response = await fetch(`/api/club_core/club-finder?label=${encodeURIComponent(label)}`, {
      headers: { Accept: 'application/json' },
      credentials: 'omit',
    })
    if (response.status === 200) {
      const body = (await response.json()) as { origin?: unknown }
      if (typeof body.origin === 'string') return { ok: true, origin: body.origin }
      return { ok: false, problem: 'error' }
    }
    if (response.status === 400) return { ok: false, problem: 'invalid' }
    if (response.status === 404) return { ok: false, problem: 'not_found' }
    if (response.status === 429) return { ok: false, problem: 'rate_limited' }
    return { ok: false, problem: 'error' }
  } catch {
    return { ok: false, problem: 'error' }
  }
}

function readLastOrigin(): string | null {
  try {
    return window.localStorage.getItem(LAST_CLUB_STORAGE_KEY)
  } catch {
    return null
  }
}

const lastClubListeners = new Set<() => void>()

function subscribeLastClub(listener: () => void): () => void {
  lastClubListeners.add(listener)
  return () => {
    lastClubListeners.delete(listener)
  }
}

function writeLastOrigin(origin: string | null): void {
  try {
    if (origin) window.localStorage.setItem(LAST_CLUB_STORAGE_KEY, origin)
    else window.localStorage.removeItem(LAST_CLUB_STORAGE_KEY)
  } catch {
    // Without storage the finder simply shows no last club.
  }
  for (const listener of lastClubListeners) listener()
}

export function ClubFinder({ domain, next }: { domain: string; next: string | null }) {
  const t = useT()
  const [label, setLabel] = React.useState('')
  const [problem, setProblem] = React.useState<Problem | null>(null)
  const [pending, setPending] = React.useState<'typed' | 'last' | null>(null)
  const lastLabel = React.useSyncExternalStore(
    subscribeLastClub,
    () => lastClubLabel(readLastOrigin(), domain),
    () => null,
  )
  const inputRef = React.useRef<HTMLInputElement>(null)

  const open = React.useCallback(
    (origin: string, found: string, fallback: string) => {
      writeLastOrigin(origin)
      const twa = readTwaFlag() || isTwaLaunchReferrer(document.referrer)
      window.location.assign(finderTarget({ origin, label: found, next, fallback, twa }))
    },
    [next],
  )

  /** Opens the last club after its lookup confirmed it, or forgets a club that is gone or a tampered value. */
  const settleLast = React.useCallback(
    (found: string, result: Lookup) => {
      if (result.ok && lastClubLabel(result.origin, domain) === found) {
        open(result.origin, found, '/club')
        return
      }
      setPending(null)
      if (!result.ok && (result.problem === 'rate_limited' || result.problem === 'error')) {
        setProblem(result.problem)
        return
      }
      writeLastOrigin(null)
      setProblem('not_found')
    },
    [domain, open],
  )

  async function openLast(found: string) {
    setPending('last')
    setProblem(null)
    settleLast(found, await lookUp(found))
  }

  React.useEffect(() => {
    inputRef.current?.focus()
    const stored = readLastOrigin()
    const found = lastClubLabel(stored, domain)
    // A value the finder did not write is dropped at once.
    if (stored !== null && found === null) writeLastOrigin(null)
    // The store app's launch reopens the last club at once (J-GP01 step 4); a visit from a club's "Another club?" link
    // or a browser shows the button instead.
    if (!found || !isTwaLaunchReferrer(document.referrer)) return
    let cancelled = false
    void lookUp(found).then((result) => {
      if (!cancelled) settleLast(found, result)
    })
    return () => {
      cancelled = true
    }
  }, [domain, settleLast])

  async function submit(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const found = clubLabel(label)
    if (!found) {
      setProblem('invalid')
      inputRef.current?.focus()
      return
    }
    setPending('typed')
    setProblem(null)
    const result = await lookUp(found)
    if (result.ok) {
      open(result.origin, found, '/login')
      return
    }
    setPending(null)
    setProblem(result.problem)
    inputRef.current?.focus()
  }

  const problemText = problem ? t(`club_core.finder.problem.${problem}`) : ''

  return (
    <main className="bg-background text-foreground flex min-h-svh flex-col items-center justify-center px-4 py-12">
      <div className="flex w-full max-w-md flex-col gap-6" data-testid="club-finder">
        <div className="flex flex-col items-center gap-4 text-center">
          <Image src="/vereino-mark.svg" alt="" width={56} height={56} className="size-14" priority />
          <h1 className="text-2xl font-semibold">{t('club_core.finder.title')}</h1>
        </div>
        <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)} noValidate>
          <Label htmlFor={LABEL_ID}>{t('club_core.finder.label')}</Label>
          <div className="flex items-center gap-2">
            <Input
              ref={inputRef}
              id={LABEL_ID}
              name="label"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              inputMode="url"
              maxLength={63}
              value={label}
              onChange={(event) => {
                setLabel(event.target.value)
                if (problem === 'invalid' || problem === 'not_found') setProblem(null)
              }}
              aria-describedby={problem ? `${HINT_ID} ${PROBLEM_ID}` : HINT_ID}
              aria-invalid={problem === 'invalid' || problem === 'not_found' ? true : undefined}
              placeholder={t('club_core.finder.placeholder')}
              className="min-w-0 flex-1"
              data-testid="club-finder-label"
            />
            <span className="text-muted-foreground shrink-0 text-sm" data-testid="club-finder-domain">
              .{domain}
            </span>
          </div>
          <p id={HINT_ID} className="text-muted-foreground text-sm">
            {t('club_core.finder.hint')}
          </p>
          <p
            id={PROBLEM_ID}
            aria-live="polite"
            className="text-destructive min-h-5 text-sm"
            data-testid="club-finder-problem"
            data-problem={problem ?? undefined}
          >
            {problemText}
          </p>
          <Button type="submit" className="w-full" disabled={pending !== null} data-testid="club-finder-submit">
            {pending === 'typed' ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            {t('club_core.finder.submit')}
          </Button>
        </form>
        {lastLabel ? (
          <div className="flex flex-col gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              className="h-auto w-full justify-between gap-2 py-2 whitespace-normal"
              disabled={pending !== null}
              onClick={() => void openLast(lastLabel)}
              data-testid="club-finder-last"
            >
              <span className="min-w-0 text-left break-all">
                {t('club_core.finder.lastClub', { address: `${lastLabel}.${domain}` })}
              </span>
              {pending === 'last' ? (
                <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
              ) : (
                <span aria-hidden>→</span>
              )}
            </Button>
          </div>
        ) : null}
        <nav
          aria-label={t('club_core.finder.linksLabel')}
          className="text-muted-foreground flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm"
        >
          <Link
            href={VEREINO_PRIVACY_PATH}
            className="text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
            data-testid="club-finder-privacy"
          >
            {t('club_core.finder.privacy')}
          </Link>
          <Link
            href={ACCOUNT_DELETION_PATH}
            className="text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
            data-testid="club-finder-account-deletion"
          >
            {t('club_core.finder.accountDeletion')}
          </Link>
        </nav>
      </div>
    </main>
  )
}
