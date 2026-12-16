'use client'
// The "SZSP event types" section of the club settings (`widget.ts`; SZSP copy view spec phase 2, owner decision on
// #1021): the club's dictionary as a phone-friendly list — types, each followed by its subtypes, with the label, the
// code, "training" or "match", "not billable" and "inactive" — and one form to add an entry or edit one. An entry
// added by mistake can be deleted after a confirmation (REQ-SZ12, #1639); an entry a series or session stores, or a type
// with subtypes, answers 409 `szsp_code_in_use`, shown at its row (deactivate it instead). The list shows only while the
// club holds a PZPN certification level; a refused or failed read renders nothing (the settings form above stays
// usable).
// "Update to the new default" (#1306, J-SZ06 step 4): for the club administrator of a seeded club whose list differs
// from the current default, a button opens a dialog that previews the four groups (added, renamed or changed, removed,
// kept and marked); nothing changes until they confirm. A stale preview (409) reloads it in place. Entries the update
// keeps carry "Not in the current default" or "Your change kept" in the list.
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCall, apiCallOrThrow, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { errorCodeOf } from '@vereino/core'
import { StatusTag, nullWhenForbidden } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { SZSP_URL } from '../../../lib/szsp'
import type { SzspEntry, SzspEventKind } from '../../../lib/szsp-dictionary'

type Row = SzspEntry & { id: string | null; updatedAt: string | null }

type DictionaryPage = { items: Row[]; seeded: boolean; level: string | null; defaultVersion: string }

const API = '/api/activities/szsp/event-types'
const QUERY_KEY = ['activities-szsp-event-types']
const UPDATE_API = `${API}/default-update`
const UPDATE_QUERY_KEY = ['activities-szsp-event-types-default-update']

type PlanEntry = Pick<SzspEntry, 'code' | 'label' | 'parentCode' | 'kind' | 'billable' | 'topic' | 'isActive'>

type KeptEntry = PlanEntry & {
  inCurrentDefault: boolean
  changedByClub: boolean
  usage: { series: number; sessions: number } | null
  hasSubtypes: boolean
}

type UpdatePreview = {
  offered: boolean
  seeded: boolean
  version: string
  fingerprint: string
  added: PlanEntry[]
  changed: { code: string; from: PlanEntry; to: PlanEntry }[]
  removed: PlanEntry[]
  kept: KeptEntry[]
}
const NO_PARENT = '__type'

type Draft = {
  id: string | null
  updatedAt: string | null
  code: string
  label: string
  parentCode: string
  kind: SzspEventKind
  billable: boolean
  topic: string
}

const EMPTY: Draft = {
  id: null,
  updatedAt: null,
  code: '',
  label: '',
  parentCode: NO_PARENT,
  kind: 'training',
  billable: true,
  topic: '',
}

function draftOf(row: Row): Draft {
  return {
    id: row.id,
    updatedAt: row.updatedAt,
    code: row.code,
    label: row.label,
    parentCode: row.parentCode ?? NO_PARENT,
    kind: row.kind,
    billable: row.billable,
    topic: row.topic ?? '',
  }
}

