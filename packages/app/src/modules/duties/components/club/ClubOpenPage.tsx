'use client'
// `/club/duties/open` — "Do obsadzenia" (volunteer duty spec S-D2, REQ-VD13, J-VD04, Q-VD09; phase 3, #1128): the open
// slots of the coming 14 days on the sessions the caller manages that still have free places or a volunteer asking for
// a swap, grouped by session, earliest first. Per slot **Ask for help** (to the eligible people not on it; disabled with
// the time of the next one for 6 hours) and, for a coordinator of the section, **Show phones** (on the click only: it
// writes the action log); per session **Copy text for the group chat** — names, windows and free places, never a
// person (D09). Phase 4 (REQ-VD14, #1129): **Assign** picks an eligible person for a slot with free places, who must
// accept; the slot shows how many assignments wait for an answer. The page checks `duties.manage` and the club switch
// before its first duties read. Phone first.
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { calendarDateInZone } from '@vereino/core'
import {
  FEATURE_CHECK_RETRIES,
  MemberSkeleton,
  StatusTag,
  formatClockTime,
  formatDayHeading,
  formatTimeRange,
  useClubVocabularyT,
} from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { buildShareText, type ShareSlot } from '../../lib/share-text'
import {
  DUTIES_FEATURE_QUERY_KEY,
  DUTIES_HREF,
  DUTIES_MANAGE_FEATURE,
  DUTIES_OPEN_QUERY_KEY,
  DUTIES_STATUS_QUERY_KEY,
  dutiesEnabled,
  fetchContacts,
  fetchOpenSlots,
  holdsFeature,
  requestHelp,
  sessionDutiesHref,
  type UnfilledSlot,
} from '../duties-client'
import { AssignSheet } from '../AssignSheet'
import { CARD_CLASS, ContactsBlock, type ContactsState } from '../slot-parts'
import { DutiesClubFrame } from './DutiesClubFrame'

type SessionGroup = {
  /** The session's id, or for the slots on a club event as a whole the event's: they get their own heading. */
  key: string
  occurrenceId: string
  /** Set for the card of a club event as a whole: its link goes to the first planned part's session page. */
  clubEventId: string | null
  sessionStartAt: string
  activityName: string | null
  placeLabel: string | null
  slots: UnfilledSlot[]
}

function bySession(items: readonly UnfilledSlot[]): SessionGroup[] {
  const groups = new Map<string, SessionGroup>()
  for (const slot of items) {
    const key = slot.clubEventId ?? slot.occurrenceId
    const group = groups.get(key) ?? {
      key,
      occurrenceId: slot.occurrenceId,
      clubEventId: slot.clubEventId,
      sessionStartAt: slot.sessionStartAt,
      activityName: slot.activityName,
      placeLabel: slot.placeLabel,
      slots: [],
    }
    group.slots.push(slot)
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => a.sessionStartAt.localeCompare(b.sessionStartAt))
}

type Problem = { text: string } | null

