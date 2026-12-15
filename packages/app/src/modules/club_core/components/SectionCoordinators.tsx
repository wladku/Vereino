'use client'
// The coordinators panel of the section edit page (club spec UI table, J-001 step 1). Coordinators are `people` role
// assignments (`coordinator` + `section_id`): the panel reads them from the section's `people` enrichment and writes
// them through the existing `/api/people/role-assignments` routes — `club_core` imports nothing of `people`. An
// assignment may carry an end date ("until", the route's `validTo`; UX parity spec REQ-U02). Navigation spec REQ-N12
// (#262): the picker lists adults only (`ageFrom=18`; the command refuses a minor with 422 `role_requires_adult`), and
// the section's coordinator sees the panel read-only — the list without the assign and end actions.
import * as React from 'react'
import { LookupSelect, type LookupSelectItem } from '@open-mercato/ui/backend/inputs'
import { SectionHeader } from '@open-mercato/ui/backend/SectionHeader'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import {
  apiCallOrThrow,
  readApiResultOrThrow,
  withScopedApiRequestHeaders,
} from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { formatCalendarDate } from '../lib/display-format'
import { errorMessage } from './client-helpers'
import { coordinatorName, type SectionCoordinatorView, type SectionRow } from './sections-shared'
import { StatusTag, useClubToday } from '@vereino/ui'

type PersonItem = { id: string; firstName: string | null; lastName: string | null; birthDate: string | null }

/**
 * The coordinator candidates of a search: adults only (`ageFrom=18`), by last name, 20 at a time; the subtitle is the
 * birth date in the reader's language (#1577).
 */
export async function fetchCoordinatorCandidates(query: string, locale: string): Promise<LookupSelectItem[]> {
  const params = new URLSearchParams({ pageSize: '20', ageFrom: '18' })
  if (query.trim()) params.set('lastName', query.trim())
  const data = await readApiResultOrThrow<{ items?: PersonItem[] }>(`/api/people/persons?${params.toString()}`)
  return (data.items ?? []).map((person) => ({
    id: person.id,
    title: coordinatorName(person),
    subtitle: person.birthDate ? formatCalendarDate(person.birthDate, locale) : null,
  }))
}

/** The adult person picker of a coordinator (the panel below and "Add section"). */
export function CoordinatorPicker({
  value,
  onChange,
  disabled,
}: {
  value: string | null
  onChange: (value: string | null) => void
  disabled?: boolean
}) {
  const t = useT()
  const locale = useLocale()
  const fetchItems = React.useCallback((query: string) => fetchCoordinatorCandidates(query, locale), [locale])
  return (
    <LookupSelect
      value={value}
      onChange={onChange}
      fetchItems={fetchItems}
      minQuery={0}
      placeholder={t('club_core.coordinators.fields.person.placeholder')}
      searchPlaceholder={t('club_core.coordinators.fields.person.search')}
      emptyLabel={t('club_core.coordinators.fields.person.empty')}
      loadingLabel={t('club_core.common.loading')}
      clearLabel={t('club_core.common.clear')}
      selectLabel={t('club_core.common.select')}
      selectedLabel={t('club_core.common.selected')}
      disabled={disabled}
    />
  )
}

