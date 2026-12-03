'use client'
// The banner of `widget.ts`: shown only while the club's pilot is deciding (ends soon) or ended without a decision;
// with the operator's lapse switch on (phase 4, #1027) it names the lapse stage instead — the grace and the day the club
// becomes read-only, the read-only window with its deletion date (the export is in the club's offboarding notice), or
// the club being due for deletion. Loading, no pilot, any other status and a failed read render nothing (the settings
// section shows the dates).
import * as React from 'react'
import { Alert, AlertDescription, AlertTitle } from '@open-mercato/ui/primitives/alert'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { formatPilotDate, useClubPilot, type ClubStatusView } from '../../../components/club-pilot-client'

function Contact({ pilot, t }: { pilot: ClubStatusView; t: ReturnType<typeof useT> }) {
  if (!pilot.contactEmail) return null
  return (
    <p>
      {t('pilot_register.banner.contact')}{' '}
      <a
        className="font-medium underline underline-offset-4"
        href={`mailto:${pilot.contactEmail}`}
        data-testid="pilot-register-banner-contact"
      >
        {pilot.contactEmail}
      </a>
    </p>
  )
}

export default function PilotBanner() {
  const t = useT()
  const locale = useLocale()
  const state = useClubPilot()
  const pilot = state.data
  if (!pilot?.banner || !pilot.endDate) return null
  const date = formatPilotDate(pilot.endDate, locale)
  if (pilot.lapseStage && pilot.readOnlyFrom && pilot.deletionDate) {
    const dates = {
      end: date,
      readOnlyFrom: formatPilotDate(pilot.readOnlyFrom, locale),
      deletion: formatPilotDate(pilot.deletionDate, locale),
    }
    return (
      <Alert
        style="light"
        status={pilot.lapseStage === 'grace' ? 'warning' : 'error'}
        className="mb-4"
        data-testid="pilot-register-banner"
        data-lapse-stage={pilot.lapseStage}
      >
        <AlertTitle>{t(`pilot_register.banner.lapse.${pilot.lapseStage}.title`)}</AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          <p data-testid="pilot-register-banner-date">
            {t(`pilot_register.banner.lapse.${pilot.lapseStage}.body`, dates)}
          </p>
          <p>{t('pilot_register.banner.lapse.restore')}</p>
          <Contact pilot={pilot} t={t} />
        </AlertDescription>
      </Alert>
    )
  }
  return (
    <Alert style="light" status="warning" className="mb-4" data-testid="pilot-register-banner">
      <AlertTitle>
        {t(pilot.banner === 'ended' ? 'pilot_register.banner.endedTitle' : 'pilot_register.banner.endingTitle')}
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <p data-testid="pilot-register-banner-date">
          {t(pilot.banner === 'ended' ? 'pilot_register.banner.ended' : 'pilot_register.banner.ending', { date })}
        </p>
        <p>{t('pilot_register.banner.decide')}</p>
        <Contact pilot={pilot} t={t} />
      </AlertDescription>
    </Alert>
  )
}
