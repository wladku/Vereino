'use client'
// "Own consents" on the Guardianship and consents tab of the person record (people life-cycle spec B-10 row, REQ-L10;
// #309): for a person aged 18 or more the club administrator sees the person's own consents — club regulations, image,
// trips — with the date and the author, and changes them through `POST /api/people/persons/{id}/consents` with the
// person's lock token (a withdrawal asks for confirmation; a conflict shows the platform conflict bar). The read
// carries the consents only for `people.manage` (`ownConsents`), so a coordinator or a guardian never sees the panel.
// The event photos spec (#871, BR-I05): the image consent has no checkbox — only the person gives it — but staff record
// the person's withdrawal with a note and read its history (`ImageConsentStaff`).
import * as React from 'react'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { SectionHeader } from '@open-mercato/ui/backend/SectionHeader'
import { apiCall, apiCallOrThrow, withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { useClubVocabularyT } from '@vereino/ui'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { Label } from '@open-mercato/ui/primitives/label'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import {
  CONSENT_KINDS,
  errorMessage,
  type ConsentKind,
  type OwnConsent,
  type PersonDetail,
  type Translate,
} from './client-helpers'
import { ImageConsentStaff } from './ImageConsentStaff'

/** The consents staff change here: never `image` (BR-I05, #871). */
type StaffConsentKind = Exclude<ConsentKind, 'image'>
const STAFF_CONSENT_KINDS: readonly StaffConsentKind[] = CONSENT_KINDS.filter(
  (kind): kind is StaffConsentKind => kind !== 'image',
)
type Flags = Record<StaffConsentKind, boolean>

function flagsOf(consents: Record<ConsentKind, OwnConsent>): Flags {
  return {
    regulations: consents.regulations.granted,
    trips: consents.trips.granted,
  }
}

/** "Given on {date} by {name}", "Withdrawn on …" or "Not given" (the date is the calendar day of the change). */
function stateLine(consent: OwnConsent, t: Translate): string {
  if (!consent.at) return t('people.club.ward.consents.notGiven')
  const date = consent.at.slice(0, 10)
  const name = consent.byName ?? (consent.byRole ? t('people.club.consents.authorStaff') : null)
  if (consent.granted) {
    return name ? t('people.club.consents.givenBy', { date, name }) : t('people.club.consents.givenOn', { date })
  }
  return name ? t('people.club.consents.withdrawnBy', { date, name }) : t('people.club.consents.withdrawnOn', { date })
}

export function OwnConsentsPanel({ person, onChanged }: { person: PersonDetail; onChanged: () => Promise<void> }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const consents = person.ownConsents
  const [flags, setFlags] = React.useState<Flags | null>(() => (consents ? flagsOf(consents) : null))
  const [busy, setBusy] = React.useState(false)
  if (!consents || !flags || !person.holdsOwnConsents) return null

  const changes = Object.fromEntries(
    STAFF_CONSENT_KINDS.filter((kind) => flags[kind] !== consents[kind].granted).map((kind) => [kind, flags[kind]]),
  )
  const withdraws = Object.values(changes).some((granted) => !granted)

  const save = async () => {
    if (withdraws) {
      const confirmed = await confirm({
        title: t('people.persons.ownConsents.confirm.title'),
        text: t('people.persons.ownConsents.confirm.text'),
        variant: 'destructive',
      })
      if (!confirmed) return
    }
    setBusy(true)
    try {
      await withScopedApiRequestHeaders(buildOptimisticLockHeader(person.updatedAt), () =>
        apiCallOrThrow(
          `/api/people/persons/${encodeURIComponent(person.id)}/consents`,
          { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ changes }) },
          { errorMessage: t('people.persons.ownConsents.errors.save') },
        ),
      )
      flash(t('people.persons.ownConsents.flash.saved'), 'success')
    } catch (error: unknown) {
      if (!surfaceRecordConflict(error, t, { onRefresh: () => void onChanged() })) {
        flash(errorMessage(error, t('people.persons.ownConsents.errors.save')), 'error')
      }
    } finally {
      setBusy(false)
      await onChanged()
    }
  }

  return (
    <section
      className="bg-card flex flex-col gap-4 rounded-lg border p-4"
      aria-label={t('people.persons.ownConsents.title')}
      data-testid="person-own-consents"
    >
      <SectionHeader title={t('people.persons.ownConsents.title')} />
      <p className="text-muted-foreground max-w-prose text-sm">{t('people.persons.ownConsents.lead')}</p>
      <ul className="flex flex-col gap-3">
        {STAFF_CONSENT_KINDS.map((kind) => (
          <li key={kind} className="flex flex-col gap-1" data-testid={`person-own-consent-${kind}`}>
            <div className="flex items-center gap-2">
              <Checkbox
                id={`person-own-consent-${kind}-input`}
                checked={flags[kind]}
                disabled={busy}
                onCheckedChange={(checked) => {
                  setFlags({ ...flags, [kind]: checked === true })
                }}
              />
              <Label htmlFor={`person-own-consent-${kind}-input`}>{t(`people.guardianships.consents.${kind}`)}</Label>
            </div>
            <span className="text-muted-foreground pl-6 text-xs">{stateLine(consents[kind], t)}</span>
          </li>
        ))}
        <li className="flex flex-col gap-1" data-testid="person-own-consent-image">
          <span className="text-sm font-medium">{t('people.guardianships.consents.image')}</span>
          {consents.image.granted && consents.image.byRole !== null ? (
            // BR-I04 (#1005): a grant the club recorded is on record but does not count for photos.
            <span className="text-xs font-medium" data-testid="people-image-consent-club-grant">
              {t('people.consents.image.staff.clubGrant', { date: (consents.image.at ?? '').slice(0, 10) })}
            </span>
          ) : (
            <span className="text-muted-foreground text-xs">{stateLine(consents.image, t)}</span>
          )}
          <ImageConsentStaff
            subjectPersonId={person.id}
            granted={consents.image.granted}
            canManage
            target={{ kind: 'own', personId: person.id, lockToken: person.updatedAt }}
            onChanged={onChanged}
          />
        </li>
      </ul>
      <div>
        <Button
          type="button"
          disabled={busy || Object.keys(changes).length === 0}
          onClick={() => {
            void save()
          }}
        >
          {t('people.guardianships.actions.saveConsents')}
        </Button>
      </div>
      {ConfirmDialogElement}
    </section>
  )
}
