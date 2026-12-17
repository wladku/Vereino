// The e-mail template of `club_documents` (foundation III P-31; participation declarations spec *Events, Jobs,
// Notifications*, REQ-PD07; #1697): "the club asks you to confirm a document", sent with its in-app twin of the same
// notification type to each confirmer of a missing subject, transactional (`optOut: 'never'`). It names the document
// title and the first names of the wards (an adult's own reminder names nobody), with a link to `/club/documents`. The
// push copy is generic (`web_push` allow-list, D-053). On the dispatch worker's import graph: no `.tsx`.
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { defineEmailTemplate } from '@/modules/foundation'

const h = React.createElement

export const CONFIRMATION_REQUESTED_TEMPLATE = 'club_documents.confirmation_requested'

export const DOCUMENTS_PATH = '/club/documents'

export const confirmationRequestedParams = z
  .object({
    documentId: z.uuid(),
    documentTitle: z.string().min(1).max(120),
    /** The first names of the wards the recipient confirms for; empty for an adult's own reminder. */
    wardFirstNames: z.array(z.string().max(80)).max(20),
  })
  .strict()
export type ConfirmationRequestedParams = z.output<typeof confirmationRequestedParams>

function subject(t: TranslateWithFallbackFn, params: ConfirmationRequestedParams): string {
  return t('club_documents.email.confirmation_requested.subject', 'Please confirm: {title}', {
    title: params.documentTitle,
  })
}

function lead(t: TranslateWithFallbackFn, params: ConfirmationRequestedParams): string {
  if (params.wardFirstNames.length === 0) {
    return t(
      'club_documents.email.confirmation_requested.leadSelf',
      'The club asks you to read and confirm this document.',
    )
  }
  return t(
    'club_documents.email.confirmation_requested.leadWards',
    'The club asks you to read and confirm this document for: {names}.',
    { names: params.wardFirstNames.join(', ') },
  )
}

export const CONFIRMATION_REQUESTED_EMAIL = defineEmailTemplate<ConfirmationRequestedParams>({
  id: CONFIRMATION_REQUESTED_TEMPLATE,
  notificationType: CONFIRMATION_REQUESTED_TEMPLATE,
  optOut: 'never',
  params: confirmationRequestedParams,
  subject: (t, params) => subject(t, params),
  preheader: (t, params) => lead(t, params),
  body: (t, params) =>
    h(
      'div',
      null,
      h('p', { style: { margin: '0 0 12px', fontWeight: 600 } }, params.documentTitle),
      h('p', { style: { margin: '0 0 8px' } }, lead(t, params)),
    ),
  text: (t, params) => [params.documentTitle, '', lead(t, params)].join('\n'),
  actionLabel: (t) => t('club_documents.email.action', 'Open documents'),
  link: (params) => `${DOCUMENTS_PATH}/${params.documentId}`,
  inAppLink: (params) => `${DOCUMENTS_PATH}/${params.documentId}`,
})