function EntryForm({
  draft,
  types,
  pending,
  onChange,
  onSubmit,
  onCancel,
}: {
  draft: Draft
  types: Row[]
  pending: boolean
  onChange: (next: Draft) => void
  onSubmit: () => void
  onCancel: () => void
}) {
  const t = useT()
  const id = React.useId()
  const editing = draft.id !== null
  return (
    <form
      className="border-border flex flex-col gap-3 rounded-md border p-3"
      data-testid="szsp-dictionary-form"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <h3 className="text-sm font-semibold">
        {t(editing ? 'activities.szsp.dictionary.editTitle' : 'activities.szsp.dictionary.addTitle')}
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-label`}>{t('activities.szsp.dictionary.fields.label')}</Label>
          <Input
            id={`${id}-label`}
            value={draft.label}
            maxLength={120}
            required
            onChange={(event) => {
              onChange({ ...draft, label: event.target.value })
            }}
            data-testid="szsp-dictionary-label"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-code`}>{t('activities.szsp.dictionary.fields.code')}</Label>
          <Input
            id={`${id}-code`}
            value={draft.code}
            maxLength={40}
            required
            readOnly={editing}
            aria-describedby={`${id}-code-help`}
            onChange={(event) => {
              onChange({ ...draft, code: event.target.value.toLowerCase() })
            }}
            data-testid="szsp-dictionary-code"
          />
          <p id={`${id}-code-help`} className="text-muted-foreground text-xs">
            {t('activities.szsp.dictionary.fields.code.help')}
          </p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-parent`}>{t('activities.szsp.dictionary.fields.parent')}</Label>
          <Select
            value={draft.parentCode}
            onValueChange={(next) => {
              onChange({ ...draft, parentCode: next })
            }}
          >
            <SelectTrigger id={`${id}-parent`} data-testid="szsp-dictionary-parent">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_PARENT}>{t('activities.szsp.dictionary.fields.parent.none')}</SelectItem>
              {types
                .filter((type) => type.code !== draft.code)
                .map((type) => (
                  <SelectItem key={type.code} value={type.code}>
                    {type.label}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-kind`}>{t('activities.szsp.dictionary.fields.kind')}</Label>
          <Select
            value={draft.kind}
            onValueChange={(next) => {
              onChange({ ...draft, kind: next as SzspEventKind })
            }}
          >
            <SelectTrigger id={`${id}-kind`} data-testid="szsp-dictionary-kind">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="training">{t('activities.szsp.dictionary.kind.training')}</SelectItem>
              <SelectItem value="match">{t('activities.szsp.dictionary.kind.match')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor={`${id}-topic`}>{t('activities.szsp.dictionary.fields.topic')}</Label>
          <Input
            id={`${id}-topic`}
            value={draft.topic}
            maxLength={200}
            onChange={(event) => {
              onChange({ ...draft, topic: event.target.value })
            }}
            data-testid="szsp-dictionary-topic"
          />
        </div>
        <div className="flex min-h-11 items-center gap-2 sm:col-span-2">
          <Checkbox
            id={`${id}-billable`}
            checked={draft.billable}
            onCheckedChange={(value) => {
              onChange({ ...draft, billable: value === true })
            }}
            data-testid="szsp-dictionary-billable"
          />
          <Label htmlFor={`${id}-billable`}>{t('activities.szsp.dictionary.fields.billable')}</Label>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          {t('activities.common.cancel')}
        </Button>
        <Button type="submit" disabled={pending} data-testid="szsp-dictionary-save">
          {pending ? t('activities.common.saving') : t('activities.common.save')}
        </Button>
      </div>
    </form>
  )
}

function PlanLine({ item, children }: { item: PlanEntry; children?: React.ReactNode }) {
  const t = useT()
  return (
    <li className="flex flex-col gap-1 py-2" data-testid="szsp-default-update-entry" data-code={item.code}>
      <span className="text-sm font-medium">{item.label}</span>
      <span className="text-muted-foreground text-xs">
        {item.code} · {t(`activities.szsp.dictionary.kind.${item.kind}`)}
        {item.parentCode ? ` · ${t('activities.szsp.defaultUpdate.subtypeOf', { parent: item.parentCode })}` : ''}
      </span>
      {children}
    </li>
  )
}

function PlanGroup({
  group,
  count,
  children,
}: {
  group: 'added' | 'changed' | 'removed' | 'kept'
  count: number
  children: React.ReactNode
}) {
  const t = useT()
  if (count === 0) return null
  return (
    <section
      className="flex flex-col"
      data-testid={`szsp-default-update-${group}`}
      aria-labelledby={`szsp-du-${group}`}
    >
      <h3 id={`szsp-du-${group}`} className="text-sm font-semibold">
        {t(`activities.szsp.defaultUpdate.groups.${group}`, { count })}
      </h3>
      <ul className="flex flex-col divide-y">{children}</ul>
    </section>
  )
}

function KeptMarks({ item }: { item: KeptEntry }) {
  const t = useT()
  return (
    <span className="flex flex-wrap items-center gap-2">
      {item.inCurrentDefault ? null : (
        <StatusTag status="warning">{t('activities.szsp.defaultUpdate.notInDefault')}</StatusTag>
      )}
      {item.changedByClub ? <StatusTag status="info">{t('activities.szsp.defaultUpdate.changeKept')}</StatusTag> : null}
      {item.usage ? (
        <span className="text-muted-foreground text-xs">
          {t('activities.szsp.defaultUpdate.usedBy', {
            series: item.usage.series,
            sessions: item.usage.sessions,
          })}
        </span>
      ) : null}
      {item.hasSubtypes ? (
        <span className="text-muted-foreground text-xs">{t('activities.szsp.defaultUpdate.hasSubtypes')}</span>
      ) : null}
    </span>
  )
}

