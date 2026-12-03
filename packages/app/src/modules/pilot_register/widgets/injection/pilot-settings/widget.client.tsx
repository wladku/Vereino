'use client'
// The read-only "Pilot" section of the club settings (`widget.ts`): status, end date, first paid month, price guarantee
// and the operator's contact; with the lapse switch on (phase 4, #1027) also the lapse stage, the read-only start and
// the deletion date. Loading shows a skeleton; no pilot, a refusal or a failed read render nothing.
import * as React from 'react'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { formatPilotDate, formatPilotMonth, useClubPilot } from '../../../components/club-pilot-client'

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

export default function PilotSettingsSection() {
  const t = useT()
  const locale = useLocale()
  const state = useClubPilot()
  if (state.isLoading) {
    return (
      <div role="status" aria-busy="true" className="bg-muted mt-6 h-32 animate-pulse rounded-lg">
        <span className="sr-only">{t('pilot_register.settings.loading')}</span>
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
        {t('pilot_register.settings.title')}
      </h2>
      <p className="text-muted-foreground mt-1 text-sm">{t('pilot_register.settings.description')}</p>
      <dl className="mt-4 flex flex-col gap-3">
        <Row
          label={t('pilot_register.settings.status')}
          value={t(`pilot_register.status.${pilot.status}`)}
          testId="pilot-register-settings-status"
        />
        <Row
          label={t('pilot_register.settings.endDate')}
          value={pilot.endDate ? formatPilotDate(pilot.endDate, locale) : dash}
          testId="pilot-register-settings-end"
        />
        <Row
          label={t('pilot_register.settings.firstPaidMonth')}
          value={pilot.firstPaidMonth ? formatPilotMonth(pilot.firstPaidMonth, locale) : dash}
          testId="pilot-register-settings-first-paid"
        />
        <Row
          label={t('pilot_register.settings.priceGuaranteedUntil')}
          value={pilot.priceGuaranteedUntil ? formatPilotDate(pilot.priceGuaranteedUntil, locale) : dash}
          testId="pilot-register-settings-guarantee"
        />
        {pilot.lapseStage ? (
          <>
            <Row
              label={t('pilot_register.settings.lapseStage')}
              value={t(`pilot_register.lapse.stage.${pilot.lapseStage}`)}
              testId="pilot-register-settings-lapse"
            />
            <Row
              label={t('pilot_register.lapse.readOnlyFrom')}
              value={pilot.readOnlyFrom ? formatPilotDate(pilot.readOnlyFrom, locale) : dash}
              testId="pilot-register-settings-read-only-from"
            />
            <Row
              label={t('pilot_register.lapse.deletionDate')}
              value={pilot.deletionDate ? formatPilotDate(pilot.deletionDate, locale) : dash}
              testId="pilot-register-settings-deletion-date"
            />
          </>
        ) : null}
        <Row
          label={t('pilot_register.settings.contact')}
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
