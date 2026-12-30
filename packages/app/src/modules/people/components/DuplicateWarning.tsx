'use client'
// The "possible duplicate" warning of a person added by hand (#2098, gap analysis round 4 P45): on the panel person
// form and in the in-place create of the add-guardian flow. While the user types, it asks
// `POST /api/people/persons/duplicates` (debounced, only once a name with a whole birth date, an e-mail or a phone can
// match — `duplicatePreviewQuery`) and lists the persons of the club the user may read who may be the same, each a link
// to the record in a new tab, so the form keeps what was typed. A warning only: saving is never blocked, and a failed
// read shows nothing. The caller renders it only for a user who may add persons (`people.manage`).
import * as React from 'react'
import { Alert, AlertDescription, AlertTitle } from '@open-mercato/ui/primitives/alert'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { duplicatePreviewQuery, type DuplicateReason } from '../lib/duplicate-candidates'
import { personName, personRecordHref } from './client-helpers'

/** Waits this long after the last keystroke before asking. */
const DEBOUNCE_MS = 400

type DuplicateItem = {
  id: string
  firstName: string
  lastName: string
  birthDate: string | null
  leftOn: string | null
  reasons: DuplicateReason[]
}

type Found = { key: string; items: DuplicateItem[] }

/** The candidates for the current values; empty while nothing can match, before the answer, or after a failed read. */
function useDuplicateCandidates(values: Readonly<Record<string, unknown>>): DuplicateItem[] {
  const query = duplicatePreviewQuery(values)
  const key = query ? JSON.stringify(query) : null
  const [found, setFound] = React.useState<Found | null>(null)
  React.useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void apiCall<{ items?: DuplicateItem[] }>('/api/people/persons/duplicates', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: key,
        signal: controller.signal,
      })
        .then((call) => {
          if (!controller.signal.aborted) setFound({ key, items: call.ok ? (call.result?.items ?? []) : [] })
        })
        .catch(() => {
          if (!controller.signal.aborted) setFound({ key, items: [] })
        })
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key])
  return key && found?.key === key ? found.items : []
}

export function DuplicateWarning({
  values,
  testId = 'people-duplicate-warning',
}: {
  values: Readonly<Record<string, unknown>>
  testId?: string
}) {
  const t = useT()
  const items = useDuplicateCandidates(values)
  if (items.length === 0) return null
  return (
    <Alert style="lighter" status="warning" data-testid={testId}>
      <AlertTitle>{t('people.duplicates.title')}</AlertTitle>
      <AlertDescription>
        <p>{t('people.duplicates.help')}</p>
        <ul className="mt-2 flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.id} data-testid={`${testId}-item`} data-person-id={item.id}>
              <a
                className="font-medium underline underline-offset-4"
                href={personRecordHref(item.id)}
                target="_blank"
                rel="noopener noreferrer"
              >
                {personName(item) || t('people.common.empty')}
                <span className="sr-only">{` (${t('people.duplicates.newTab')})`}</span>
              </a>
              <span className="text-muted-foreground text-xs">
                {[
                  item.birthDate,
                  item.reasons.map((reason) => t(`people.duplicates.reason.${reason}`)).join(', '),
                  item.leftOn ? t('people.duplicates.former') : null,
                ]
                  .filter(Boolean)
                  .map((part) => ` · ${String(part)}`)
                  .join('')}
              </span>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}
