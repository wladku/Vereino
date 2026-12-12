'use client'
// `/backend/club/publication` (club spec UI table, glossary *Publication*, REQ-025; #29): the club page switch, the
// club's public slug, description and phone, the rules and privacy-policy links of the page footer (#195), and one
// switch per block with a description of its effect — everything off by default. Saved through
// `PUT /api/club_core/settings` (`publication` needs `club_core.publication.manage`) with the settings lock token.
// Blocks of modules that do not exist yet are stored and take effect when the module arrives (prices, instructors,
// places calendar, online requests). Since #87 the public address is always shown, and "Preview" is disabled with its
// reason while the page is off or has no slug. Since #262 (navigation spec REQ-N12, DD-N13) online requests need the
// facility calendar: turning requests on without it is refused on the field, and turning the calendar off asks first
// and turns requests off in the same save. Since #1403 the address is the full one (the club's own address where a club
// domain is configured), a link with Copy and Share, shown live under the slug field as it is typed. Since #1457 a hint
// above the form names the footer links still empty, which the public page and the sign-up form would show.
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CrudForm,
  type CrudCustomFieldRenderProps,
  type CrudField,
  type CrudFormGroup,
} from '@open-mercato/ui/backend/CrudForm'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { Alert, AlertDescription, AlertTitle } from '@open-mercato/ui/primitives/alert'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCallOrThrow, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { createCrudFormError } from '@open-mercato/ui/backend/utils/serverErrors'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { clubPageAddress, type ClubAddressBase } from '@vereino/core'
import { ShareableAddress, shareableAddressLabels } from '@vereino/ui'
import {
  PUBLICATION_BLOCKS,
  PUBLIC_LINK_MAX_LENGTH,
  clubPagePreview,
  isPublicLinkUrl,
  publicationRequestsProblem,
  turnsCalendarOffWithRequests,
  type Publication,
} from '../lib/publication'
import { errorMessage, textOrNull } from './client-helpers'

const SETTINGS_API = '/api/club_core/settings'

type SettingsResponse = {
  clubName?: string | null
  addressBase: ClubAddressBase
  publicSlug: string | null
  publicDescription: string | null
  contactPhone: string | null
  rulesUrl: string | null
  privacyPolicyUrl: string | null
  publication: Publication
  updatedAt: string | null
}

type FormValues = Record<string, unknown> & { updatedAt: string | null }

const blockField = (block: string) => `block_${block}`

const LINK_FIELDS = ['rulesUrl', 'privacyPolicyUrl'] as const

/** The browser's own origin, the last fallback of a full address (none while rendering on the server). */
const browserOrigin = (): string | null => (typeof window === 'undefined' ? null : window.location.origin)

/**
 * The club page's full address under the slug field, live as the slug is typed (#1403). It is a link with Copy and Share
 * only for the saved slug of a page that is on; otherwise the address it will have shows greyed out with the reason.
 */
function publicAddressField(settings: SettingsResponse) {
  return function PublicAddress({ values }: CrudCustomFieldRenderProps) {
    const t = useT()
    const typed = typeof values?.publicSlug === 'string' ? values.publicSlug.trim().toLowerCase() : ''
    const preview = clubPagePreview({
      enabled: settings.publication.enabled && typed === settings.publicSlug,
      publicSlug: typed === '' ? null : typed,
    })
    const url = clubPageAddress(settings.addressBase, typed, '', browserOrigin())
    return (
      <ShareableAddress
        url={url}
        available={preview.href !== null}
        reason={preview.disabledReason ? t(`club_core.publication.preview.disabled.${preview.disabledReason}`) : null}
        labels={shareableAddressLabels(t)}
        title={settings.clubName ?? undefined}
        notify={flash}
        testId="publication-public"
      />
    )
  }
}

