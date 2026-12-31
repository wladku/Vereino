// The member calendar list (foundation II DD-G08, P-23; REQ-G06; E06-S18): a legend of the sections present, then one
// section per club-zone day, one card per item with its time range, status badge, section marker (a coloured dot and
// the section's name — never colour alone), title, place, group, coach, badges and actions. Tailwind on the platform's
// tokens, a single column at 375 px; the module decides what an action id means and passes the labels, the link
// component and the empty state's action. New app style (spec M-03, phase 2; #2163), in `refresh:` classes only: more
// space between days, the day heading and the start time in the display face, the empty state on a card, and — when the
// module renders them (`renderItemPersons`) — a guardian's child markers in place of the plain list of names.
import { calendarSections, type CalendarDay, type CalendarItem } from '@vereino/core'
import type * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import { ChartLegend, ChartLegendDot, type ChartLegendColor } from '@open-mercato/ui/primitives/chart-legend'
import { StatusTag } from '#tsx/status/status-tag'
import {
  actionButtonVariant,
  badgeVariant,
  calendarItemTone,
  calendarStatusLabel,
  calendarTitleClassName,
  formatClockTime,
  formatDayHeading,
  formatTimeRange,
  sectionMarkerColors,
} from '#src/member/calendar-format'
import type { MemberLinkProps } from '#tsx/member/member-shell'

export type CalendarListLabels = {
  empty: string
  done: string
  cancelled: string
  /** The accessible name of the section legend; without it no legend renders. */
  sections?: string
  /** The word before the coach's name ("Coach"); without it the name stands alone. */
  coach?: string
  /** The word before the gathering time ("Gathering"); without it the time stands alone. */
  gathering?: string
  /** The text of a place's map link ("map"); without it no map link renders. */
  map?: string
}

export type CalendarListProps = {
  days: readonly CalendarDay[]
  locale: string
  timeZone: string
  labels: CalendarListLabels
  Link?: React.ComponentType<MemberLinkProps>
  onAction?: (itemId: string, actionId: string) => void
  busyItemId?: string | null
  /** Shown under the empty message (for example "Next week"). */
  emptyAction?: React.ReactNode
  /**
   * Extra content of one card under its badges, e.g. an injection spot of another module (parent lifts spec, the row
   * badge "Without a lift: N"; #923); nothing renders when it returns null.
   */
  renderItemExtra?: (item: CalendarItem) => React.ReactNode
  /**
   * The persons an item concerns as child markers (new app style REQ-VS04; #2163). Shown in the new look only, where it
   * stands in for the item's `subtitle` (the same names as plain text, kept for the old look); null renders nothing.
   */
  renderItemPersons?: (item: CalendarItem) => React.ReactNode
  className?: string
}

type ItemProps = Pick<
  CalendarListProps,
  'locale' | 'timeZone' | 'labels' | 'Link' | 'onAction' | 'busyItemId' | 'renderItemExtra' | 'renderItemPersons'
> & {
  item: CalendarItem
  sectionColor?: ChartLegendColor
}

