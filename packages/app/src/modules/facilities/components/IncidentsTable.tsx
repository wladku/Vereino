'use client'
// `/backend/facilities/incidents` — the incidents at the club's places (facilities spec B-27, §6 of the regulations;
// REQ-016; E08-S06 #126): time, place, kind, reporter, description, the people involved, the actions taken and the
// linked case; a place selector and a kind filter. An incident is evidence and is never deleted: no row offers a
// delete. With `facilities.incidents.manage` "Edit" records further actions taken and links the communication case
// the incident is followed in (chosen from the club's cases, or given by its id when the cases cannot be listed), and
// adds photos (PNG, JPEG or WebP up to 5 MB, at most 5; never deleted, #126). The photos open in a new tab. The parity
// spec (REQ-R10, DD-R12; #281) orders the columns as the mockup's `screenLogs`, adds "Report incident" (the attendant's
// dialog with a place and a day of the panel's choice), the filter "Ban request" (the requests no ban was issued from
// yet) and, on such an incident, "Issue ban": the ban dialog filled with the place, the incident and a reason. An
// incident a ban was issued from shows "ban issued".
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import type { FilterDef, FilterValues } from '@open-mercato/ui/backend/FilterOverlay'
import { RowActions } from '@open-mercato/ui/backend/RowActions'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { fetchCrudList } from '@open-mercato/ui/backend/utils/crud'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { TableLoadError, browserTimeZone, StatusTag, useClubTimeZone, useClubToday } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { formatRentalInstant } from '../lib/display-format'
import { INCIDENT_ACTIONS, INCIDENT_KINDS, INCIDENT_PHOTOS_MAX, type IncidentAction } from '../lib/incidents'
import { ActionChoices, IncidentDialog, type DialogOutcome } from './club-facility/FacilityDialogs'
import { BanDialog, type BanPrefill } from './BansTable'
import { ALL_PLACES, ListEmptyState, PlaceSelect } from './FacilitiesControls'
import {
  codedMessage,
  errorMessage,
  instantLabel,
  usePlaceOptions,
  type TableColumns,
  type Translate,
} from './facilities-client'
import {
  BANS_KEY,
  INCIDENTS_API,
  INCIDENTS_KEY,
  caseHref,
  updateIncidentRecord,
  uploadIncidentPhotoRecord,
  useCaseOptions,
  useIncidentsManage,
  type IncidentRow,
} from './records-client'

const PAGE_SIZE = 50

/** The value of "no case" (a Radix select item cannot have an empty value). */
const NO_CASE = 'none'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function kindLabel(t: Translate, kind: string | null): string {
  return kind ? t(`facilities.records.incidentKind.${kind}`) : t('facilities.common.empty')
}

function actionsLabel(t: Translate, actions: readonly string[]): string {
  const known = actions.filter((action) => action !== 'none')
  if (known.length === 0) return t('facilities.records.incidentAction.none')
  return known.map((action) => t(`facilities.records.incidentAction.${action}`)).join(', ')
}

/** An incident that asks for an entry ban no ban was issued from yet (DD-R12). */
function banRequestOpen(row: Pick<IncidentRow, 'actionTaken' | 'banIssued'>): boolean {
  return row.actionTaken.includes('entry_ban_requested') && !row.banIssued
}

