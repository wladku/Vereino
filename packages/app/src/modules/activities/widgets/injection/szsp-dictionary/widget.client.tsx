'use client'
// The "SZSP event types" section of the club settings (`widget.ts`; SZSP copy view spec phase 2, owner decision on
// #1021): the club's dictionary as a phone-friendly list — types, each followed by its subtypes, with the label, the
// code, "training" or "match", "not billable" and "inactive" — and one form to add an entry or edit one. Entries are
// never deleted, only deactivated, because sessions keep their code. The list shows only while the club holds a PZPN
// certification level; a refused or failed read renders nothing (the settings form above stays usable).
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCallOrThrow, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { StatusTag, nullWhenForbidden } from '@vereino/ui'
import { SZSP_URL } from '../../../lib/szsp'
import type { SzspEntry, SzspEventKind } from '../../../lib/szsp-dictionary'

type Row = SzspEntry & { id: string | null; updatedAt: string | null }

type DictionaryPage = { items: Row[]; seeded: boolean; level: string | null; defaultVersion: string }

const API = '/api/activities/szsp/event-types'
const QUERY_KEY = ['activities-szsp-event-types']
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

export default function SzspDictionarySection() {
  const t = useT()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => nullWhenForbidden(() => readApiResultOrThrow<DictionaryPage>(API)),
  })
  const [draft, setDraft] = React.useState<Draft | null>(null)
  const [pending, setPending] = React.useState(false)
  const reload = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY })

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
      </div>
      <ul className="flex flex-col divide-y" data-testid="szsp-dictionary-list">
        {rows.map((row) => (
          <li
            key={row.code}
            className={`flex flex-col gap-2 py-2 sm:flex-row sm:items-center ${row.parentCode ? 'pl-6' : ''}`}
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
                </>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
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
