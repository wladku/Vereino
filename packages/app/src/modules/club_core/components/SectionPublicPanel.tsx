'use client'
// The "Public page" group of the section edit page (club spec UI table, DD-29, glossary *Section*; #29): the public
// switch, the slug, the description, the conditions and the contact written for publication. Edited by the club
// administrator or the section's coordinator through `PUT /api/club_core/sections/{id}/public`; the form sends the
// section's lock token (`initialValues.updatedAt`). The contact is business contact data for publication, never read
// from the people records. A link opens the public page when the section is public. The short description (at most
// 160 characters) is the section's tile text on the public club page (UX parity spec REQ-U02, Q-U10). "Accepts online
// applications" (sign-up form spec REQ-J01, B-J2) turns the section's sign-up form on; it is shown since phase 3
// (#800), when an application can be accepted. Since #1403 the page's full address shows under the form: a link with Copy
// and Share once the saved section is public on a club page that is on, else greyed out with the reason.
import * as React from 'react'
import { CrudForm, type CrudField, type CrudFormGroup } from '@open-mercato/ui/backend/CrudForm'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCallOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { clubPageAddress, type ClubAddressBase } from '@vereino/core'
import { ShareableAddress, shareableAddressLabels } from '@vereino/ui'
import { textOrNull } from './client-helpers'
import type { SectionRow } from './sections-shared'

type PublicFormValues = {
  isPublic: boolean
  acceptsApplications?: boolean
  publicSlug: string
  shortDescription: string
  publicDescription: string
  publicConditions: string
  publicContactName: string
  publicContactEmail: string
  publicContactPhone: string
  updatedAt?: string | null
}

export function SectionPublicPanel({
  section,
  club,
  onChanged,
}: {
  section: SectionRow
  /** The club's public address; null while the club has no page address. */
  club: { publicSlug: string; addressBase: ClubAddressBase; pageEnabled: boolean } | null
  onChanged: () => Promise<void>
}) {
  const t = useT()
  const fields = React.useMemo<CrudField[]>(
    () => [
      {
        id: 'isPublic',
        label: t('club_core.sections.public.fields.isPublic'),
        type: 'checkbox',
        description: t('club_core.sections.public.fields.isPublic.help'),
      },
      {
        id: 'publicSlug',
        label: t('club_core.sections.public.fields.publicSlug'),
        type: 'text',
        maxLength: 60,
        description: t('club_core.sections.public.fields.publicSlug.help'),
      },
      {
        id: 'shortDescription',
        label: t('club_core.sections.public.fields.shortDescription'),
        type: 'textarea',
        maxLength: 160,
        description: t('club_core.sections.public.fields.shortDescription.help'),
      },
      {
        id: 'acceptsApplications',
        label: t('club_core.sections.public.fields.acceptsApplications'),
        type: 'checkbox',
        description: t('club_core.sections.public.fields.acceptsApplications.help'),
      },
      {
        id: 'publicDescription',
        label: t('club_core.sections.public.fields.publicDescription'),
        type: 'textarea',
        description: t('club_core.sections.public.fields.publicDescription.help'),
      },
      {
        id: 'publicConditions',
        label: t('club_core.sections.public.fields.publicConditions'),
        type: 'textarea',
        description: t('club_core.sections.public.fields.publicConditions.help'),
      },
      { id: 'publicContactName', label: t('club_core.sections.public.fields.publicContactName'), type: 'text' },
      { id: 'publicContactEmail', label: t('club_core.sections.public.fields.publicContactEmail'), type: 'text' },
      { id: 'publicContactPhone', label: t('club_core.sections.public.fields.publicContactPhone'), type: 'text' },
    ],
    [t],
  )
  const groups = React.useMemo<CrudFormGroup[]>(
    () => [
      {
        id: 'public',
        title: t('club_core.sections.public.groups.page'),
        column: 1,
        fields: [
          'isPublic',
          'publicSlug',
          'shortDescription',
          'publicDescription',
          'publicConditions',
          'acceptsApplications',
        ],
      },
      {
        id: 'contact',
        title: t('club_core.sections.public.groups.contact'),
        description: t('club_core.sections.public.groups.contact.help'),
        column: 2,
        fields: ['publicContactName', 'publicContactEmail', 'publicContactPhone'],
      },
    ],
    [t],
  )
  const publicUrl =
    club && section.publicSlug
      ? clubPageAddress(
          club.addressBase,
          club.publicSlug,
          `/sections/${encodeURIComponent(section.publicSlug)}`,
          typeof window === 'undefined' ? null : window.location.origin,
        )
      : null
  const available = publicUrl !== null && section.isPublic && club?.pageEnabled === true

  return (
    <div className="flex flex-col gap-2" data-testid="section-public-panel">
      <CrudForm<PublicFormValues>
        key={section.updatedAt ?? section.id}
        title={t('club_core.sections.public.title')}
        fields={fields}
        groups={groups}
        initialValues={{
          isPublic: section.isPublic,
          acceptsApplications: section.acceptsApplications ?? false,
          publicSlug: section.publicSlug ?? '',
          shortDescription: section.shortDescription ?? '',
          publicDescription: section.publicDescription ?? '',
          publicConditions: section.publicConditions ?? '',
          publicContactName: section.publicContactName ?? '',
          publicContactEmail: section.publicContactEmail ?? '',
          publicContactPhone: section.publicContactPhone ?? '',
          updatedAt: section.updatedAt,
        }}
        submitLabel={t('club_core.sections.public.save')}
        onSubmit={async (values) => {
          await apiCallOrThrow(
            `/api/club_core/sections/${section.id}/public`,
            {
              method: 'PUT',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                isPublic: values.isPublic,
                acceptsApplications: values.acceptsApplications === true,
                publicSlug: textOrNull(values.publicSlug),
                shortDescription: textOrNull(values.shortDescription),
                publicDescription: textOrNull(values.publicDescription),
                publicConditions: textOrNull(values.publicConditions),
                publicContactName: textOrNull(values.publicContactName),
                publicContactEmail: textOrNull(values.publicContactEmail),
                publicContactPhone: textOrNull(values.publicContactPhone),
              }),
            },
            { errorMessage: t('club_core.sections.public.errors.save') },
          )
          flash(t('club_core.sections.public.flash.saved'), 'success')
          await onChanged()
        }}
      />
      {publicUrl ? (
        <ShareableAddress
          url={publicUrl}
          available={available}
          reason={available ? null : t('club_core.sections.public.address.notYet')}
          labels={shareableAddressLabels(t, t('club_core.sections.public.address'))}
          title={section.name ?? undefined}
          notify={flash}
          testId="section-public"
        />
      ) : null}
    </div>
  )
}
