'use client'
// The "PZPN (SZSP)" card of a school session in the panel's session record (SZSP copy view spec phase 2, REQ-SZ05,
// REQ-SZ06; #1021): the session's own SZSP type and subtype (or the series' pair it inherits), the warnings for an
// entry SZSP would reject, and "Save" — `PATCH /api/activities/occurrences/{id}` with the pair only, against the
// session's lock token, so the session stays in its series. A change made meanwhile shows the shared conflict bar.
import * as React from 'react'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCallOrThrow, withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import type { SzspEntry, SzspSelection } from '../lib/szsp-dictionary'
import { SzspTypeFields } from './SzspTypeFields'

/** The `szsp` block of a session read (`GET /api/activities/occurrences/{id}`, `GET /api/activities/calendar/{id}`). */
export type SessionSzspView = {
  kind: string
  session: SzspSelection
  series: SzspSelection
  type: string | null
  subtype: string | null
  typeSource: 'session' | 'series' | 'default' | null
  billable: boolean | null
  warnings: string[]
  dictionary: SzspEntry[]
}

/** Minutes between two ISO instants; null when either is missing. */
export function sessionMinutes(startAt: string | null | undefined, endAt: string | null | undefined): number | null {
  if (!startAt || !endAt) return null
  return Math.round((new Date(endAt).getTime() - new Date(startAt).getTime()) / 60_000)
}

export function SzspSessionCard({
  occurrenceId,
  updatedAt,
  szsp,
  durationMinutes,
  editable,
  onSaved,
}: {
  occurrenceId: string
  updatedAt: string
  szsp: SessionSzspView
  durationMinutes: number | null
  editable: boolean
  onSaved: () => Promise<void>
}) {
  const t = useT()
  const [value, setValue] = React.useState<SzspSelection>(szsp.session)
  const [pending, setPending] = React.useState(false)
  const dirty = value.type !== szsp.session.type || value.subtype !== szsp.session.subtype
  const save = async () => {
    setPending(true)
    try {
      await withScopedApiRequestHeaders(buildOptimisticLockHeader(updatedAt), () =>
        apiCallOrThrow(
          `/api/activities/occurrences/${encodeURIComponent(occurrenceId)}`,
          {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ szspEventType: value.type, szspEventSubtype: value.subtype }),
          },
          { errorMessage: t('activities.szsp.errors.save') },
        ),
      )
      flash(t('activities.szsp.saved'), 'success')
      await onSaved()
    } catch (error: unknown) {
      if (surfaceRecordConflict(error, t, { onRefresh: () => void onSaved() })) return
      flash(error instanceof Error && error.message ? error.message : t('activities.szsp.errors.save'), 'error')
    } finally {
      setPending(false)
    }
  }
  return (
    <section
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      aria-labelledby="occurrence-szsp"
      data-testid="occurrence-szsp"
    >
      <h2 id="occurrence-szsp" className="text-lg font-semibold">
        {t('activities.szsp.groupTitle')}
      </h2>
      <p className="text-muted-foreground text-sm">{t('activities.szsp.groupHelp')}</p>
      <SzspTypeFields
        dictionary={szsp.dictionary}
        value={value}
        onChange={setValue}
        inherited={szsp.series}
        kind={szsp.kind}
        durationMinutes={durationMinutes}
        stored={szsp.session}
        disabled={!editable || pending}
        idPrefix="occurrence"
      />
      {editable ? (
        <div className="flex justify-end">
          <Button
            type="button"
            onClick={() => void save()}
            disabled={!dirty || pending}
            data-testid="occurrence-szsp-save"
          >
            {pending ? t('activities.common.saving') : t('activities.common.save')}
          </Button>
        </div>
      ) : null}
    </section>
  )
}