export function SectionCoordinators({
  section,
  onChanged,
  readOnly = false,
}: {
  section: SectionRow
  onChanged: () => Promise<void>
  /** The section's coordinator reads the list; only the club administrator assigns and ends (#262). */
  readOnly?: boolean
}) {
  const t = useT()
  const locale = useLocale()
  const today = useClubToday()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [personId, setPersonId] = React.useState<string | null>(null)
  const [validFrom, setValidFrom] = React.useState(today)
  const [validTo, setValidTo] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const enrichment = section._people

  const assign = async () => {
    if (!personId) return
    setBusy(true)
    try {
      await apiCallOrThrow(
        '/api/people/role-assignments',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            personId,
            role: 'coordinator',
            sectionId: section.id,
            validFrom,
            ...(validTo ? { validTo } : {}),
          }),
        },
        { errorMessage: t('club_core.coordinators.errors.assign') },
      )
      flash(t('club_core.coordinators.flash.assigned'), 'success')
      setPersonId(null)
      setValidTo('')
      await onChanged()
    } catch (error: unknown) {
      flash(errorMessage(error, t('club_core.coordinators.errors.assign')), 'error')
    } finally {
      setBusy(false)
    }
  }

  const end = async (coordinator: SectionCoordinatorView) => {
    const confirmed = await confirm({
      title: t('club_core.coordinators.confirm.end'),
      text: coordinatorName(coordinator),
      variant: 'destructive',
    })
    if (!confirmed) return
    setBusy(true)
    try {
      await withScopedApiRequestHeaders(buildOptimisticLockHeader(coordinator.updatedAt), () =>
        apiCallOrThrow(
          `/api/people/role-assignments/${coordinator.assignmentId}/end`,
          { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) },
          { errorMessage: t('club_core.coordinators.errors.end') },
        ),
      )
      flash(t('club_core.coordinators.flash.ended'), 'success')
    } catch (error: unknown) {
      if (!surfaceRecordConflict(error, t)) flash(errorMessage(error, t('club_core.coordinators.errors.end')), 'error')
    } finally {
      setBusy(false)
      await onChanged()
    }
  }

  return (
    <section
      className="bg-card flex flex-col gap-4 rounded-lg border p-4"
      aria-label={t('club_core.coordinators.title')}
    >
      <SectionHeader title={t('club_core.coordinators.title')} count={enrichment?.coordinators.length} />
      {!enrichment ? (
        <p className="text-muted-foreground text-sm">{t('club_core.coordinators.unavailable')}</p>
      ) : (
        <>
          {enrichment.coordinatorMissing ? (
            <div>
              <StatusTag status="warning">{t('club_core.sections.noCoordinator')}</StatusTag>
            </div>
          ) : null}
          {enrichment.coordinators.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t('club_core.coordinators.empty')}</p>
          ) : (
            <ul className="flex flex-col divide-y">
              {enrichment.coordinators.map((coordinator) => (
                <li
                  key={coordinator.assignmentId}
                  className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="flex flex-col">
                    <span className="font-medium">{coordinatorName(coordinator)}</span>
                    <span className="text-muted-foreground text-xs">
                      {coordinator.active
                        ? t('club_core.coordinators.since', { date: formatCalendarDate(coordinator.validFrom, locale) })
                        : t('club_core.coordinators.from', { date: formatCalendarDate(coordinator.validFrom, locale) })}
                      {coordinator.validTo ? ` – ${formatCalendarDate(coordinator.validTo, locale)}` : ''}
                    </span>
                  </span>
                  {readOnly ? null : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        void end(coordinator)
                      }}
                    >
                      {t('club_core.coordinators.actions.end')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {readOnly ? null : (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex flex-1 flex-col gap-1">
                <Label>{t('club_core.coordinators.fields.person')}</Label>
                <CoordinatorPicker value={personId} onChange={setPersonId} disabled={busy} />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="club-core-coordinator-from">{t('club_core.coordinators.fields.validFrom')}</Label>
                <Input
                  id="club-core-coordinator-from"
                  type="date"
                  value={validFrom}
                  onChange={(event) => {
                    setValidFrom(event.target.value)
                  }}
                  disabled={busy}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="club-core-coordinator-to">{t('club_core.coordinators.fields.validTo')}</Label>
                <Input
                  id="club-core-coordinator-to"
                  type="date"
                  value={validTo}
                  min={validFrom || undefined}
                  onChange={(event) => {
                    setValidTo(event.target.value)
                  }}
                  disabled={busy}
                  data-testid="section-coordinator-valid-to"
                />
              </div>
              <Button
                type="button"
                disabled={busy || !personId || !validFrom}
                onClick={() => {
                  void assign()
                }}
              >
                {t('club_core.coordinators.actions.assign')}
              </Button>
            </div>
          )}
        </>
      )}
      {ConfirmDialogElement}
    </section>
  )
}
