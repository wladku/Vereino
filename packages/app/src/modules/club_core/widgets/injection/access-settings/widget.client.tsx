'use client'
// The read-only access section of the club settings (`widget.ts`; moved unchanged from the pilot register, #1529):
// status, term end, first paid month, price guarantee and the contact; with the restriction switch on also the stage,
// the read-only start and the deletion date. Loading shows a skeleton; no state, a refusal or a failed read render
// nothing. The `pilot-register-*` test ids stay (DD-AS09).
import type * as React from 'react'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { formatAccessDate, formatAccessMonth, useClubAccessState } from '../../../components/access-state-client'

function Row({ label, value, testId }: { label: string; value: React.ReactNode; testId: string }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="text-muted-foreground text-sm sm:w-56 sm:shrink-0">{label}</dt>
      <dd className="text-sm font-medium" data-testid={testId}>
        {value}
      </dd>
    </div>
  )
}

export default function AccessSettingsSection() {
  const t = useT()
  const locale = useLocale()
  const state = useClubAccessState()
  if (state.isLoading) {
    return (
      <div role="status" aria-busy="true" className="bg-muted mt-6 h-32 animate-pulse rounded-lg">
        <span className="sr-only">{t('club_core.access.settings.loading')}</span>
      </div>
    )
  }
  const pilot = state.data
  if (!pilot) return null
  const dash = '—'
  return (
    <section
      className="border-border bg-card mt-6 rounded-lg border p-4 sm:p-6"
      aria-labelledby="pilot-register-settings-title"
      data-testid="pilot-register-settings"
    >
      <h2 id="pilot-register-settings-title" className="text-base font-semibold">
        {t('club_core.access.settings.title')}
      </h2>
      <p className="text-muted-foreground mt-1 text-sm">{t('club_core.access.settings.description')}</p>
      <dl className="mt-4 flex flex-col gap-3">
        <Row
          label={t('club_core.access.settings.status')}
          value={t(`club_core.access.status.${pilot.status}`)}
          testId="pilot-register-settings-status"
        />
        <Row
          label={t('club_core.access.settings.endDate')}
          value={pilot.termEndsOn ? formatAccessDate(pilot.termEndsOn, locale) : dash}
          testId="pilot-register-settings-end"
        />
        <Row
          label={t('club_core.access.settings.firstPaidMonth')}
          value={pilot.firstPaidMonth ? formatAccessMonth(pilot.firstPaidMonth, locale) : dash}
          testId="pilot-register-settings-first-paid"
        />
        <Row
          label={t('club_core.access.settings.priceGuaranteedUntil')}
          value={pilot.priceGuaranteedUntil ? formatAccessDate(pilot.priceGuaranteedUntil, locale) : dash}
          testId="pilot-register-settings-guarantee"
        />
        {pilot.restrictionStage ? (
          <>
            <Row
              label={t('club_core.access.settings.restrictionStage')}
              value={t(`club_core.access.stage.${pilot.restrictionStage}`)}
              testId="pilot-register-settings-lapse"
            />
            <Row
              label={t('club_core.access.readOnlyFrom')}
              value={pilot.readOnlyFrom ? formatAccessDate(pilot.readOnlyFrom, locale) : dash}
              testId="pilot-register-settings-read-only-from"
            />
            <Row
              label={t('club_core.access.deletionDate')}
              value={pilot.deletionDate ? formatAccessDate(pilot.deletionDate, locale) : dash}
              testId="pilot-register-settings-deletion-date"
            />
          </>
        ) : null}
        <Row
          label={t('club_core.access.settings.contact')}
          value={
            pilot.contactEmail ? (
              <a className="underline underline-offset-4" href={`mailto:${pilot.contactEmail}`}>
                {pilot.contactEmail}
              </a>
            ) : (
              dash
            )
          }
          testId="pilot-register-settings-contact"
        />
      </dl>
    </section>
  )
}