function OpenDuties({ timeZone }: { timeZone: string }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const queryClient = useQueryClient()
  const granted = useQuery({
    queryKey: [DUTIES_FEATURE_QUERY_KEY, DUTIES_MANAGE_FEATURE],
    queryFn: () => holdsFeature(DUTIES_MANAGE_FEATURE),
    retry: FEATURE_CHECK_RETRIES,
  })
  const enabled = useQuery({
    queryKey: [DUTIES_STATUS_QUERY_KEY],
    queryFn: dutiesEnabled,
    enabled: granted.data === true,
    retry: false,
  })
  const open = useQuery({
    queryKey: [DUTIES_OPEN_QUERY_KEY],
    queryFn: fetchOpenSlots,
    enabled: granted.data === true && enabled.data === true,
    retry: false,
  })
  const [busy, setBusy] = React.useState<string | null>(null)
  const [announcement, setAnnouncement] = React.useState('')
  const [problems, setProblems] = React.useState<Record<string, Problem>>({})
  const [contacts, setContacts] = React.useState<Record<string, ContactsState>>({})
  const [share, setShare] = React.useState<string | null>(null)
  const [assignFor, setAssignFor] = React.useState<UnfilledSlot | null>(null)

  if (granted.isLoading || enabled.isLoading || (open.isLoading && enabled.data === true)) {
    return <MemberSkeleton shape="rows" label={t('duties.club.loading')} />
  }
  if (granted.data !== true) {
    return (
      <p className="text-muted-foreground max-w-prose text-sm" data-testid="duties-open-denied">
        {t('duties.open.denied')}
      </p>
    )
  }
  if (enabled.data !== true) {
    return (
      <p className="text-muted-foreground max-w-prose text-sm" data-testid="duties-page-off">
        {t('duties.my.off')}
      </p>
    )
  }
  if (open.isError || !open.data) {
    return (
      <section className={CARD_CLASS} data-testid="duties-open-error">
        <p className="text-sm">{t('duties.club.error')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void open.refetch()}>
          {t('duties.club.retry')}
        </Button>
      </section>
    )
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: [DUTIES_OPEN_QUERY_KEY] })
  const clock = (iso: string) => formatClockTime(new Date(iso), locale, timeZone)

  const askForHelp = async (slot: UnfilledSlot) => {
    setBusy(slot.slotId)
    setProblems((current) => ({ ...current, [slot.slotId]: null }))
    try {
      const outcome = await requestHelp(slot.slotId)
      if (outcome.ok) {
        setAnnouncement(t('duties.open.helpSent', { duty: slot.name, count: outcome.recipientCount }))
      } else if (outcome.code === 'duties_help_too_soon' && outcome.nextAt) {
        setProblems((current) => ({
          ...current,
          [slot.slotId]: { text: t('duties.open.helpTooSoon', { time: clock(outcome.nextAt as string) }) },
        }))
      } else {
        setProblems((current) => ({
          ...current,
          [slot.slotId]: { text: outcome.message ?? t('duties.club.writeError') },
        }))
      }
    } finally {
      setBusy(null)
      await refresh()
    }
  }

  const showPhones = async (slot: UnfilledSlot) => {
    setContacts((current) => ({ ...current, [slot.slotId]: { status: 'loading' } }))
    try {
      const items = await fetchContacts(slot.slotId)
      setContacts((current) => ({
        ...current,
        [slot.slotId]: items ? { status: 'ok', items } : { status: 'error' },
      }))
    } catch {
      setContacts((current) => ({ ...current, [slot.slotId]: { status: 'error' } }))
    }
  }

  const shareTextOf = (group: SessionGroup): string | null => {
    const start = new Date(group.sessionStartAt)
    const date = `${formatDayHeading(calendarDateInZone(start, timeZone), locale)} ${clock(group.sessionStartAt)}`
    const link = `${window.location.origin}${sessionDutiesHref(group.occurrenceId)}`
    return buildShareText(group.slots, {
      heading: t('duties.open.share.heading', { activity: group.activityName ?? t('duties.my.session'), date }),
      slot: (slot: ShareSlot) =>
        t('duties.open.share.slot', {
          name: slot.name,
          from: clock(slot.startsAt),
          to: clock(slot.endsAt),
          free: slot.free,
        }),
      footer: t('duties.open.share.footer', { link }),
    })
  }

  const groups = bySession(open.data.items)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('duties.open.title')}</h1>
        <Link
          href={DUTIES_HREF}
          className="text-primary inline-flex min-h-11 items-center underline underline-offset-2"
        >
          {t('duties.my.title')}
        </Link>
      </div>
      <p className="text-muted-foreground max-w-prose text-sm">{t('duties.open.lead')}</p>
      <p className="sr-only" aria-live="polite" data-testid="duties-open-live">
        {announcement}
      </p>
      {groups.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="duties-open-all-filled">
          {t('duties.open.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-4" aria-label={t('duties.open.title')}>
          {groups.map((group) => {
            const headingId = `duties-open-session-${group.key}`
            const start = new Date(group.sessionStartAt)
            const text = shareTextOf(group)
            return (
              <li
                key={group.key}
                className="flex flex-col gap-2"
                data-testid="duties-open-session"
                data-occurrence-id={group.occurrenceId}
                data-club-event-id={group.clubEventId ?? undefined}
                aria-labelledby={headingId}
              >
                <h2 id={headingId} className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold">
                  <span>{formatDayHeading(calendarDateInZone(start, timeZone), locale)}</span>
                  <Link
                    href={sessionDutiesHref(group.occurrenceId)}
                    className="text-primary inline-flex min-h-11 items-center underline underline-offset-2"
                  >
                    {[group.activityName, group.placeLabel].filter(Boolean).join(' · ') || t('duties.my.session')}
                  </Link>
                </h2>
                {text ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 self-start"
                    data-testid="duties-open-share"
                    aria-describedby={headingId}
                    onClick={() => {
                      setShare(text)
                    }}
                  >
                    {t('duties.open.share.action')}
                  </Button>
                ) : null}
                <ul className="flex flex-col gap-2" aria-labelledby={headingId}>
                  {group.slots.map((slot) => {
                    const titleId = `duties-open-slot-${slot.slotId}`
                    const waitUntil = slot.nextHelpRequestAt
                    return (
                      <li
                        key={slot.slotId}
                        className={CARD_CLASS}
                        data-testid="duties-unfilled-slot"
                        data-slot-id={slot.slotId}
                        aria-labelledby={titleId}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="flex flex-wrap items-baseline gap-x-2">
                            <span id={titleId} className="font-medium">
                              {slot.name}
                            </span>
                            <span className="text-muted-foreground text-sm tabular-nums">
                              {formatTimeRange(new Date(slot.startsAt), new Date(slot.endsAt), locale, timeZone)}
                            </span>
                          </p>
                          <div className="flex flex-wrap gap-1">
                            {slot.free > 0 ? (
                              <StatusTag status="success">
                                {t('duties.open.free', { free: slot.free, capacity: slot.capacity })}
                              </StatusTag>
                            ) : null}
                            {slot.swapRequested > 0 ? (
                              <StatusTag status="warning">
                                {t('duties.open.swapRequested', { count: slot.swapRequested })}
                              </StatusTag>
                            ) : null}
                            {slot.assignmentsWaiting > 0 ? (
                              <span data-testid="duties-open-assignments-waiting">
                                <StatusTag status="warning">
                                  {t('duties.open.assignmentsWaiting', { count: slot.assignmentsWaiting })}
                                </StatusTag>
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {slot.free > 0 ? (
                            <Button
                              type="button"
                              className="min-h-11"
                              data-testid="duties-help-request"
                              aria-describedby={titleId}
                              disabled={busy !== null || waitUntil !== null}
                              onClick={() => void askForHelp(slot)}
                            >
                              {t('duties.open.help')}
                            </Button>
                          ) : null}
                          {slot.free > 0 ? (
                            <Button
                              type="button"
                              variant="outline"
                              className="min-h-11"
                              data-testid="duties-assign"
                              aria-describedby={titleId}
                              disabled={busy !== null}
                              onClick={() => {
                                setAssignFor(slot)
                              }}
                            >
                              {t('duties.assign.open')}
                            </Button>
                          ) : null}
                        </div>
                        {waitUntil ? (
                          <p className="text-muted-foreground text-sm" data-testid="duties-help-wait">
                            {t('duties.open.helpWait', { time: clock(waitUntil) })}
                          </p>
                        ) : null}
                        {slot.canCoordinate && slot.capacity - slot.free > 0 ? (
                          <ContactsBlock
                            state={contacts[slot.slotId]}
                            onShow={() => void showPhones(slot)}
                            describedBy={titleId}
                          />
                        ) : null}
                        {problems[slot.slotId] ? (
                          <p className="text-destructive text-sm" role="alert" data-testid="duties-slot-problem">
                            {problems[slot.slotId]?.text}
                          </p>
                        ) : null}
                      </li>
                    )
                  })}
                </ul>
              </li>
            )
          })}
        </ul>
      )}
      {assignFor ? (
        <AssignSheet
          slotId={assignFor.slotId}
          slotName={assignFor.name}
          onClose={() => {
            setAssignFor(null)
          }}
          onAssigned={async (message) => {
            setAssignFor(null)
            setAnnouncement(message)
            await refresh()
          }}
        />
      ) : null}
      <ShareDialog
        key={share ?? 'closed'}
        text={share}
        onClose={() => {
          setShare(null)
        }}
        onCopied={() => {
          setAnnouncement(t('duties.open.share.copied'))
        }}
      />
    </div>
  )
}

