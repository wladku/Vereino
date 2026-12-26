'use client'
// "Calendar on your phone" on `/club/profile` (calendar subscription feed spec *UI* → `/club/profile` section, J-CF01,
// J-CF03, J-CF04; REQ-CF01, REQ-CF03, REQ-CF05, REQ-CF06; phase 1 #1827, phase 2 #1852), on `people`'s spot `vereino:club:profile:sections`. Off: what
// the calendar will show, the perspectives the member holds (the coached groups only with `activities.coach`, never
// ticked by default) and the two content options, and "Turn on". On: the
// address once after turning on or reissuing ("Add to iPhone or Outlook", "Add to Google Calendar", "Copy link"), when
// the link was made and when the calendar last fetched it, the options with Save (409 → reload and say so), Reissue and
// Turn off (both confirmed first). The section renders nothing while the instance switch is off, and nothing for a
// member who holds no perspective and has no feed.
import * as React from 'react'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FIELD_GROUP_ATTRIBUTE,
  FieldErrorMessage,
  MemberSkeleton,
  MemberSwitchField,
  Notice,
  fieldProblemProps,
  focusFirstProblem,
  useVocabularyT,
  type FieldProblem,
} from '@vereino/ui'
import { defaultPerspectives, usablePerspectives } from '../../lib/calendar-feed'
import {
  CALENDAR_FEED_SECTION_ID,
  createCalendarFeed,
  fetchCalendarFeed,
  reissueCalendarFeed,
  revokeCalendarFeed,
  updateCalendarFeed,
  type CalendarFeedState,
  type FeedOptions,
  type FeedPerspective,
  type FeedWriteFailure,
  type IssuedFeed,
} from './calendar-feed-client'

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: CalendarFeedState }

const PERSPECTIVES_FIELD = 'club-profile-calendar-feed-perspectives'
const HEADING_ID = 'club-profile-calendar-feed'
const ADDRESS_HEADING_ID = 'club-profile-calendar-feed-address-title'

function optionsOf(state: CalendarFeedState): FeedOptions {
  if (state.feed) {
    return {
      // A feed kept `coach` after the member lost `activities.coach`: the option is hidden and a save drops it.
      perspectives: usablePerspectives(state.feed.perspectives, state.available),
      showPlace: state.feed.showPlace,
      showFirstNames: state.feed.showFirstNames,
    }
  }
  return { perspectives: defaultPerspectives(state.available), showPlace: false, showFirstNames: false }
}

