'use client'
// `/club/profile` (club spec `/club/profile` UI row; REQ-001, REQ-006, REQ-035, REQ-037; #27): the member's interface
// language (null = the club default), contact details and — for a guardian — the two consents "share my contact
// details with my children's coaches" (DD-39) and "show my children's presence to other guardians" (REQ-006), each
// shown with the date it was given and withdrawable at any time; for a coach, the consent to show their name ("First
// L.") on the club's public pages (DD-29, #91; without it the page says "Section coach"). One form, one save through `PUT /api/people/me` with
// the person's lock token; a conflict shows the platform's conflict bar. Platform primitives with bound labels are
// used instead of `CrudForm`, whose labels are not associated with their inputs (lesson
// `platform-crudform-labels-axe-baseline`) and which cannot show each consent's date next to its switch.
// E06-S22 (#104; README M-10): a phone that is neither Polish nor E.164 is refused with 422 `phone_invalid`, shown under
// the field; below the form, a guardian's "Wards and consents" (each ward's age, account, the "Primary payer" badge
// (#263), groups with sections — the `groups` widget on the `vereino:club:ward:groups` spot — and the three consents with date and author), a ward's
// "My guardians" with the consents read-only (R10: consents and payments stay with the guardian), and the link to the
// member's change-password page `/club/profile/password` (#876; the panel's page before), which returns here with
// `?password=changed` for the "password changed" message (`PasswordChangedNotice`). People life-cycle spec M-10
// (#306): an adult member gets the link "Leave the club"
// to `/club/profile/leave`; a minor does not. People life-cycle spec REQ-L10 (#309): an adult gets "My consents"
// (`OwnConsentsSection`), and every consent shows the club's own wording when the club changed it, with "given to an
// earlier wording" for a consent given before the change (DD-L11). Phase L8 (#310): a card before and after the
// member's own 18th birthday, and each ward's lines "May have an own account" and "Turns 18 on {date}" (`WardNotices`).
// Social sign-in (#566): below the password, `foundation`'s "Connected accounts" on the `vereino:club:profile:sign-in` spot.
// Appearance (#1153): below the form, the theme choice System / Light / Dark (`ThemeSection`), applied at once.
// Google Play spec REQ-GP06 (#1192): last, "Delete account" for every member, minors included.
// Phone review #1468: the jump list under the title (`ProfileJumpList`); an adult who takes part in no group keeps
// "My consents" and the own medical block open (owner decision 2026-12-12), but a missing or expired certificate
// shows a neutral tag there, not a red one.
// Phone review #1903 (#1946): each ward's consents are collapsed to one summary line (`WardConsentsDisclosure`); a ward
// with a consent that needs the guardian's answer starts open, and a link to the section opens it.
// Help (#2051, gap analysis round 3 P29): above the password, the guide of `docs/help/` for the reader's role and
// language (`clubHelpGuideHref`) and the index of all guides, both opening in a new tab; a participant gets the guide
// for training yourself (#2134, gap analysis round 5 P59).
// New app style spec, phase 2 (`guardian-profile`; #2163): in the new look each ward's name carries the child's marker
// (REQ-VS04, the colour from the profile's ward order) and the theme choices are option cards (`refresh:` classes and
// elements hidden outside `html.vr` only).
import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { normalizeCrudServerError } from '@open-mercato/ui/backend/utils/serverErrors'
import { apiCall, apiCallOrThrow, withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { FormField } from '@open-mercato/ui/primitives/form-field'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { resolveLocaleLabel } from '@open-mercato/shared/lib/i18n/locale-label'
import { useLocale, useSupportedLocales, useT } from '@open-mercato/shared/lib/i18n/context'
import { calendarDateInZone, clubHelpGuideHref, clubHelpIndexHref, personMarkerIndex } from '@vereino/core'
import {
  MedicalStatusTag,
  MemberSwitchField,
  PersonMarker,
  StatusTag,
  type MedicalStatusLabels,
  useClubVocabularyT,
} from '@vereino/ui'
import { mayFileDepartureRequest } from '../../lib/departure-rules'
import { hasPasswordChangedMarker, withoutPasswordChangedMarker } from '../../lib/password-change'
import { publicPersonName } from '../../lib/member-rules'
import { ClubFrame } from './ClubFrame'
import { ConsentList, EarlierWording, useConsentLabel } from './ConsentList'
import { OwnLifeCycleNotice, WardNotices } from './LifeCycleNotices'
import { MedicalSection } from './MedicalSection'
import { OwnConsentsSection } from './OwnConsentsSection'
import { PROFILE_SECTION_IDS, ProfileJumpList } from './ProfileJumpList'
import { ThemeSection } from './ThemeSection'
import { WardConsentsDisclosure } from './WardConsentsDisclosure'
import {
  CHANGE_PASSWORD_HREF,
  CLUB_DELETE_ACCOUNT_HREF,
  CLUB_LEAVE_HREF,
  MEMBER_PROFILE_API,
  MEMBER_PROFILE_QUERY_KEY,
  OWN_CONSENTS_API,
  formatCalendarDate,
  formatInstant,
  fullName,
  type ConsentTexts,
  type MemberGuardian,
  type MemberProfile,
  type MemberWard,
  type SelfConsent,
} from './member-client'

/** The language select's value for "the club's default" (Radix `Select` items cannot carry an empty value). */
const CLUB_DEFAULT = 'club_default'

type FormState = {
  preferredLocale: string
  email: string
  phone: string
  shareContactWithCoaches: boolean
  sharePresenceWithGuardians: boolean
  publishNameConsent: boolean
  joinLifts: boolean
}

function initialState(profile: MemberProfile): FormState {
  return {
    preferredLocale: profile.person.preferredLocale ?? CLUB_DEFAULT,
    email: profile.person.email ?? '',
    phone: profile.person.phone ?? '',
    shareContactWithCoaches: profile.person.consents.shareContactWithCoaches.granted,
    sharePresenceWithGuardians: profile.person.consents.sharePresenceWithGuardians.granted,
    publishNameConsent: profile.person.consents.publishNameConsent.granted,
    joinLifts: profile.person.consents.joinLifts?.granted === true,
  }
}

/** The name the public pages would show ("Anna K."), so the coach sees what the consent publishes. */
function publicNamePreview(firstName: string, lastName: string): string {
  return publicPersonName(firstName, lastName) ?? firstName
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function ProfileForm({ profile }: { profile: MemberProfile }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const supportedLocales = useSupportedLocales()
  const queryClient = useQueryClient()
  const [state, setState] = React.useState<FormState>(() => initialState(profile))
  const [busy, setBusy] = React.useState(false)
  const [phoneError, setPhoneError] = React.useState<string | null>(null)
  const isGuardian = profile.wards.length > 0
  const isCoach = profile.contexts.includes('coach')
  // Parent lifts (REQ-LF02, #922): a guardian, or an adult participant for themselves, while the club has lifts on.
  const mayJoinLifts =
    profile.club.liftsEnabled === true &&
    (isGuardian || (profile.isParticipant === true && Boolean(profile.ownConsents)))
  const liftsGranted = profile.person.consents.joinLifts?.granted === true
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const label = useConsentLabel(profile.consentTexts)
  const refresh = () => queryClient.invalidateQueries({ queryKey: MEMBER_PROFILE_QUERY_KEY })

  const consentDescription = (consent: SelfConsent) => {
    const date = formatInstant(consent.at, locale, profile.club.timezone)
    return consent.granted && date
      ? t('people.club.profile.consents.givenOn', { date })
      : t('people.club.profile.consents.notGiven')
  }

  const save = async () => {
    if (mayJoinLifts && liftsGranted && !state.joinLifts) {
      const confirmed = await confirm({
        title: t('people.club.profile.consents.joinLifts.withdrawTitle'),
        text: t('people.club.profile.consents.joinLifts.withdrawText'),
        confirmText: t('people.club.profile.consents.joinLifts.withdrawConfirm'),
        cancelText: t('people.club.profile.consents.joinLifts.withdrawCancel'),
        variant: 'destructive',
      })
      if (!confirmed) return
    }
    setBusy(true)
    setPhoneError(null)
    try {
      const body = {
        preferredLocale: state.preferredLocale === CLUB_DEFAULT ? null : state.preferredLocale,
        email: blankToNull(state.email),
        phone: blankToNull(state.phone),
        ...(isGuardian
          ? {
              shareContactWithCoaches: state.shareContactWithCoaches,
              sharePresenceWithGuardians: state.sharePresenceWithGuardians,
            }
          : {}),
        ...(isCoach ? { publishNameConsent: state.publishNameConsent } : {}),
        ...(mayJoinLifts ? { joinLifts: state.joinLifts } : {}),
      }
      await withScopedApiRequestHeaders(buildOptimisticLockHeader(profile.person.updatedAt), () =>
        apiCallOrThrow(
          MEMBER_PROFILE_API,
          { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
          { errorMessage: t('people.club.profile.errors.save') },
        ),
      )
      flash(t('people.club.profile.flash.saved'), 'success')
    } catch (error: unknown) {
      const fieldError = normalizeCrudServerError(error).fieldErrors?.phone
      if (fieldError) {
        // The form keeps what was typed (no refresh), so the member corrects the number in place.
        setPhoneError(fieldError)
        setBusy(false)
        return
      }
      if (!surfaceRecordConflict(error, t, { onRefresh: () => void refresh() })) {
        flash(errorText(error, t('people.club.profile.errors.save')), 'error')
      }
    }
    setBusy(false)
    await refresh()
  }

  const birthDate = formatCalendarDate(profile.person.birthDate, locale)
  const clubDefaultLabel = t('people.club.profile.language.clubDefault', {
    language: resolveLocaleLabel(profile.club.defaultLocale),
  })

  return (
    <form
      className="flex flex-col gap-6"
      aria-busy={busy}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <h1 className="text-2xl font-semibold">{t('people.club.profile.title')}</h1>

      <section
        id={PROFILE_SECTION_IDS.details}
        aria-labelledby="club-profile-details"
        className="bg-card flex scroll-mt-4 flex-col gap-4 rounded-lg border p-4"
      >
        <h2 id="club-profile-details" className="text-lg font-semibold">
          {t('people.club.profile.details.title')}
        </h2>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground text-xs">{t('people.club.profile.details.name')}</dt>
            <dd className="text-sm break-words">{fullName(profile.person)}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-muted-foreground text-xs">{t('people.club.profile.details.birthDate')}</dt>
            <dd className="text-sm">{birthDate ?? t('people.common.empty')}</dd>
          </div>
        </dl>
        <FormField label={t('people.club.profile.fields.email')} disabled={busy}>
          <Input
            type="email"
            className="h-12"
            inputClassName="self-stretch"
            autoComplete="email"
            value={state.email}
            onChange={(event) => {
              setState((current) => ({ ...current, email: event.target.value }))
            }}
          />
        </FormField>
        <FormField
          label={t('people.club.profile.fields.phone')}
          description={t('people.club.profile.fields.phoneHelp')}
          error={phoneError ?? undefined}
          disabled={busy}
        >
          <Input
            type="tel"
            className="h-12"
            inputClassName="self-stretch"
            autoComplete="tel"
            value={state.phone}
            onChange={(event) => {
              setPhoneError(null)
              setState((current) => ({ ...current, phone: event.target.value }))
            }}
          />
        </FormField>
      </section>

      <section aria-labelledby="club-profile-language" className="bg-card flex flex-col gap-3 rounded-lg border p-4">
        <h2 id="club-profile-language" className="text-lg font-semibold">
          {t('people.club.profile.language.title')}
        </h2>
        <div className="flex flex-col gap-1">
          <Label htmlFor="club-profile-locale">{t('people.club.profile.language.label')}</Label>
          <Select
            value={state.preferredLocale}
            disabled={busy}
            onValueChange={(value) => {
              setState((current) => ({ ...current, preferredLocale: value }))
            }}
          >
            <SelectTrigger id="club-profile-locale" className="min-h-11">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={CLUB_DEFAULT}>{clubDefaultLabel}</SelectItem>
              {supportedLocales.map((code) => (
                <SelectItem key={code} value={code}>
                  {resolveLocaleLabel(code)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-muted-foreground max-w-prose text-xs">{t('people.club.profile.language.description')}</p>
        </div>
      </section>

      {isGuardian ? (
        <section
          id={PROFILE_SECTION_IDS.guardianConsents}
          aria-labelledby="club-profile-consents"
          className="bg-card flex scroll-mt-4 flex-col gap-4 rounded-lg border p-4"
          data-testid="club-profile-consents"
        >
          <h2 id="club-profile-consents" className="text-lg font-semibold">
            {t('people.club.profile.consents.title')}
          </h2>
          <MemberSwitchField
            id="club-consent-share-contact"
            label={label('share_contact_with_coaches', 'people.club.profile.consents.shareContactWithCoaches')}
            description={consentDescription(profile.person.consents.shareContactWithCoaches)}
            badge={
              <EarlierWording
                consent={profile.person.consents.shareContactWithCoaches}
                textKey="share_contact_with_coaches"
                texts={profile.consentTexts}
              />
            }
            checked={state.shareContactWithCoaches}
            disabled={busy}
            onCheckedChange={(checked) => {
              setState((current) => ({ ...current, shareContactWithCoaches: checked }))
            }}
          />
          <MemberSwitchField
            id="club-consent-share-presence"
            label={label('share_presence_with_guardians', 'people.club.profile.consents.sharePresenceWithGuardians')}
            description={consentDescription(profile.person.consents.sharePresenceWithGuardians)}
            badge={
              <EarlierWording
                consent={profile.person.consents.sharePresenceWithGuardians}
                textKey="share_presence_with_guardians"
                texts={profile.consentTexts}
              />
            }
            checked={state.sharePresenceWithGuardians}
            disabled={busy}
            onCheckedChange={(checked) => {
              setState((current) => ({ ...current, sharePresenceWithGuardians: checked }))
            }}
          />
          <p className="text-muted-foreground max-w-prose text-xs">{t('people.club.profile.consents.withdrawHint')}</p>
        </section>
      ) : null}

      {isCoach ? (
        <section
          aria-labelledby="club-profile-public-name"
          className="bg-card flex flex-col gap-4 rounded-lg border p-4"
          data-testid="club-profile-public-name"
        >
          <h2 id="club-profile-public-name" className="text-lg font-semibold">
            {t('people.club.profile.publicName.title')}
          </h2>
          <MemberSwitchField
            id="club-consent-publish-name"
            label={label('publish_name_consent', 'people.club.profile.consents.publishNameConsent', {
              name: publicNamePreview(profile.person.firstName, profile.person.lastName),
            })}
            description={consentDescription(profile.person.consents.publishNameConsent)}
            badge={
              <EarlierWording
                consent={profile.person.consents.publishNameConsent}
                textKey="publish_name_consent"
                texts={profile.consentTexts}
              />
            }
            checked={state.publishNameConsent}
            disabled={busy}
            onCheckedChange={(checked) => {
              setState((current) => ({ ...current, publishNameConsent: checked }))
            }}
          />
          <p className="text-muted-foreground max-w-prose text-xs">{t('people.club.profile.publicName.help')}</p>
        </section>
      ) : null}

      {mayJoinLifts ? (
        <section
          aria-labelledby="club-profile-lifts"
          className="bg-card flex flex-col gap-4 rounded-lg border p-4"
          data-testid="club-profile-lifts"
        >
          <h2 id="club-profile-lifts" className="text-lg font-semibold">
            {t('people.club.profile.lifts.title')}
          </h2>
          <MemberSwitchField
            id="club-consent-join-lifts"
            label={label('join_lifts', 'people.club.profile.consents.joinLifts')}
            description={consentDescription(profile.person.consents.joinLifts ?? { granted: false, at: null })}
            badge={
              profile.person.consents.joinLifts ? (
                <EarlierWording
                  consent={profile.person.consents.joinLifts}
                  textKey="join_lifts"
                  texts={profile.consentTexts}
                />
              ) : null
            }
            checked={state.joinLifts}
            disabled={busy}
            onCheckedChange={(checked) => {
              setState((current) => ({ ...current, joinLifts: checked }))
            }}
          />
          <p className="text-muted-foreground max-w-prose text-xs">
            {t('people.club.profile.consents.joinLifts.hint')}
          </p>
        </section>
      ) : null}
      {ConfirmDialogElement}

      <div>
        <Button type="submit" disabled={busy} className="min-h-11 w-full sm:w-auto">
          {t('people.club.profile.actions.save')}
        </Button>
      </div>
    </form>
  )
}

/**
 * The ward card's sports medical certificate chip (README M-10, M-23; mockup `app.ts` ward card; #1546): the same word
 * and tone as the status tag of the ward page's `MedicalSection` (red missing or expired, orange under a month, green
 * valid), so the guardian sees every ward's certificate without opening each ward page. Editing stays on the ward page.
 */
function WardMedicalChip({ personId, medical }: { personId: string; medical: NonNullable<MemberWard['medical']> }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const labels: MedicalStatusLabels = {
    missing: t('people.club.medical.state.missing'),
    unknown: t('people.club.medical.state.unknown'),
    expired: (date) => t('people.club.medical.state.expired', { date }),
    expiring: (date) => t('people.club.medical.state.expiring', { date }),
    valid: (date) => t('people.club.medical.state.valid', { date }),
  }
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="club-profile-ward-medical">
      <span className="font-medium">{t('people.club.profile.wards.medical')}</span>
      <MedicalStatusTag
        item={medical}
        labels={labels}
        formatDate={(day) => formatCalendarDate(day, locale) ?? day}
        personId={personId}
        data-testid="club-profile-ward-medical-status"
      />
    </p>
  )
}

function WardEntry({
  ward,
  wardIds,
  guardianPersonId,
  timeZone,
  texts,
}: {
  ward: MemberWard
  /** The profile's ward order, which picks the marker's colour. */
  wardIds: readonly string[]
  guardianPersonId: string
  timeZone: string
  texts?: ConsentTexts
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  return (
    <li className="flex flex-col gap-3 border-t pt-4 first:border-t-0 first:pt-0" data-testid="club-profile-ward">
      <div className="flex flex-col gap-1">
        <span className="flex items-center gap-3">
          <span className="refresh:inline-flex hidden">
            <PersonMarker name={fullName(ward)} index={personMarkerIndex(wardIds, ward.personId)} showName={false} />
          </span>
          <Link
            href={`/club/wards/${ward.personId}`}
            className="text-primary refresh:text-lg inline-flex min-h-11 items-center font-semibold underline"
          >
            {fullName(ward)}
          </Link>
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {ward.age !== null ? (
            <span className="text-muted-foreground text-sm">
              {t('people.club.profile.wards.age', { age: String(ward.age) })}
            </span>
          ) : null}
          <StatusTag status="neutral">
            {t(ward.hasAccount ? 'people.club.wards.hasAccount' : 'people.club.profile.wards.noAccount')}
          </StatusTag>
          {ward.guardianship.isPrimaryPayer ? (
            <span data-testid="club-profile-ward-primary-payer">
              <StatusTag status="info">{t('people.guardianships.primaryPayer')}</StatusTag>
            </span>
          ) : null}
        </span>
      </div>
      <WardNotices ward={ward} />
      <InjectionSpot spotId="vereino:club:ward:groups" context={{ personId: ward.personId, variant: 'compact' }} />
      {ward.medical ? <WardMedicalChip personId={ward.personId} medical={ward.medical} /> : null}
      <WardConsentsDisclosure
        wardPersonId={ward.personId}
        consents={ward.guardianship.consents}
        timeZone={timeZone}
        texts={texts}
        imageOwner={guardianPersonId}
      />
    </li>
  )
}

/** "Wards and consents" — a guardian only (README M-10: for a person without children the section is hidden). */
function WardsSection({ profile }: { profile: MemberProfile }) {
  const t = useClubVocabularyT(useT(), apiCall)
  if (profile.wards.length === 0) return null
  return (
    <section
      id={PROFILE_SECTION_IDS.wards}
      aria-labelledby="club-profile-wards"
      className="bg-card flex scroll-mt-4 flex-col gap-4 rounded-lg border p-4"
      data-testid="club-profile-wards"
    >
      <h2 id="club-profile-wards" className="text-lg font-semibold">
        {t('people.club.profile.wards.title')}
      </h2>
      <ul className="flex flex-col gap-4">
        {profile.wards.map((ward) => (
          <WardEntry
            key={ward.personId}
            ward={ward}
            wardIds={profile.wards.map((entry) => entry.personId)}
            guardianPersonId={profile.person.id}
            timeZone={profile.club.timezone}
            texts={profile.consentTexts}
          />
        ))}
      </ul>
      <p className="text-muted-foreground max-w-prose text-xs">{t('people.club.profile.wards.changeHint')}</p>
    </section>
  )
}

function GuardianEntry({
  guardian,
  timeZone,
  texts,
}: {
  guardian: MemberGuardian
  timeZone: string
  texts?: ConsentTexts
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  return (
    <li className="flex flex-col gap-2 border-t pt-4 first:border-t-0 first:pt-0" data-testid="club-profile-guardian">
      <span className="font-semibold">
        {fullName(guardian)}{' '}
        <span className="text-muted-foreground text-sm font-normal">
          ({t(`people.guardianships.relation.${guardian.relation}`)})
        </span>
      </span>
      <ConsentList consents={guardian.consents} timeZone={timeZone} texts={texts} />
    </li>
  )
}

/** "My guardians" — a member who is a ward: who the guardians are and the consents, read-only (R10). */
function GuardiansSection({ profile }: { profile: MemberProfile }) {
  const t = useClubVocabularyT(useT(), apiCall)
  if (profile.guardians.length === 0) return null
  const names = profile.guardians.map((guardian) => fullName(guardian)).join(', ')
  return (
    <section
      aria-labelledby="club-profile-guardians"
      className="bg-card flex flex-col gap-4 rounded-lg border p-4"
      data-testid="club-profile-guardians"
    >
      <h2 id="club-profile-guardians" className="text-lg font-semibold">
        {t('people.club.profile.guardians.title')}
      </h2>
      <p className="max-w-prose text-sm">{t('people.club.profile.guardians.summary', { names })}</p>
      <ul className="flex flex-col gap-4">
        {profile.guardians.map((guardian) => (
          <GuardianEntry
            key={guardian.guardianshipId}
            guardian={guardian}
            timeZone={profile.club.timezone}
            texts={profile.consentTexts}
          />
        ))}
      </ul>
    </section>
  )
}

/**
 * "Your password has been changed." after `/club/profile/password` saved (#876): read from `?password=changed` (the
 * router's search parameters: after a client-side navigation `window.location` still shows the previous page while this
 * renders), kept once seen, and dropped from the address so a reload does not repeat it. A status region.
 */
function PasswordChangedNotice() {
  const t = useClubVocabularyT(useT(), apiCall)
  const searchParams = useSearchParams()
  const marked = hasPasswordChangedMarker(`?${searchParams.toString()}`)
  const [shown, setShown] = React.useState(marked)
  if (marked && !shown) setShown(true)
  React.useEffect(() => {
    if (!marked) return
    const { pathname, search, hash } = window.location
    window.history.replaceState(window.history.state, '', `${pathname}${withoutPasswordChangedMarker(search)}${hash}`)
  }, [marked])
  return (
    <div role="status">
      {shown ? (
        <Alert style="light" status="success" data-testid="club-profile-password-changed">
          <p>{t('people.club.profile.password.changed')}</p>
        </Alert>
      ) : null}
    </div>
  )
}

/** "Help" (#2051): the guide for the reader's role in the interface language, and the index of all guides. */
function HelpSection({ profile }: { profile: MemberProfile }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  // A guardian is a person with wards, whether or not the switcher lists the guardian context; a participant is a
  // member with an active participant membership today, who gets the guide for training yourself (#2134).
  const roles = [
    ...profile.contexts,
    ...(profile.wards.length > 0 ? ['guardian'] : []),
    ...(profile.isParticipant === true ? ['participant'] : []),
  ]
  const guideHref = clubHelpGuideHref(roles, locale)
  const linkClass = 'text-primary inline-flex min-h-11 items-center text-sm underline'
  const newTab = <span className="sr-only"> {t('people.club.profile.help.newTab')}</span>
  return (
    <section
      aria-labelledby="club-profile-help"
      className="bg-card flex flex-col gap-2 rounded-lg border p-4"
      data-testid="club-profile-help"
    >
      <h2 id="club-profile-help" className="text-lg font-semibold">
        {t('people.club.profile.help.title')}
      </h2>
      <p className="text-muted-foreground max-w-prose text-sm">{t('people.club.profile.help.lead')}</p>
      {guideHref ? (
        <a
          href={guideHref}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClass}
          data-testid="club-profile-help-guide"
        >
          {t('people.club.profile.help.guide')}
          {newTab}
        </a>
      ) : null}
      <a
        href={clubHelpIndexHref(locale)}
        target="_blank"
        rel="noopener noreferrer"
        className={linkClass}
        data-testid="club-profile-help-index"
      >
        {t('people.club.profile.help.index')}
        {newTab}
      </a>
    </section>
  )
}

function PasswordSection() {
  const t = useClubVocabularyT(useT(), apiCall)
  return (
    <section
      id={PROFILE_SECTION_IDS.account}
      aria-labelledby="club-profile-password"
      className="bg-card flex scroll-mt-4 flex-col gap-2 rounded-lg border p-4"
    >
      <h2 id="club-profile-password" className="text-lg font-semibold">
        {t('people.club.profile.password.title')}
      </h2>
      <Link
        href={CHANGE_PASSWORD_HREF}
        className="text-primary inline-flex min-h-11 items-center text-sm underline"
        data-testid="club-profile-change-password"
      >
        {t('people.club.profile.password.change')}
      </Link>
    </section>
  )
}

/** "Leave the club" (people life-cycle spec M-10 row, #306): the link to `/club/profile/leave`; a minor has none. */
function LeaveSection({ profile }: { profile: MemberProfile }) {
  const t = useClubVocabularyT(useT(), apiCall)
  if (!mayFileDepartureRequest(profile.person.birthDate, calendarDateInZone(new Date(), profile.club.timezone))) {
    return null
  }
  return (
    <section aria-labelledby="club-profile-leave" className="bg-card flex flex-col gap-2 rounded-lg border p-4">
      <h2 id="club-profile-leave" className="text-lg font-semibold">
        {t('people.club.leave.title')}
      </h2>
      <p className="text-muted-foreground max-w-prose text-sm">{t('people.club.profile.leave.lead')}</p>
      <Link
        href={CLUB_LEAVE_HREF}
        className="text-primary inline-flex min-h-11 items-center text-sm underline"
        data-testid="club-profile-leave"
      >
        {t('people.club.profile.leave.link')}
      </Link>
    </section>
  )
}

/** "Delete account" (Google Play spec REQ-GP06, #1192): the link to `/club/profile/delete-account`, for every member. */
function DeleteAccountSection() {
  const t = useClubVocabularyT(useT(), apiCall)
  return (
    <section
      aria-labelledby="club-profile-delete-account"
      className="bg-card flex flex-col gap-2 rounded-lg border p-4"
    >
      <h2 id="club-profile-delete-account" className="text-lg font-semibold">
        {t('people.club.deleteAccount.title')}
      </h2>
      <p className="text-muted-foreground max-w-prose text-sm">{t('people.club.profile.deleteAccount.lead')}</p>
      <Link
        href={CLUB_DELETE_ACCOUNT_HREF}
        className="text-primary inline-flex min-h-11 items-center text-sm underline"
        data-testid="club-profile-delete-account"
      >
        {t('people.club.profile.deleteAccount.link')}
      </Link>
    </section>
  )
}

export function ClubProfilePage() {
  // Keyed by the lock token: a saved or reloaded profile starts the form from the stored values.
  return (
    <ClubFrame skeleton="fields">
      {(profile) => (
        <div className="flex flex-col gap-6">
          <ProfileJumpList profile={profile} />
          <PasswordChangedNotice />
          <OwnLifeCycleNotice profile={profile} />
          <ProfileForm key={profile.person.updatedAt ?? profile.person.id} profile={profile} />
          <ThemeSection />
          <OwnConsentsSection profile={profile} />
          {profile.medical ? (
            <MedicalSection
              key={profile.medical.updatedAt ?? profile.person.id}
              personId={profile.person.id}
              medical={profile.medical}
              consent={profile.ownConsents?.medical}
              consentTarget={{
                url: OWN_CONSENTS_API,
                method: 'PUT',
                body: (granted) => ({ changes: { medical: granted } }),
                lockToken: profile.person.updatedAt,
              }}
              timeZone={profile.club.timezone}
              texts={profile.consentTexts}
              neutralWhenMissing={profile.isParticipant !== true}
            />
          ) : null}
          <WardsSection profile={profile} />
          <GuardiansSection profile={profile} />
          {/* Sections of other modules (web push spec Q-WP02 item 2, #1123: "Notifications" of `web_push`). */}
          <InjectionSpot spotId="vereino:club:profile:sections" context={{}} />
          <HelpSection profile={profile} />
          <PasswordSection />
          <InjectionSpot spotId="vereino:club:profile:sign-in" context={{}} />
          <LeaveSection profile={profile} />
          <DeleteAccountSection />
        </div>
      )}
    </ClubFrame>
  )
}