function CalendarListItem({
  item,
  locale,
  timeZone,
  labels,
  Link,
  onAction,
  busyItemId,
  renderItemExtra,
  renderItemPersons,
  sectionColor,
}: ItemProps) {
  const tone = calendarItemTone(item.status)
  const statusLabel = calendarStatusLabel(item.status, labels)
  const titleClassName = calendarTitleClassName(tone)
  const actions = item.actions ?? []
  const badges = item.badges ?? []
  const links = item.links ?? []
  const persons = renderItemPersons?.(item) ?? null
  return (
    <li
      className="bg-card refresh:rounded-card flex flex-col gap-2 rounded-lg border p-4"
      data-testid="calendar-item"
      data-item-id={item.id}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="flex flex-wrap items-center gap-x-3">
          {item.gatheringAt ? (
            <time
              dateTime={item.gatheringAt.toISOString()}
              className={tone.muted ? 'text-muted-foreground font-semibold' : 'font-semibold'}
              data-testid="calendar-item-gathering"
            >
              {labels.gathering
                ? `${labels.gathering} ${formatClockTime(item.gatheringAt, locale, timeZone)}`
                : formatClockTime(item.gatheringAt, locale, timeZone)}
            </time>
          ) : null}
          <time
            dateTime={item.startsAt.toISOString()}
            className={
              tone.muted
                ? 'text-muted-foreground refresh:font-heading refresh:font-extrabold'
                : 'refresh:font-heading refresh:font-extrabold'
            }
          >
            {formatTimeRange(item.startsAt, item.endsAt, locale, timeZone)}
          </time>
        </span>
        {statusLabel !== null ? (
          <StatusTag status={item.status === 'cancelled' ? 'canceled' : tone.badge}>{statusLabel}</StatusTag>
        ) : null}
      </div>
      {item.section ? (
        <p
          className="text-muted-foreground flex items-center gap-1 text-sm"
          data-testid="calendar-item-section"
          data-section-id={item.section.id}
        >
          <ChartLegendDot color={sectionColor} />
          {item.section.label}
        </p>
      ) : null}
      {Link && item.href ? (
        // A tap target of at least 44 px (WCAG 2.5.5): the title is the card's only link (#1465).
        <Link
          href={item.href}
          className={`${titleClassName} focus-visible:focus-indicator flex min-h-11 items-center rounded-sm outline-none`}
        >
          {item.title}
        </Link>
      ) : (
        <p className={titleClassName}>{item.title}</p>
      )}
      {item.partOf ? (
        <p className="text-sm font-medium" data-testid="calendar-item-part-of">
          {item.partOf.href ? (
            <a href={item.partOf.href} className="text-primary inline-flex min-h-11 items-center underline">
              {item.partOf.label}
            </a>
          ) : (
            item.partOf.label
          )}
        </p>
      ) : null}
      {item.subtitle ? (
        <p
          className={
            persons === null ? 'text-muted-foreground text-sm' : 'text-muted-foreground refresh:hidden text-sm'
          }
        >
          {item.subtitle}
        </p>
      ) : null}
      {persons === null ? null : (
        <div className="refresh:flex hidden" data-testid="calendar-item-persons">
          {persons}
        </div>
      )}
      {item.group ? <p className="text-muted-foreground text-sm">{item.group}</p> : null}
      {item.coach ? (
        <p className="text-muted-foreground text-sm" data-testid="calendar-item-coach">
          {labels.coach ? `${labels.coach}: ${item.coach}` : item.coach}
        </p>
      ) : null}
      {item.place ? (
        <p className="text-muted-foreground text-sm">
          {item.place}
          {item.placeAddress ? <span className="block">{item.placeAddress}</span> : null}
          {item.placeHref && labels.map ? (
            <a
              href={item.placeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary inline-flex min-h-11 items-center underline"
              data-testid="calendar-item-map"
            >
              {labels.map}
            </a>
          ) : null}
        </p>
      ) : null}
      {(item.notes ?? []).map((note) => (
        <p
          key={note.id}
          className={note.tone === 'warning' ? 'text-sm font-semibold' : 'text-sm'}
          data-testid={`calendar-item-note-${note.id}`}
        >
          {note.text}
        </p>
      ))}
      {badges.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {badges.map((badge) => (
            <StatusTag key={badge.id} status={badgeVariant(badge.tone)}>
              {badge.label}
            </StatusTag>
          ))}
        </div>
      ) : null}
      {renderItemExtra?.(item)}
      {actions.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {actions.map((action) => (
            <Button
              key={action.id}
              type="button"
              variant={actionButtonVariant(action.tone)}
              size="sm"
              className="h-auto min-h-11 max-w-full py-2 text-left whitespace-normal"
              disabled={action.disabled === true || busyItemId === item.id}
              onClick={() => onAction?.(item.id, action.id)}
              data-action-id={action.id}
            >
              {action.label}
            </Button>
          ))}
        </div>
      ) : null}
      {Link && links.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {links.map((link) => (
            <Link
              key={link.id}
              href={link.href}
              className="border-input bg-background hover:bg-accent focus-visible:focus-indicator inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-medium outline-none"
            >
              {link.label}
            </Link>
          ))}
        </div>
      ) : null}
    </li>
  )
}

export function CalendarList({
  days,
  locale,
  timeZone,
  labels,
  Link,
  onAction,
  busyItemId,
  emptyAction,
  renderItemExtra,
  renderItemPersons,
  className,
}: CalendarListProps) {
  if (days.length === 0) {
    if (!emptyAction) {
      return (
        <p
          className="text-muted-foreground refresh:bg-card refresh:rounded-card refresh:border refresh:p-6 refresh:text-center text-sm"
          data-testid="calendar-empty"
        >
          {labels.empty}
        </p>
      )
    }
    const message = (
      <p className="text-muted-foreground text-sm" data-testid="calendar-empty">
        {labels.empty}
      </p>
    )
    return (
      <div className="refresh:bg-card refresh:rounded-card refresh:border refresh:p-6 flex flex-col items-start gap-3">
        {message}
        {emptyAction}
      </div>
    )
  }
  const sections = calendarSections(days.flatMap((day) => day.items))
  const colors = sectionMarkerColors(sections.map((section) => section.id))
  return (
    <div className={className ? `refresh:gap-9 flex flex-col gap-6 ${className}` : 'refresh:gap-9 flex flex-col gap-6'}>
      {labels.sections && sections.length > 0 ? (
        <ul aria-label={labels.sections} className="flex flex-wrap gap-x-4 gap-y-2" data-testid="calendar-legend">
          {sections.map((section) => (
            <li key={section.id} data-testid="calendar-legend-section" data-section-id={section.id}>
              <ChartLegend color={colors.get(section.id)} className="text-sm">
                {section.label}
              </ChartLegend>
            </li>
          ))}
        </ul>
      ) : null}
      {days.map((day) => (
        <section key={day.date} className="flex flex-col gap-2" data-testid="calendar-day" data-date={day.date}>
          <h2 className="refresh:text-lg refresh:font-extrabold text-sm font-semibold">
            {formatDayHeading(day.date, locale)}
          </h2>
          <ul className="flex flex-col gap-2">
            {day.items.map((item) => (
              <CalendarListItem
                key={item.id}
                item={item}
                locale={locale}
                timeZone={timeZone}
                labels={labels}
                Link={Link}
                onAction={onAction}
                busyItemId={busyItemId}
                renderItemExtra={renderItemExtra}
                renderItemPersons={renderItemPersons}
                sectionColor={item.section ? colors.get(item.section.id) : undefined}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