export function PublicationForm() {
  const t = useT()
  const queryClient = useQueryClient()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const { data: settings, error } = useQuery({
    queryKey: ['club_core-settings'],
    queryFn: () => readApiResultOrThrow<SettingsResponse>(SETTINGS_API),
  })

  const PublicAddress = React.useMemo(() => (settings ? publicAddressField(settings) : null), [settings])
  const fields = React.useMemo<CrudField[]>(
    () => [
      {
        id: 'enabled',
        label: t('club_core.publication.fields.enabled'),
        type: 'checkbox',
        description: t('club_core.publication.fields.enabled.help'),
      },
      {
        id: 'publicSlug',
        label: t('club_core.publication.fields.publicSlug'),
        type: 'text',
        maxLength: 60,
        description: t('club_core.publication.fields.publicSlug.help'),
      },
      ...(PublicAddress
        ? [
            {
              id: 'publicAddress',
              label: t('club_core.publication.fields.address'),
              type: 'custom',
              component: PublicAddress,
            } satisfies CrudField,
          ]
        : []),
      {
        id: 'publicDescription',
        label: t('club_core.publication.fields.publicDescription'),
        type: 'textarea',
      },
      {
        id: 'contactPhone',
        label: t('club_core.publication.fields.contactPhone'),
        type: 'text',
        description: t('club_core.publication.fields.contactPhone.help'),
      },
      ...LINK_FIELDS.map<CrudField>((field) => ({
        id: field,
        label: t(`club_core.publication.fields.${field}`),
        type: 'text',
        maxLength: PUBLIC_LINK_MAX_LENGTH,
        placeholder: 'https://',
        description: t(`club_core.publication.fields.${field}.help`),
      })),
      ...PUBLICATION_BLOCKS.map<CrudField>((block) => ({
        id: blockField(block),
        label: t(`club_core.publication.blocks.${block}`),
        type: 'checkbox',
        description: t(`club_core.publication.blocks.${block}.help`),
      })),
    ],
    [t, PublicAddress],
  )
  const groups = React.useMemo<CrudFormGroup[]>(
    () => [
      {
        id: 'page',
        title: t('club_core.publication.groups.page'),
        column: 1,
        fields: ['enabled', 'publicSlug', 'publicAddress', 'publicDescription', 'contactPhone', ...LINK_FIELDS],
      },
      {
        id: 'blocks',
        title: t('club_core.publication.groups.blocks'),
        description: t('club_core.publication.groups.blocks.help'),
        column: 2,
        fields: PUBLICATION_BLOCKS.map(blockField),
      },
    ],
    [t],
  )

  if (error) return <ErrorMessage label={errorMessage(error, t('club_core.publication.errors.load'))} />
  if (!settings) return <LoadingMessage label={t('club_core.publication.loading')} />

  const initialValues: FormValues = {
    enabled: settings.publication.enabled,
    publicSlug: settings.publicSlug ?? '',
    publicDescription: settings.publicDescription ?? '',
    contactPhone: settings.contactPhone ?? '',
    rulesUrl: settings.rulesUrl ?? '',
    privacyPolicyUrl: settings.privacyPolicyUrl ?? '',
    updatedAt: settings.updatedAt,
  }
  for (const block of PUBLICATION_BLOCKS) initialValues[blockField(block)] = settings.publication.blocks[block]
  // The saved links that are still empty (#1457): the public page and the sign-up form show no rules link without
  // one, and the default Vereino notice instead of the club's own privacy policy.
  const missingLinks = LINK_FIELDS.filter((field) => !settings[field])

  return (
    <div className="flex flex-col gap-3">
      {missingLinks.length > 0 ? (
        <Alert style="light" status="information" data-testid="publication-links-hint">
          <AlertTitle>{t('club_core.publication.linksHint.title')}</AlertTitle>
          <AlertDescription>
            <ul className="list-disc ps-5">
              {missingLinks.map((field) => (
                <li key={field} data-testid={`publication-links-hint-${field}`}>
                  {t(`club_core.publication.linksHint.${field}`)}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
      <CrudForm<FormValues>
        key={settings.updatedAt ?? 'defaults'}
        title={t('club_core.publication.title')}
        titleHeadingLevel={1}
        fields={fields}
        groups={groups}
        initialValues={initialValues}
        submitLabel={t('club_core.publication.save')}
        onSubmit={async (values) => {
          // A footer link must be a full http(s) address (`isPublicLinkUrl`); the API refuses anything else with 400.
          const links = Object.fromEntries(LINK_FIELDS.map((field) => [field, textOrNull(values[field])]))
          const invalid = LINK_FIELDS.filter((field) => {
            const value = links[field]
            return value !== null && !isPublicLinkUrl(value)
          })
          if (invalid.length > 0) {
            const message = t('club_core.publication.errors.linkInvalid')
            throw createCrudFormError(message, Object.fromEntries(invalid.map((field) => [field, message])))
          }
          const blocks = Object.fromEntries(
            PUBLICATION_BLOCKS.map((block) => [block, values[blockField(block)] === true]),
          ) as Publication['blocks']
          const next: Publication = { enabled: values.enabled === true, blocks }
          if (turnsCalendarOffWithRequests(settings.publication, next)) {
            const confirmed = await confirm({
              title: t('club_core.publication.confirm.calendarOff'),
              text: t('club_core.publication.confirm.calendarOffText'),
              confirmText: t('club_core.publication.confirm.calendarOffConfirm'),
            })
            if (!confirmed) {
              // Nothing is saved: a thrown error keeps the form dirty and says why, where a plain return would
              // count as a successful save and mark the edits clean.
              const message = t('club_core.errors.publication_requests_need_calendar')
              throw createCrudFormError(message, { [blockField('places_calendar')]: message })
            }
            blocks.online_requests = false
          }
          const requestsField = blockField('online_requests')
          if (publicationRequestsProblem(settings.publication, next)) {
            const message = t('club_core.errors.publication_requests_need_calendar')
            throw createCrudFormError(message, { [requestsField]: message })
          }
          await apiCallOrThrow(
            SETTINGS_API,
            {
              method: 'PUT',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                publicSlug: textOrNull(values.publicSlug),
                publicDescription: textOrNull(values.publicDescription),
                contactPhone: textOrNull(values.contactPhone),
                ...links,
                publication: next,
              }),
            },
            { errorMessage: t('club_core.publication.errors.save') },
          ).catch((cause: unknown) => {
            // The API names the block (`online_requests`); the form's field is `block_online_requests`.
            const fieldErrors = (cause as { fieldErrors?: Record<string, string> } | null)?.fieldErrors
            const message = fieldErrors?.online_requests
            if (message) throw createCrudFormError(message, { [requestsField]: message })
            throw cause
          })
          flash(t('club_core.publication.flash.saved'), 'success')
          await queryClient.invalidateQueries({ queryKey: ['club_core-settings'] })
        }}
      />
      {ConfirmDialogElement}
    </div>
  )
}