/** The share text in a read-only field with **Copy**; the field stays selectable when the clipboard is refused. */
function ShareDialog({ text, onClose, onCopied }: { text: string | null; onClose: () => void; onCopied: () => void }) {
  const t = useClubVocabularyT(useT(), apiCall)
  // The page remounts the dialog for each text (`key`), so "Copied." never carries over to another session's text.
  const [copied, setCopied] = React.useState(false)
  return (
    <Dialog
      open={text !== null}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent closeAriaLabel={t('duties.club.close')} data-testid="duties-share-dialog">
        <DialogHeader>
          <DialogTitle>{t('duties.open.share.title')}</DialogTitle>
          <DialogDescription>{t('duties.open.share.description')}</DialogDescription>
        </DialogHeader>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">{t('duties.open.share.label')}</span>
          <textarea
            readOnly
            rows={6}
            value={text ?? ''}
            className="border-input bg-background w-full rounded-md border p-2 text-sm"
            data-testid="duties-share-text"
            onFocus={(event) => {
              event.currentTarget.select()
            }}
          />
        </label>
        {copied ? (
          <p className="text-sm" role="status">
            {t('duties.open.share.copied')}
          </p>
        ) : null}
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
            {t('duties.club.close')}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            data-testid="duties-share-copy"
            onClick={() => {
              if (!text) return
              void navigator.clipboard
                ?.writeText(text)
                .then(() => {
                  setCopied(true)
                  onCopied()
                })
                .catch(() => undefined)
            }}
          >
            {t('duties.open.share.copy')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function ClubOpenPage() {
  return <DutiesClubFrame>{(profile) => <OpenDuties timeZone={profile.club.timezone} />}</DutiesClubFrame>
}