function DefaultUpdateDialog({
  open,
  preview,
  loading,
  failed,
  pending,
  onRetry,
  onConfirm,
  onClose,
}: {
  open: boolean
  preview: UpdatePreview | null
  loading: boolean
  failed: boolean
  pending: boolean
  onRetry: () => void
  onConfirm: () => void
  onClose: () => void
}) {
  const t = useT()
  let body: React.ReactNode
  if (loading && !preview) {
    body = (
      <div role="status" aria-busy="true" className="bg-muted h-24 animate-pulse rounded-lg">
        <span className="sr-only">{t('activities.szsp.defaultUpdate.loading')}</span>
      </div>
    )
  } else if (failed || !preview) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-2" data-testid="szsp-default-update-error">
        <p className="text-sm">{t('activities.szsp.defaultUpdate.errors.load')}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>
          {t('activities.szsp.defaultUpdate.retry')}
        </Button>
      </div>
    )
  } else if (!preview.offered) {
    body = (
      <p className="text-sm" data-testid="szsp-default-update-none">
        {t('activities.szsp.defaultUpdate.nothing')}
      </p>
    )
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <PlanGroup group="added" count={preview.added.length}>
          {preview.added.map((item) => (
            <PlanLine key={item.code} item={item} />
          ))}
        </PlanGroup>
        <PlanGroup group="changed" count={preview.changed.length}>
          {preview.changed.map(({ code, from, to }) => (
            <PlanLine key={code} item={to}>
              <span className="text-muted-foreground text-xs">
                {t('activities.szsp.defaultUpdate.wasLabel', { label: from.label })}
              </span>
            </PlanLine>
          ))}
        </PlanGroup>
        <PlanGroup group="removed" count={preview.removed.length}>
          {preview.removed.map((item) => (
            <PlanLine key={item.code} item={item} />
          ))}
        </PlanGroup>
        <PlanGroup group="kept" count={preview.kept.length}>
          {preview.kept.map((item) => (
            <PlanLine key={item.code} item={item}>
              <KeptMarks item={item} />
            </PlanLine>
          ))}
        </PlanGroup>
      </div>
    )
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose()
      }}
    >
      <DialogContent className="max-h-dvh overflow-y-auto sm:max-w-lg" data-testid="szsp-default-update-dialog">
        <DialogHeader>
          <DialogTitle>{t('activities.szsp.defaultUpdate.title')}</DialogTitle>
          <DialogDescription>
            {t('activities.szsp.defaultUpdate.description', { version: preview?.version ?? '' })}
          </DialogDescription>
        </DialogHeader>
        {body}
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={onClose} disabled={pending}>
            {t('activities.common.cancel')}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            onClick={onConfirm}
            disabled={pending || loading || !preview?.offered}
            data-testid="szsp-default-update-confirm"
          >
            {pending ? t('activities.common.saving') : t('activities.szsp.defaultUpdate.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function SzspDictionarySection() {
  const t = useT()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => nullWhenForbidden(() => readApiResultOrThrow<DictionaryPage>(API)),
  })
  const seeded = query.data?.seeded === true && query.data.level !== null
  const update = useQuery({
    queryKey: UPDATE_QUERY_KEY,
    queryFn: () => nullWhenForbidden(() => readApiResultOrThrow<UpdatePreview>(UPDATE_API)),
    enabled: seeded,
  })
  const [draft, setDraft] = React.useState<Draft | null>(null)
  const [pending, setPending] = React.useState(false)
  const [updateOpen, setUpdateOpen] = React.useState(false)
  const [rowProblem, setRowProblem] = React.useState<{ code: string; message: string } | null>(null)
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const reload = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: UPDATE_QUERY_KEY }),
    ])

  if (query.isLoading) {
    return (
      <div role="status" aria-busy="true" className="bg-muted mt-6 h-24 animate-pulse rounded-lg">
        <span className="sr-only">{t('activities.szsp.dictionary.loading')}</span>
      </div>
    )
  }
  const page = query.data
  if (!page || page.level === null) return null
  const rows = page.items
  const types = rows.filter((row) => row.parentCode === null && row.isActive)

  const send = async (path: string, method: 'POST' | 'PUT', body: Record<string, unknown>) => {
    setPending(true)
    try {
      await apiCallOrThrow(
        path,
        { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
        { errorMessage: t('activities.szsp.dictionary.errors.save') },
      )
      flash(t('activities.szsp.dictionary.saved'), 'success')
      setDraft(null)
      await reload()
    } catch (error: unknown) {
      if (surfaceRecordConflict(error, t, { onRefresh: () => void reload() })) return
      flash(
        error instanceof Error && error.message ? error.message : t('activities.szsp.dictionary.errors.save'),
        'error',
      )
    } finally {
      setPending(false)
    }
  }

  const remove = async (row: Row) => {
    if (!row.id) return
    const confirmed = await confirm({
      title: t('activities.szsp.dictionary.confirmDelete', { label: row.label }),
      text: t('activities.szsp.dictionary.confirmDeleteText'),
      confirmText: t('activities.common.delete'),
      cancelText: t('activities.common.cancel'),
      variant: 'destructive',
    })
    if (!confirmed) return
    setPending(true)
    setRowProblem(null)
    try {
      await apiCallOrThrow(
        `${API}/${encodeURIComponent(row.id)}`,
        {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ updatedAt: row.updatedAt }),
        },
        { errorMessage: t('activities.szsp.dictionary.errors.delete') },
      )
      flash(t('activities.szsp.dictionary.deleted'), 'success')
      if (draft?.id === row.id) setDraft(null)
      await reload()
    } catch (error: unknown) {
      if (errorCodeOf(error) === 'szsp_code_in_use') {
        setRowProblem({ code: row.code, message: t('activities.errors.szsp_code_in_use') })
      } else if (!surfaceRecordConflict(error, t, { onRefresh: () => void reload() })) {
        flash(
          error instanceof Error && error.message ? error.message : t('activities.szsp.dictionary.errors.delete'),
          'error',
        )
      }
    } finally {
      setPending(false)
    }
  }

  const applyUpdate = async (preview: UpdatePreview) => {
    setPending(true)
    try {
      const call = await apiCall(UPDATE_API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ version: preview.version, fingerprint: preview.fingerprint }),
      })
      if (call.ok) {
        flash(t('activities.szsp.defaultUpdate.done'), 'success')
        setUpdateOpen(false)
      } else if (call.status === 409) {
        const code = errorCodeOf(call.result)
        flash(
          t(
            code === 'szsp_default_update_none'
              ? 'activities.errors.szsp_default_update_none'
              : 'activities.errors.szsp_default_update_stale',
          ),
          'warning',
        )
      } else {
        flash(t('activities.szsp.defaultUpdate.errors.apply'), 'error')
      }
      await reload()
    } catch {
      flash(t('activities.szsp.defaultUpdate.errors.apply'), 'error')
    } finally {
      setPending(false)
    }
  }
  const preview = update.data ?? null
  const marks = new Map((preview?.kept ?? []).map((item) => [item.code, item]))

  const submit = (current: Draft) => {
    const fields = {
      label: current.label.trim(),
      parentCode: current.parentCode === NO_PARENT ? null : current.parentCode,
      kind: current.kind,
      billable: current.billable,
      topic: current.topic.trim() || null,
    }
    if (current.id) {
      void send(`${API}/${encodeURIComponent(current.id)}`, 'PUT', { ...fields, updatedAt: current.updatedAt })
    } else {
      void send(API, 'POST', { ...fields, code: current.code.trim() })
    }
  }

  return (
    <section
      className="border-border bg-card mt-6 flex flex-col gap-4 rounded-lg border p-4 sm:p-6"
      aria-labelledby="szsp-dictionary-title"
      data-testid="szsp-dictionary"
    >
      <div className="flex flex-col gap-1">
        <h2 id="szsp-dictionary-title" className="text-base font-semibold">
          {t('activities.szsp.dictionary.title')}
        </h2>
        <p className="text-muted-foreground text-sm">
          {t('activities.szsp.dictionary.description')}{' '}
          <a className="underline underline-offset-4" href={SZSP_URL} target="_blank" rel="noreferrer noopener">
            {t('activities.club.szsp.openSzsp')}
          </a>
        </p>
        <p className="text-muted-foreground text-sm" data-testid="szsp-dictionary-provisional">
          {t('activities.szsp.dictionary.provisional', { version: page.defaultVersion })}
        </p>
        {preview?.offered ? (
          <div className="border-border bg-muted/40 mt-2 flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-center">
            <p className="flex-1 text-sm">{t('activities.szsp.defaultUpdate.hint')}</p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending}
              onClick={() => {
                setUpdateOpen(true)
                void queryClient.invalidateQueries({ queryKey: UPDATE_QUERY_KEY })
              }}
              data-testid="szsp-default-update-open"
            >
              {t('activities.szsp.defaultUpdate.open')}
            </Button>
          </div>
        ) : null}
      </div>
      <ul className="flex flex-col divide-y" data-testid="szsp-dictionary-list">
        {rows.map((row) => (
          <li
            key={row.code}
            className={`flex flex-col gap-2 py-2 sm:flex-row sm:flex-wrap sm:items-center ${row.parentCode ? 'pl-6' : ''}`}
            data-testid="szsp-dictionary-row"
            data-code={row.code}
          >
            <div className="flex min-w-0 flex-1 flex-col">
              <span className={row.parentCode ? 'text-sm' : 'text-sm font-semibold'}>{row.label}</span>
              <span className="text-muted-foreground text-xs">
                {row.code} · {t(`activities.szsp.dictionary.kind.${row.kind}`)}
                {row.topic ? ` · ${t('activities.szsp.dictionary.topicShort', { topic: row.topic })}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {row.billable ? null : <StatusTag status="neutral">{t('activities.szsp.notBillable')}</StatusTag>}
              {row.isActive ? null : (
                <StatusTag status="neutral" data-testid="szsp-dictionary-inactive">
                  {t('activities.szsp.dictionary.inactive')}
                </StatusTag>
              )}
              {marks.get(row.code)?.inCurrentDefault === false ? (
                <StatusTag status="warning" data-testid="szsp-dictionary-not-in-default">
                  {t('activities.szsp.defaultUpdate.notInDefault')}
                </StatusTag>
              ) : null}
              {marks.get(row.code)?.changedByClub ? (
                <StatusTag status="info" data-testid="szsp-dictionary-change-kept">
                  {t('activities.szsp.defaultUpdate.changeKept')}
                </StatusTag>
              ) : null}
              {row.id ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    disabled={pending}
                    onClick={() => {
                      setDraft(draftOf(row))
                    }}
                    aria-label={t('activities.szsp.dictionary.editLabel', { label: row.label })}
                    data-testid="szsp-dictionary-edit"
                  >
                    {t('activities.szsp.dictionary.edit')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    disabled={pending}
                    onClick={() =>
                      void send(`${API}/${encodeURIComponent(row.id as string)}`, 'PUT', {
                        isActive: !row.isActive,
                        updatedAt: row.updatedAt,
                      })
                    }
                    aria-label={t(
                      row.isActive
                        ? 'activities.szsp.dictionary.deactivateLabel'
                        : 'activities.szsp.dictionary.activateLabel',
                      { label: row.label },
                    )}
                    data-testid="szsp-dictionary-toggle"
                  >
                    {t(row.isActive ? 'activities.szsp.dictionary.deactivate' : 'activities.szsp.dictionary.activate')}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    disabled={pending}
                    onClick={() => void remove(row)}
                    aria-label={t('activities.szsp.dictionary.deleteLabel', { label: row.label })}
                    aria-describedby={rowProblem?.code === row.code ? `szsp-dictionary-problem-${row.code}` : undefined}
                    data-testid="szsp-dictionary-delete"
                  >
                    {t('activities.szsp.dictionary.delete')}
                  </Button>
                </>
              ) : null}
            </div>
            {rowProblem?.code === row.code ? (
              <p
                id={`szsp-dictionary-problem-${row.code}`}
                role="alert"
                className="text-destructive text-sm sm:basis-full"
                data-testid="szsp-dictionary-row-problem"
              >
                {rowProblem.message}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {ConfirmDialogElement}
      <DefaultUpdateDialog
        open={updateOpen}
        preview={preview}
        loading={update.isFetching}
        failed={update.isError}
        pending={pending}
        onRetry={() => void update.refetch()}
        onConfirm={() => {
          if (preview) void applyUpdate(preview)
        }}
        onClose={() => {
          setUpdateOpen(false)
        }}
      />
      {draft ? (
        <EntryForm
          draft={draft}
          types={types}
          pending={pending}
          onChange={setDraft}
          onSubmit={() => {
            submit(draft)
          }}
          onCancel={() => {
            setDraft(null)
          }}
        />
      ) : (
        <div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              setDraft(EMPTY)
            }}
            data-testid="szsp-dictionary-add"
          >
            {t('activities.szsp.dictionary.add')}
          </Button>
        </div>
      )}
    </section>
  )
}
