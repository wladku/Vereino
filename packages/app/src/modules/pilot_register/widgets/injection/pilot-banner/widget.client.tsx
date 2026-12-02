'use client'
// The banner of `widget.ts`: shown only while the club's pilot is deciding (ends soon) or ended without a decision.
// Loading, no pilot, any other status and a failed read render nothing (the settings section shows the dates).
import * as React from 'react'
import { Alert, AlertDescription, AlertTitle } from '@open-mercato/ui/primitives/alert'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { formatPilotDate, useClubPilot } from '../../../components/club-pilot-client'

export default function PilotBanner() {
  const t = useT()
  const locale = useLocale()
  const state = useClubPilot()
  const pilot = state.data
  if (!pilot?.banner || !pilot.endDate) return null
  const date = formatPilotDate(pilot.endDate, locale)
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
        {pilot.contactEmail ? (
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
        ) : null}
      </AlertDescription>
    </Alert>
  )
}