function buildColumns(t: Translate): TableColumns<IncidentRow> {
  const empty = t('facilities.common.empty')
  return [
    {
      id: 'occurredAt',
      header: t('facilities.records.incidents.columns.date'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="font-medium whitespace-nowrap tabular-nums">
          {instantLabel(row.original.occurredAt) || empty}
        </span>
      ),
    },
    {
      id: 'place',
      header: t('facilities.fields.place'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => row.original.placeName ?? t('facilities.common.unknownPlace'),
    },
    {
      id: 'kind',
      header: t('facilities.records.fields.kind'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => kindLabel(t, row.original.kind),
    },
    {
      id: 'description',
      header: t('facilities.records.fields.description'),
      enableSorting: false,
      meta: { priority: 2, truncate: true, maxWidth: '24rem' },
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{row.original.description ?? ''}</span>
          {row.original.involved ? (
            <span className="text-muted-foreground text-xs">
              {t('facilities.records.incidents.involved', { text: row.original.involved })}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'actions',
      header: t('facilities.records.fields.actionTaken'),
      enableSorting: false,
      meta: { priority: 3, truncate: true, maxWidth: '16rem' },
      cell: ({ row }) => (
        <span className="flex flex-col items-start gap-1">
          <span>{actionsLabel(t, row.original.actionTaken)}</span>
          {row.original.banIssued ? (
            <StatusTag status="success">{t('facilities.records.incidents.banIssued')}</StatusTag>
          ) : null}
        </span>
      ),
    },
    {
      id: 'reporter',
      header: t('facilities.records.incidents.columns.reporter'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) => row.original.reportedByName ?? empty,
    },
    {
      id: 'photos',
      header: t('facilities.records.incidents.columns.photos'),
      enableSorting: false,
      meta: { priority: 4 },
      cell: ({ row }) => <PhotoLinks photos={row.original.photos ?? []} />,
    },
    {
      id: 'case',
      header: t('facilities.records.incidents.columns.case'),
      enableSorting: false,
      meta: { priority: 4 },
      cell: ({ row }) =>
        row.original.threadId ? (
          <Link
            className="underline-offset-4 hover:underline"
            href={caseHref(row.original.threadId)}
            onClick={(event) => {
              event.stopPropagation()
            }}
          >
            {t('facilities.records.incidents.openCase')}
          </Link>
        ) : (
          empty
        ),
    },
  ]
}

/** The photo links of an incident, "Photo 1", "Photo 2" …, each opening the photo in a new tab. */
function PhotoLinks({ photos }: { photos: IncidentRow['photos'] }) {
  const t = useT()
  if (photos.length === 0) return <>{t('facilities.common.empty')}</>
  return (
    <span className="flex flex-wrap gap-2">
      {photos.map((photo, index) => (
        <a
          key={photo.id}
          className="underline-offset-4 hover:underline"
          href={photo.url}
          target="_blank"
          rel="noopener noreferrer"
          title={photo.fileName}
          data-testid="facilities-incident-photo"
          onClick={(event) => {
            event.stopPropagation()
          }}
        >
          {t('facilities.records.incidents.photo', { number: index + 1 })}
        </a>
      ))}
    </span>
  )
}

function filterParams(values: FilterValues): Record<string, string> {
  const params: Record<string, string> = {}
  const kind: unknown = values.kind
  if (typeof kind === 'string' && kind) params.kind = kind
  if (values.banRequest === true) params.banRequest = 'open'
  return params
}

/** The ban form of "Issue ban" (DD-R12): the incident's place, the incident, and its kind and description as the reason. */
function banPrefillOf(t: Translate, row: IncidentRow, timeZone: string, locale: string): BanPrefill {
  // In the reader's language and the club zone, as the ban dialog's incident picker (#1532).
  const when = formatRentalInstant(row.occurredAt, timeZone, locale)
  return {
    placeId: row.placeId,
    incidentId: row.id,
    incidentLabel: `${when} · ${kindLabel(t, row.kind)}`,
    reason: t('facilities.records.incidents.banReason', {
      date: when,
      kind: kindLabel(t, row.kind),
      description: row.description ?? '',
    }),
  }
}

function IncidentEditDialog({
  row,
  open,
  onOpenChange,
  onDone,
}: {
  row: IncidentRow
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => Promise<void>
}) {
  const t = useT()
  const ids = React.useId()
  const cases = useCaseOptions(open)
  const [actions, setActions] = React.useState<IncidentAction[]>(() =>
    INCIDENT_ACTIONS.filter((action) => action !== 'none' && row.actionTaken.includes(action)),
  )
  const [threadId, setThreadId] = React.useState(row.threadId ?? '')
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [photos, setPhotos] = React.useState(row.photos ?? [])
  const options = cases.data ?? null
  const photoRoom = INCIDENT_PHOTOS_MAX - photos.length

  const addPhotos = async (files: File[]) => {
    if (files.length === 0 || pending) return
    setPending(true)
    setProblem(null)
    let added = 0
    try {
      for (const file of files.slice(0, photoRoom)) {
        try {
          const photo = await uploadIncidentPhotoRecord(row.id, file, t('facilities.records.incidents.errors.photo'))
          if (photo) setPhotos((current) => [...current, photo])
          added += 1
        } catch (error: unknown) {
          setProblem(codedMessage(error, t) ?? errorMessage(error, t('facilities.records.incidents.errors.photo')))
        }
      }
    } finally {
      setPending(false)
      if (added > 0) {
        flash(t('facilities.records.incidents.flash.photos', { count: added }), 'success')
        await onDone()
      }
    }
  }
  // The linked case stays choosable even when it is not among the listed ones.
  const caseOptions =
    options && row.threadId && !options.some((option) => option.value === row.threadId)
      ? [...options, { value: row.threadId, label: t('facilities.records.incidents.linkedCase') }]
      : options

  const close = () => {
    onOpenChange(false)
  }

  const submit = async () => {
    if (pending) return
    const thread = threadId.trim()
    if (thread && !UUID.test(thread)) {
      setProblem(t('facilities.records.incidents.errors.caseId'))
      return
    }
    setPending(true)
    setProblem(null)
    try {
      await updateIncidentRecord(row, { actionTaken: actions, threadId: thread || null })
      flash(t('facilities.records.incidents.flash.saved'), 'success')
      close()
      await onDone()
    } catch (error: unknown) {
      if (surfaceRecordConflict(error, t, { onRefresh: () => void onDone() })) {
        close()
        await onDone()
      } else {
        setProblem(codedMessage(error, t) ?? errorMessage(error, t('facilities.records.incidents.errors.save')))
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        closeAriaLabel={t('facilities.common.close')}
        data-testid="facilities-incident-dialog"
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            void submit()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('facilities.records.incidents.edit.title')}</DialogTitle>
          <DialogDescription>{t('facilities.records.incidents.edit.help')}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
            <div className="flex flex-col">
              <dt className="text-muted-foreground">{t('facilities.records.fields.occurredAt')}</dt>
              <dd className="tabular-nums">{instantLabel(row.occurredAt)}</dd>
            </div>
            <div className="flex flex-col">
              <dt className="text-muted-foreground">{t('facilities.records.fields.kind')}</dt>
              <dd>{kindLabel(t, row.kind)}</dd>
            </div>
            <div className="flex flex-col sm:col-span-2">
              <dt className="text-muted-foreground">{t('facilities.records.fields.description')}</dt>
              <dd className="break-words whitespace-pre-wrap">{row.description ?? ''}</dd>
            </div>
          </dl>
          <ActionChoices
            idPrefix={`${ids}-action`}
            legend={t('facilities.records.fields.actionTaken')}
            value={actions}
            onChange={setActions}
            disabled={pending}
            testIdPrefix="facilities-incident-action"
          />
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-photos`}>{t('facilities.records.incidents.columns.photos')}</Label>
            <PhotoLinks photos={photos} />
            {photoRoom > 0 ? (
              <Input
                id={`${ids}-photos`}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                disabled={pending}
                aria-describedby={`${ids}-photos-help`}
                data-testid="facilities-incident-photo-input"
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? [])
                  event.target.value = ''
                  void addPhotos(files)
                }}
              />
            ) : null}
            <p id={`${ids}-photos-help`} className="text-muted-foreground text-xs">
              {photoRoom > 0
                ? t('facilities.facility.incident.photosHelp', { max: INCIDENT_PHOTOS_MAX })
                : t('facilities.records.incidents.photosFull', { max: INCIDENT_PHOTOS_MAX })}
            </p>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-case`}>{t('facilities.records.incidents.columns.case')}</Label>
            {caseOptions ? (
              <Select
                value={threadId || NO_CASE}
                disabled={pending}
                onValueChange={(next: string) => {
                  setThreadId(next === NO_CASE ? '' : next)
                }}
              >
                <SelectTrigger id={`${ids}-case`} data-testid="facilities-incident-case">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_CASE}>{t('facilities.records.incidents.noCase')}</SelectItem>
                  {caseOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id={`${ids}-case`}
                value={threadId}
                disabled={pending || cases.isLoading}
                aria-describedby={`${ids}-case-help`}
                data-testid="facilities-incident-case-id"
                onChange={(event) => {
                  setThreadId(event.target.value)
                }}
              />
            )}
            <p id={`${ids}-case-help`} className="text-muted-foreground text-xs">
              {t('facilities.records.incidents.caseHelp')}
            </p>
          </div>
          {problem ? (
            <p className="text-destructive text-sm" role="alert" data-testid="facilities-incident-problem">
              {problem}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={close}>
            {t('facilities.common.cancel')}
          </Button>
          <Button
            type="button"
            disabled={pending}
            data-testid="facilities-incident-save"
            onClick={() => {
              void submit()
            }}
          >
            {pending ? t('facilities.common.saving') : t('facilities.common.save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function IncidentsTable() {
  const t = useT()
  const locale = useLocale()
  const queryClient = useQueryClient()
  const scopeVersion = useOrganizationScopeVersion()
  const manage = useIncidentsManage()
  const places = usePlaceOptions()
  const [placeId, setPlaceId] = React.useState(ALL_PLACES)
  const [filters, setFilters] = React.useState<FilterValues>({})
  const [page, setPage] = React.useState(1)
  const [editing, setEditing] = React.useState<IncidentRow | null>(null)
  // A new key per opening starts a dialog fresh; 0 = closed.
  const [reportKey, setReportKey] = React.useState(0)
  const [banning, setBanning] = React.useState<{ key: number; prefill: BanPrefill } | null>(null)
  const today = useClubToday()
  const timeZone = useClubTimeZone() ?? browserTimeZone()
  const selectedPlace = placeId === ALL_PLACES ? null : placeId

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [INCIDENTS_KEY, selectedPlace, filters, page, scopeVersion],
    queryFn: () =>
      fetchCrudList<IncidentRow>(INCIDENTS_API, {
        page,
        pageSize: PAGE_SIZE,
        sortField: 'occurredAt',
        sortDir: 'desc',
        ...(selectedPlace ? { placeId: selectedPlace } : {}),
        ...filterParams(filters),
      }),
  })

  const refresh = React.useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: [INCIDENTS_KEY] })
  }, [queryClient])

  const columns = React.useMemo(() => buildColumns(t), [t])
  const filterDefs = React.useMemo<FilterDef[]>(
    () => [
      {
        id: 'kind',
        label: t('facilities.records.fields.kind'),
        type: 'select',
        options: INCIDENT_KINDS.map((kind) => ({ value: kind, label: kindLabel(t, kind) })),
      },
      { id: 'banRequest', label: t('facilities.records.incidents.filters.banRequest'), type: 'checkbox' },
    ],
    [t],
  )
  const filtered = Object.keys(filterParams(filters)).length > 0
  const empty = !isLoading && !error && (data?.items.length ?? 0) === 0
  const reportAction = (
    <Button
      type="button"
      data-testid="facilities-incidents-report"
      onClick={() => {
        setReportKey((current) => current + 1)
      }}
    >
      {t('facilities.records.incidents.actions.report')}
    </Button>
  )
  const onReported = (outcome: DialogOutcome) => {
    flash(outcome.message, outcome.kind === 'conflict' ? 'error' : outcome.warning ? 'warning' : 'success')
    void refresh()
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-muted-foreground text-sm">{t('facilities.records.incidents.description')}</p>
      <PlaceSelect
        options={places.options}
        status={places}
        value={placeId}
        allowAll
        onChange={(next) => {
          setPlaceId(next)
          setPage(1)
        }}
        testId="facilities-incidents-place"
      />
      {empty ? (
        <ListEmptyState
          title={t('facilities.records.incidents.title')}
          message={t('facilities.records.incidents.empty')}
          actions={reportAction}
          testId="facilities-incidents-empty"
          onClearFilters={
            filtered
              ? () => {
                  setFilters({})
                  setPage(1)
                }
              : undefined
          }
        />
      ) : (
        <div className="relative max-w-full min-w-0 overflow-x-auto" data-testid="facilities-incidents-table">
          <DataTable<IncidentRow>
            title={t('facilities.records.incidents.title')}
            titleHeadingLevel={1}
            entityId="facilities:incident"
            extensionTableId="facilities.incidents"
            actions={reportAction}
            columns={columns}
            data={data?.items ?? []}
            isLoading={isLoading}
            error={
              error ? (
                <TableLoadError
                  message={t('facilities.records.incidents.errors.load')}
                  retryLabel={t('facilities.common.retry')}
                  onRetry={() => void refetch()}
                />
              ) : null
            }
            filters={filterDefs}
            filterValues={filters}
            onFiltersApply={(values: FilterValues) => {
              setFilters(values)
              setPage(1)
            }}
            onFiltersClear={() => {
              setFilters({})
              setPage(1)
            }}
            rowActions={(row: IncidentRow) =>
              manage ? (
                <span data-testid={`facilities-incident-actions-${row.id}`}>
                  <RowActions
                    items={[
                      ...(banRequestOpen(row)
                        ? [
                            {
                              id: 'issue-ban',
                              label: t('facilities.records.incidents.actions.issueBan'),
                              onSelect: () => {
                                setBanning((current) => ({
                                  key: (current?.key ?? 0) + 1,
                                  prefill: banPrefillOf(t, row, timeZone, locale),
                                }))
                              },
                            },
                          ]
                        : []),
                      {
                        id: 'edit',
                        label: t('facilities.common.edit'),
                        onSelect: () => {
                          setEditing(row)
                        },
                      },
                    ]}
                  />
                </span>
              ) : null
            }
            onRowClick={
              manage
                ? (row: IncidentRow) => {
                    setEditing(row)
                  }
                : undefined
            }
            pagination={{
              page,
              pageSize: PAGE_SIZE,
              total: data?.total ?? 0,
              totalPages: data?.totalPages ?? 0,
              onPageChange: setPage,
            }}
          />
        </div>
      )}
      {editing ? (
        <IncidentEditDialog
          key={`${editing.id}:${editing.updatedAt ?? ''}`}
          row={editing}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
          onDone={refresh}
        />
      ) : null}
      {reportKey > 0 ? (
        <IncidentDialog
          key={reportKey}
          open
          onOpenChange={(open) => {
            if (!open) setReportKey(0)
          }}
          today={{ date: today, timeZone, place: null, entries: [] }}
          where={{ places: places.options, maxDate: today }}
          onOutcome={onReported}
        />
      ) : null}
      {manage && banning ? (
        <BanDialog
          key={banning.key}
          open
          onOpenChange={(open) => {
            if (!open) setBanning(null)
          }}
          places={places.options}
          prefill={banning.prefill}
          onSaved={async () => {
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: [INCIDENTS_KEY] }),
              queryClient.invalidateQueries({ queryKey: [BANS_KEY] }),
            ])
          }}
        />
      ) : null}
    </div>
  )
}