export function ProfileCalendarFeedSection() {
  // The coach option names the club's own word for a coach (section vocabulary, `__instruction`, `__classes`).
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [load, setLoad] = React.useState<Load>({ status: 'loading' })
  const [options, setOptions] = React.useState<FeedOptions | null>(null)
  const [issued, setIssued] = React.useState<IssuedFeed | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [message, setMessage] = React.useState<{ kind: 'info' | 'error'; text: string } | null>(null)
  const [problems, setProblems] = React.useState<FieldProblem[]>([])
  const [copied, setCopied] = React.useState(false)
  const sectionRef = React.useRef<HTMLElement | null>(null)
  const addressHeadingRef = React.useRef<HTMLHeadingElement | null>(null)

  const apply = React.useCallback((data: CalendarFeedState | null) => {
    if (!data) {
      setLoad({ status: 'error' })
      return
    }
    setLoad({ status: 'ready', data })
    setOptions(optionsOf(data))
  }, [])

  const reload = React.useCallback(async () => {
    apply(await fetchCalendarFeed())
  }, [apply])

  React.useEffect(() => {
    let alive = true
    void fetchCalendarFeed().then((data) => {
      if (alive) apply(data)
    })
    return () => {
      alive = false
    }
  }, [apply])

  React.useEffect(() => {
    if (issued) addressHeadingRef.current?.focus()
  }, [issued])

  if (load.status === 'ready') {
    const { available, feed } = load.data
    if (!available.enabled) return null
    if (!feed && !available.self && !available.wards && !available.coach) return null
  }

  const frame = (body: React.ReactNode) => (
    <section
      id={CALENDAR_FEED_SECTION_ID}
      ref={sectionRef}
      aria-labelledby={HEADING_ID}
      aria-busy={busy || load.status === 'loading'}
      className="bg-card flex scroll-mt-4 flex-col gap-3 rounded-lg border p-4"
      data-testid="club-profile-calendar-feed"
    >
      <h2 id={HEADING_ID} className="text-lg font-semibold">
        {t('activities.calendarFeed.title')}
      </h2>
      {body}
      {ConfirmDialogElement}
    </section>
  )

  if (load.status === 'loading') {
    return frame(<MemberSkeleton shape="rows" count={2} label={t('activities.calendarFeed.loading')} />)
  }
  if (load.status === 'error' || !options) {
    return frame(
      <div className="flex flex-col gap-2" data-testid="club-profile-calendar-feed-error">
        <p className="text-sm">{t('activities.calendarFeed.loadError')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void reload()}>
          {t('activities.calendarFeed.retry')}
        </Button>
      </div>,
    )
  }

  const { available, feed } = load.data
  const dateFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' })
  const formatDate = (value: string) => dateFormat.format(new Date(value.length === 10 ? `${value}T12:00:00Z` : value))

  const togglePerspective = (perspective: FeedPerspective, checked: boolean) => {
    const next = checked
      ? [...options.perspectives, perspective]
      : options.perspectives.filter((value) => value !== perspective)
    setOptions({ ...options, perspectives: next })
    if (next.length > 0) setProblems([])
  }

  const perspectivesProblem = (): FieldProblem[] =>
    options.perspectives.length === 0
      ? [{ fieldId: PERSPECTIVES_FIELD, message: t('activities.calendarFeed.errors.perspectives') }]
      : []

  const checkOptions = (): boolean => {
    const found = perspectivesProblem()
    setProblems(found)
    if (found.length > 0) {
      window.requestAnimationFrame(() => {
        focusFirstProblem(found)
      })
      return false
    }
    return true
  }

  const failed = async (result: FeedWriteFailure) => {
    if (result.reason === 'conflict' || result.reason === 'exists') {
      await reload()
      setIssued(null)
      setMessage({ kind: 'error', text: t('activities.calendarFeed.errors.conflict') })
      return
    }
    if (result.reason === 'forbidden') {
      // The member lost a perspective's feature (`coach`) while the page was open: reload, which drops the option.
      await reload()
      setMessage({ kind: 'error', text: t('activities.calendarFeed.errors.accessChanged') })
      return
    }
    if (result.reason === 'perspectives') {
      setProblems([{ fieldId: PERSPECTIVES_FIELD, message: t('activities.calendarFeed.errors.perspectives') }])
      return
    }
    setMessage({ kind: 'error', text: t('activities.calendarFeed.errors.save') })
  }

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setMessage(null)
    setCopied(false)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }

  const turnOn = () =>
    run(async () => {
      if (!checkOptions()) return
      const result = await createCalendarFeed(options, locale)
      if (!result.ok) return failed(result)
      setIssued(result.issued)
      setLoad({ status: 'ready', data: { available, feed: result.issued.feed } })
    })

  const save = () =>
    run(async () => {
      if (!feed || !checkOptions()) return
      const result = await updateCalendarFeed(options, locale, feed.updatedAt)
      if (!result.ok) return failed(result)
      setLoad({ status: 'ready', data: { available, feed: result.feed } })
      setMessage({ kind: 'info', text: t('activities.calendarFeed.saved') })
    })

  const reissue = async () => {
    if (!feed) return
    const confirmed = await confirm({
      title: t('activities.calendarFeed.reissue.title'),
      text: t('activities.calendarFeed.reissue.text'),
      confirmText: t('activities.calendarFeed.actions.reissue'),
      cancelText: t('activities.calendarFeed.actions.cancel'),
    })
    if (!confirmed) return
    await run(async () => {
      const result = await reissueCalendarFeed(feed.updatedAt)
      if (!result.ok) return failed(result)
      setIssued(result.issued)
      setLoad({ status: 'ready', data: { available, feed: result.issued.feed } })
    })
  }

  const turnOff = async () => {
    if (!feed) return
    const confirmed = await confirm({
      title: t('activities.calendarFeed.turnOff.title'),
      text: t('activities.calendarFeed.turnOff.text'),
      confirmText: t('activities.calendarFeed.actions.turnOff'),
      cancelText: t('activities.calendarFeed.actions.cancel'),
      variant: 'destructive',
    })
    if (!confirmed) return
    await run(async () => {
      const result = await revokeCalendarFeed(feed.updatedAt)
      if (!result.ok) return failed(result)
      setIssued(null)
      const data = { available, feed: null }
      setLoad({ status: 'ready', data })
      setOptions(optionsOf(data))
      setMessage({ kind: 'info', text: t('activities.calendarFeed.turnedOff') })
    })
  }

  const copy = async () => {
    if (!issued) return
    try {
      await navigator.clipboard.writeText(issued.address)
      setCopied(true)
    } catch {
      setMessage({ kind: 'error', text: t('activities.calendarFeed.errors.copy') })
    }
  }

  const perspectiveProblem = problems.find((problem) => problem.fieldId === PERSPECTIVES_FIELD)
  const settings = (
    <div className="flex flex-col gap-3">
      {problems.length > 0 ? (
        <ErrorSummary
          title={t('activities.calendarFeed.errors.summary')}
          problems={problems}
          data-testid="club-profile-calendar-feed-problems"
        />
      ) : null}
      <fieldset
        id={PERSPECTIVES_FIELD}
        tabIndex={-1}
        {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}
        {...fieldProblemProps(problems, PERSPECTIVES_FIELD)}
        className="flex flex-col gap-2"
        data-testid="club-profile-calendar-feed-perspectives"
      >
        <legend className="mb-1 text-base font-semibold">{t('activities.calendarFeed.showTitle')}</legend>
        {available.wards || options.perspectives.includes('wards') ? (
          <MemberSwitchField
            id="club-profile-calendar-feed-wards"
            label={t('activities.calendarFeed.perspectives.wards')}
            checked={options.perspectives.includes('wards')}
            disabled={busy}
            onCheckedChange={(checked) => {
              togglePerspective('wards', checked)
            }}
          />
        ) : null}
        {available.self || options.perspectives.includes('self') ? (
          <MemberSwitchField
            id="club-profile-calendar-feed-self"
            label={t('activities.calendarFeed.perspectives.self')}
            checked={options.perspectives.includes('self')}
            disabled={busy}
            onCheckedChange={(checked) => {
              togglePerspective('self', checked)
            }}
          />
        ) : null}
        {available.coach ? (
          <MemberSwitchField
            id="club-profile-calendar-feed-coach"
            label={t('activities.calendarFeed.perspectives.coach')}
            description={t('activities.calendarFeed.perspectives.coachHint')}
            checked={options.perspectives.includes('coach')}
            disabled={busy}
            onCheckedChange={(checked) => {
              togglePerspective('coach', checked)
            }}
          />
        ) : null}
        {perspectiveProblem ? (
          <FieldErrorMessage fieldId={PERSPECTIVES_FIELD} message={perspectiveProblem.message} />
        ) : null}
      </fieldset>
      <MemberSwitchField
        id="club-profile-calendar-feed-place"
        label={t('activities.calendarFeed.options.place')}
        description={t('activities.calendarFeed.options.placeHint')}
        checked={options.showPlace}
        disabled={busy}
        onCheckedChange={(checked) => {
          setOptions({ ...options, showPlace: checked })
        }}
      />
      {available.wards || options.showFirstNames ? (
        <MemberSwitchField
          id="club-profile-calendar-feed-names"
          label={t('activities.calendarFeed.options.firstNames')}
          description={t('activities.calendarFeed.options.firstNamesHint')}
          checked={options.showFirstNames}
          disabled={busy}
          onCheckedChange={(checked) => {
            setOptions({ ...options, showFirstNames: checked })
          }}
        />
      ) : null}
    </div>
  )

  const notice = message ? (
    <p
      role={message.kind === 'error' ? 'alert' : 'status'}
      className={message.kind === 'error' ? 'text-destructive text-sm' : 'text-sm'}
      data-testid="club-profile-calendar-feed-message"
    >
      {message.text}
    </p>
  ) : null

  if (!feed) {
    return frame(
      <div className="flex flex-col gap-4" data-testid="club-profile-calendar-feed-off">
        <p className="text-sm">{t('activities.calendarFeed.intro')}</p>
        <p className="text-muted-foreground text-sm" data-testid="club-profile-calendar-feed-password-note">
          {t('activities.calendarFeed.passwordNote')}
        </p>
        {settings}
        {notice}
        <Button
          type="button"
          className="min-h-11 w-full sm:w-auto sm:self-start"
          disabled={busy}
          onClick={() => void turnOn()}
          data-testid="club-profile-calendar-feed-turn-on"
        >
          {t('activities.calendarFeed.actions.turnOn')}
        </Button>
      </div>,
    )
  }

  return frame(
    <div className="flex flex-col gap-4" data-testid="club-profile-calendar-feed-on">
      {issued ? (
        <div className="flex flex-col gap-2" data-testid="club-profile-calendar-feed-issued">
          <h3
            id={ADDRESS_HEADING_ID}
            ref={addressHeadingRef}
            tabIndex={-1}
            className="text-base font-semibold focus-visible:outline-none"
          >
            {t('activities.calendarFeed.addressTitle')}
          </h3>
          <p className="text-muted-foreground text-sm">{t('activities.calendarFeed.addressOnce')}</p>
          <a
            href={issued.webcalAddress}
            className="bg-primary text-primary-foreground focus-visible:ring-ring inline-flex min-h-11 w-full items-center justify-center rounded-md px-4 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
            data-testid="club-profile-calendar-feed-webcal"
          >
            {t('activities.calendarFeed.actions.addApple')}
          </a>
          <a
            href={issued.googleAddress}
            target="_blank"
            rel="noopener noreferrer"
            className="bg-card focus-visible:ring-ring inline-flex min-h-11 w-full items-center justify-center rounded-md border px-4 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
            data-testid="club-profile-calendar-feed-google"
          >
            {t('activities.calendarFeed.actions.addGoogle')}
          </a>
          <label className="flex flex-col gap-1 text-sm" htmlFor="club-profile-calendar-feed-address">
            <span className="font-medium">{t('activities.calendarFeed.addressLabel')}</span>
            <input
              id="club-profile-calendar-feed-address"
              readOnly
              value={issued.address}
              className="bg-muted w-full rounded-md border px-3 py-2 font-mono text-xs"
              data-testid="club-profile-calendar-feed-address"
              onFocus={(event) => {
                event.currentTarget.select()
              }}
            />
          </label>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto sm:self-start"
            onClick={() => void copy()}
            data-testid="club-profile-calendar-feed-copy"
          >
            {t('activities.calendarFeed.actions.copy')}
          </Button>
          <p role="status" aria-live="polite" className="text-sm" data-testid="club-profile-calendar-feed-copied">
            {copied ? t('activities.calendarFeed.copied') : ''}
          </p>
        </div>
      ) : null}
      <dl className="flex flex-col gap-1 text-sm">
        <div className="flex flex-wrap gap-1">
          <dt className="text-muted-foreground">{t('activities.calendarFeed.activeSince')}</dt>
          <dd data-testid="club-profile-calendar-feed-since">{formatDate(feed.createdAt)}</dd>
        </div>
        <div className="flex flex-wrap gap-1">
          <dt className="text-muted-foreground">{t('activities.calendarFeed.lastRead')}</dt>
          <dd data-testid="club-profile-calendar-feed-last-read">
            {feed.lastReadOn ? formatDate(feed.lastReadOn) : t('activities.calendarFeed.lastReadNever')}
          </dd>
        </div>
        <div className="flex flex-wrap gap-1">
          <dt className="text-muted-foreground">{t('activities.calendarFeed.endsOn')}</dt>
          <dd>{formatDate(feed.expiresAt)}</dd>
        </div>
      </dl>
      <Notice>{t('activities.calendarFeed.refreshNote')}</Notice>
      <p className="text-muted-foreground text-sm" data-testid="club-profile-calendar-feed-password-note">
        {t('activities.calendarFeed.passwordNote')}
      </p>
      {settings}
      {notice}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          type="button"
          className="min-h-11"
          disabled={busy}
          onClick={() => void save()}
          data-testid="club-profile-calendar-feed-save"
        >
          {t('activities.calendarFeed.actions.save')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={() => void reissue()}
          data-testid="club-profile-calendar-feed-reissue"
        >
          {t('activities.calendarFeed.actions.reissue')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={() => void turnOff()}
          data-testid="club-profile-calendar-feed-turn-off"
        >
          {t('activities.calendarFeed.actions.turnOff')}
        </Button>
      </div>
    </div>,
  )
}
