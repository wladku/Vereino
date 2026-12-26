// The notice of `training` (season plan and inspection pack spec phase 3, *Outline review* → "Return with a note", AF-4;
// #2028): a coordinator returned an outline with a note, so its author is told in the app. Delivered in-app only (the
// recipient carries no e-mail channel); the in-app notice shows the generic keys of the `training.outline_returned`
// notification type and links to the outline, where the note is. This copy serves only the e-mail render the dispatch
// requires of a template. It names no topic and no note. On the dispatch worker's import graph: no `.tsx`.
import * as React from 'react'
import { z } from 'zod'
import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'
import { defineEmailTemplate } from '@/modules/foundation'

const h = React.createElement

export const OUTLINE_RETURNED_TEMPLATE = 'training.outline_returned'

/** The outline page of the member area. */
export function outlinePath(outlineId: string): string {
  return `/club/training/outlines/${outlineId}`
}

const outlineReturnedParams = z.object({ outlineId: z.uuid() }).strict()

export type OutlineReturnedParams = z.output<typeof outlineReturnedParams>

function lead(t: TranslateWithFallbackFn): string {
  return t(
    'training.email.outlineReturned.lead',
    'The coordinator returned your training outline with a note. Open it to read the note.',
  )
}

export const outlineReturnedTemplate = defineEmailTemplate<OutlineReturnedParams>({
  id: OUTLINE_RETURNED_TEMPLATE,
  notificationType: OUTLINE_RETURNED_TEMPLATE,
  optOut: 'never',
  params: outlineReturnedParams,
  subject: (t) => t('training.email.outlineReturned.subject', 'Training outline returned'),
  body: (t) => h('div', null, h('p', { style: { margin: '0 0 8px' } }, lead(t))),
  text: (t) => lead(t),
  actionLabel: (t) => t('training.email.outlineReturned.action', 'Open the outline'),
  link: (params) => outlinePath(params.outlineId),
  inAppLink: (params) => outlinePath(params.outlineId),
})
