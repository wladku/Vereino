'use client'
// The banner of `widget.ts` (moved unchanged from the pilot register, #1529): shown only while the club's term is
// deciding (ends soon) or ended without a decision; with the restriction switch on it names the restriction stage
// instead — the grace and the day the club becomes read-only, the read-only window with its deletion date (the export
// is in the club's offboarding notice), or the club being due for deletion. Loading, no state, any other status and a
// failed read render nothing (the settings section shows the dates). A restriction for an overdue payment (#1953) shows
// its own texts whatever the status and the term end (it names neither). The `pilot-register-*` test ids stay (DD-AS09).
import * as React from 'react'
import { Alert, AlertDescription, AlertTitle } from '@open-mercato/ui/primitives/alert'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useClubVocabularyT } from '@vereino/ui'
import { formatAccessDate, useClubAccessState, type ClubAccessStateView } from '../../../components/access-state-client'

function Contact({ pilot, t }: { pilot: ClubAccessStateView; t: ReturnType<typeof useT> }) {
  if (!pilot.contactEmail) return null
  return (
    <p>
      {t('club_core.access.banner.contact')}{' '}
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

export default function AccessBanner() {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const state = useClubAccessState()
  const pilot = state.data
  if (!pilot) return null
  const paymentOverdue = pilot.restrictionCause === 'payment_overdue'
  if (!paymentOverdue && (!pilot.banner || !pilot.termEndsOn)) return null
  if (pilot.restrictionStage && pilot.readOnlyFrom && pilot.deletionDate) {
    const dates = {
      end: pilot.termEndsOn ? formatAccessDate(pilot.termEndsOn, locale) : '—',
      readOnlyFrom: formatAccessDate(pilot.readOnlyFrom, locale),
      deletion: formatAccessDate(pilot.deletionDate, locale),
    }
    const prefix = paymentOverdue ? 'club_core.access.banner.paymentOverdue' : 'club_core.access.banner.lapse'
    return (
      <Alert
        style="light"
        status={pilot.restrictionStage === 'grace' ? 'warning' : 'error'}
        className="mb-4"
        data-testid="pilot-register-banner"
        data-lapse-stage={pilot.restrictionStage}
        data-restriction-cause={pilot.restrictionCause ?? undefined}
      >
        <AlertTitle>{t(`${prefix}.${pilot.restrictionStage}.title`)}</AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          <p data-testid="pilot-register-banner-date">{t(`${prefix}.${pilot.restrictionStage}.body`, dates)}</p>
          <p>{t(`${prefix}.restore`)}</p>
          <Contact pilot={pilot} t={t} />
        </AlertDescription>
      </Alert>
    )
  }
  if (!pilot.banner || !pilot.termEndsOn) return null
  const date = formatAccessDate(pilot.termEndsOn, locale)
  return (
    <Alert style="light" status="warning" className="mb-4" data-testid="pilot-register-banner">
      <AlertTitle>
        {t(pilot.banner === 'ended' ? 'club_core.access.banner.endedTitle' : 'club_core.access.banner.endingTitle')}
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <p data-testid="pilot-register-banner-date">
          {t(pilot.banner === 'ended' ? 'club_core.access.banner.ended' : 'club_core.access.banner.ending', { date })}
        </p>
        <p>{t('club_core.access.banner.decide')}</p>
        <Contact pilot={pilot} t={t} />
      </AlertDescription>
    </Alert>
  )
}
