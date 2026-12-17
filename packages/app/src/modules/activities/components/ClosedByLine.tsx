'use client'
// "Closed by Bartek Nowak, 17.11.2026, 18:32" (coach substitutions spec REQ-CS05, J-CS03; #1582): who closed a session's
// attendance list and when, on the phone's session page and attendance list and on the panel's session record. Nothing
// for a session that is open or was closed before this was recorded; "Closed {when}" for an account without a person.
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { useVocabularyT } from '@vereino/ui'

export type ClosedByView = { personId: string | null; name: string | null; at: string }

export function ClosedByLine({
  closedBy,
  timeZone,
  className = 'text-muted-foreground text-sm',
}: {
  closedBy: ClosedByView | null | undefined
  /** The club's time zone; the browser's when the page has none. */
  timeZone?: string
  className?: string
}) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  if (!closedBy) return null
  const at = new Date(closedBy.at)
  if (Number.isNaN(at.getTime())) return null
  const when = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short', timeZone }).format(at)
  return (
    <p className={className} data-testid="session-closed-by">
      {closedBy.name
        ? t('activities.substitutions.closedBy', { name: closedBy.name, when })
        : t('activities.substitutions.closedAt', { when })}
    </p>
  )
}
