'use client'
// The "Guardianship and consents" tab of the person record (club spec UI table, J-001 step 2): the person's wards and
// guardians with the relation, the primary payer, the period and — only when the API returns them (the club
// administrator, a guardian of the ward) — the consents. The club administrator adds a guardian or a ward of the
// person ("Add a guardian" / "Add a ward"; links never chain, so a person with a live guardian gets no "Add a ward"
// and a live guardian no "Add a guardian", with the reason shown) from a chosen start date, edits the relation, payer
// flag, start and end day (people life-cycle spec REQ-L12, #304) and the consents, and ends a guardianship (never
// deletes it). The event photos spec (#871, BR-I05): staff never give the image consent — the editor and the add form
// leave it out — but record a guardian's withdrawal with a note and read its history (`ImageConsentStaff`). The
// in-place create of a person warns, never blocks, when the club may already have that person (#2098).
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LookupSelect, type LookupSelectItem } from '@open-mercato/ui/backend/inputs'
import { SectionHeader } from '@open-mercato/ui/backend/SectionHeader'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import {
  apiCallOrThrow,
  readApiResultOrThrow,
  withScopedApiRequestHeaders,
} from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import {
  CONSENT_KINDS,
  GUARDIAN_RELATIONS,
  PERSONS_HREF,
  errorMessage,
  periodLabel,
  periodStatus,
  personName,
  type ConsentKind,
  type GuardianshipRow,
  type PersonListRow,
  type Translate,
} from './client-helpers'
import {
  InlineCreateDialog,
  PickerEmptyHint,
  pickerEmptyState,
  type PickerEmptyState,
  type PickerOption,
  StatusTag,
  useClubToday,
} from '@vereino/ui'
import { createCrud } from '@open-mercato/ui/backend/utils/crud'
import { imageGrantNotCounting } from '../lib/image-consent'
import { splitPersonName } from '../lib/person-name'
import { DuplicateWarning } from './DuplicateWarning'
import { ImageConsentStaff } from './ImageConsentStaff'

/** The consents staff set in the editor: never `image`, which only a guardian gives (BR-I05, #871). */
type StaffConsentKind = Exclude<ConsentKind, 'image'>
const STAFF_CONSENT_KINDS: readonly StaffConsentKind[] = CONSENT_KINDS.filter(
  (kind): kind is StaffConsentKind => kind !== 'image',
)
type ConsentFlags = Record<StaffConsentKind, boolean>

const NO_CONSENTS: ConsentFlags = { regulations: false, trips: false }

function consentFlags(row: GuardianshipRow): ConsentFlags {
  return {
    regulations: row.consents?.regulations.granted ?? false,
    trips: row.consents?.trips.granted ?? false,
  }
}

function RelationSelect({
  id,
  value,
  onChange,
  disabled,
  t,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  disabled: boolean
  t: Translate
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {GUARDIAN_RELATIONS.map((relation) => (
          <SelectItem key={relation} value={relation}>
            {t(`people.guardianships.relation.${relation}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ConsentCheckboxes({
  idPrefix,
  value,
  onChange,
  disabled,
  t,
}: {
  idPrefix: string
  value: ConsentFlags
  onChange: (value: ConsentFlags) => void
  disabled: boolean
  t: Translate
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{t('people.guardianships.consents.title')}</legend>
      {STAFF_CONSENT_KINDS.map((kind) => (
        <div key={kind} className="flex items-center gap-2">
          <Checkbox
            id={`${idPrefix}-${kind}`}
            checked={value[kind]}
            disabled={disabled}
            onCheckedChange={(checked) => {
              onChange({ ...value, [kind]: checked === true })
            }}
          />
          <Label htmlFor={`${idPrefix}-${kind}`}>{t(`people.guardianships.consents.${kind}`)}</Label>
        </div>
      ))}
      <p className="text-muted-foreground text-xs">{t('people.consents.image.staff.onlyGuardian')}</p>
    </fieldset>
  )
}

function ConsentBadges({ row, t }: { row: GuardianshipRow; t: Translate }) {
  if (!row.consents) {
    return <p className="text-muted-foreground text-xs">{t('people.guardianships.consents.hidden')}</p>
  }
  const consents = row.consents
  return (
    <ul className="flex flex-wrap gap-2" aria-label={t('people.guardianships.consents.title')}>
      {CONSENT_KINDS.map((kind) => {
        const entry = consents[kind]
        const date = entry.at ? entry.at.slice(0, 10) : ''
        // BR-I04 (#1005): an image grant not given by the row's guardian is on record but does not count for photos.
        const clubGrant = kind === 'image' && imageGrantNotCounting(entry, row.guardianPersonId)
        const state = clubGrant
          ? t('people.guardianships.consents.clubGrant', { date })
          : entry.granted
            ? t('people.guardianships.consents.granted', { date })
            : entry.at
              ? t('people.guardianships.consents.withdrawn', { date })
              : t('people.guardianships.consents.notGranted')
        return (
          <li key={kind} data-testid={clubGrant ? 'people-image-consent-club-grant' : undefined}>
            <StatusTag status={clubGrant ? 'warning' : entry.granted ? 'success' : 'neutral'}>
              {`${t(`people.guardianships.consents.${kind}`)}: ${state}`}
            </StatusTag>
          </li>
        )
      })}
    </ul>
  )
}

type EditorState = {
  relation: string
  isPrimaryPayer: boolean
  validFrom: string
  validTo: string
  consents: ConsentFlags
}

function GuardianshipItem({
  row,
  counterpart,
  canManage,
  busy,
  onEnd,
  onSave,
  onChanged,
  t,
}: {
  row: GuardianshipRow
  counterpart: PersonListRow | undefined
  canManage: boolean
  busy: boolean
  onEnd: (row: GuardianshipRow) => void
  onSave: (row: GuardianshipRow, state: EditorState) => Promise<boolean>
  onChanged: () => Promise<void>
  t: Translate
}) {
  const today = useClubToday()
  const [editor, setEditor] = React.useState<EditorState | null>(null)
  const status = periodStatus(row.validFrom, row.validTo, today)
  const counterpartId = counterpart?.id
  return (
    <li className="flex flex-col gap-3 py-3" data-testid="people-guardianship-row" data-guardianship-id={row.id}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          {counterpartId ? (
            <Link className="font-medium underline-offset-4 hover:underline" href={`${PERSONS_HREF}/${counterpartId}`}>
              {personName(counterpart) || t('people.common.empty')}
            </Link>
          ) : (
            <span className="font-medium">{t('people.common.empty')}</span>
          )}
          <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
            <span>{t(`people.guardianships.relation.${row.relation}`)}</span>
            <span data-testid="people-guardianship-period">{periodLabel(t, row.validFrom, row.validTo)}</span>
            <StatusTag status={status === 'active' ? 'success' : 'neutral'}>{t(`people.common.${status}`)}</StatusTag>
            {row.isPrimaryPayer ? <StatusTag status="info">{t('people.guardianships.primaryPayer')}</StatusTag> : null}
          </span>
        </div>
        {canManage && !editor ? (
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                setEditor({
                  relation: row.relation,
                  isPrimaryPayer: row.isPrimaryPayer,
                  validFrom: row.validFrom ?? today,
                  validTo: row.validTo ?? '',
                  consents: consentFlags(row),
                })
              }}
            >
              {t('people.guardianships.actions.edit')}
            </Button>
            {status !== 'ended' ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  onEnd(row)
                }}
              >
                {t('people.guardianships.actions.end')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <ConsentBadges row={row} t={t} />
      {row.consents ? (
        <ImageConsentStaff
          subjectPersonId={row.wardPersonId}
          granted={row.consents.image.granted}
          canManage={canManage}
          target={{ kind: 'guardianship', guardianshipId: row.id, lockToken: row.updatedAt }}
          onChanged={onChanged}
        />
      ) : null}
      {editor ? (
        <form
          className="bg-muted/30 flex flex-col gap-3 rounded-md border p-3"
          onSubmit={(event) => {
            event.preventDefault()
            void onSave(row, editor).then((saved) => {
              if (saved) setEditor(null)
            })
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`relation-${row.id}`}>{t('people.guardianships.fields.relation')}</Label>
              <RelationSelect
                id={`relation-${row.id}`}
                value={editor.relation}
                onChange={(relation) => {
                  setEditor({ ...editor, relation })
                }}
                disabled={busy}
                t={t}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`valid-from-${row.id}`}>{t('people.guardianships.fields.validFrom')}</Label>
              <Input
                id={`valid-from-${row.id}`}
                type="date"
                required
                value={editor.validFrom}
                disabled={busy}
                onChange={(event) => {
                  setEditor({ ...editor, validFrom: event.target.value })
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`valid-to-${row.id}`}>{t('people.guardianships.fields.validTo')}</Label>
              <Input
                id={`valid-to-${row.id}`}
                type="date"
                value={editor.validTo}
                disabled={busy}
                onChange={(event) => {
                  setEditor({ ...editor, validTo: event.target.value })
                }}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id={`payer-${row.id}`}
              checked={editor.isPrimaryPayer}
              disabled={busy}
              onCheckedChange={(checked) => {
                setEditor({ ...editor, isPrimaryPayer: checked === true })
              }}
            />
            <Label htmlFor={`payer-${row.id}`}>{t('people.guardianships.primaryPayer')}</Label>
          </div>
          {row.consents ? (
            <ConsentCheckboxes
              idPrefix={`consent-${row.id}`}
              value={editor.consents}
              onChange={(consents) => {
                setEditor({ ...editor, consents })
              }}
              disabled={busy}
              t={t}
            />
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={busy || !editor.validFrom}>
              {t('people.common.save')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                setEditor(null)
              }}
            >
              {t('people.common.cancel')}
            </Button>
          </div>
        </form>
      ) : null}
    </li>
  )
}

type AddRole = 'guardian' | 'ward'

/** Adds a guardian (`role` `guardian`) or a ward (`ward`) of the person; people already linked are not offered. */
function AddGuardianship({
  personId,
  role,
  linkedIds,
  busy,
  onAdd,
  onClose,
  canCreatePerson,
  t,
}: {
  personId: string
  role: AddRole
  linkedIds: ReadonlySet<string>
  /** `people.manage`: the empty search offers the in-place create; without it, who can add the person. */
  canCreatePerson: boolean
  busy: boolean
  onAdd: (body: Record<string, unknown>) => Promise<boolean>
  onClose: () => void
  t: Translate
}) {
  const today = useClubToday()
  const [otherId, setOtherId] = React.useState<string | null>(null)
  const [relation, setRelation] = React.useState<string>('parent')
  const [isPrimaryPayer, setIsPrimaryPayer] = React.useState(false)
  const [consents, setConsents] = React.useState<ConsentFlags>(NO_CONSENTS)
  const [validFrom, setValidFrom] = React.useState(today)
  // An empty person search offers "Add '{term}'" in place (people life-cycle spec REQ-L14, picker row 3): the new
  // person is created with four fields and selected.
  const [empty, setEmpty] = React.useState<{ state: PickerEmptyState; term: string } | null>(null)
  const [creating, setCreating] = React.useState<{ term: string | null } | null>(null)
  const [created, setCreated] = React.useState<PickerOption | null>(null)
  const lookupControls = React.useRef<{ setQuery: (value: string) => void } | null>(null)
  const createdLastName = React.useRef('')

  const fetchPersons = React.useCallback(
    async (query: string): Promise<LookupSelectItem[]> => {
      const params = new URLSearchParams({ pageSize: '20' })
      if (query.trim()) params.set('lastName', query.trim())
      const data = await readApiResultOrThrow<{ items?: PersonListRow[] }>(`/api/people/persons?${params.toString()}`)
      const items = (data.items ?? [])
        .filter((person) => person.id !== personId && !linkedIds.has(person.id))
        .map((person) => ({ id: person.id, title: personName(person), subtitle: person.birthDate }))
      const state = pickerEmptyState(items.length, query)
      setEmpty(state ? { state, term: query.trim() } : null)
      return items
    },
    [personId, linkedIds],
  )

  const createPerson = async (values: Record<string, string>): Promise<PickerOption> => {
    const call = await createCrud<{ id?: string }>('people/persons', {
      firstName: values.firstName,
      lastName: values.lastName,
      ...(values.birthDate ? { birthDate: values.birthDate } : {}),
      ...(values.email ? { email: values.email } : {}),
    })
    const id = call.result?.id
    if (!id) throw new Error(t('people.picker.person.createFailed'))
    createdLastName.current = values.lastName
    return { value: id, label: [values.firstName, values.lastName].join(' ') }
  }

  const selectCreated = (option: PickerOption) => {
    setCreated(option)
    setOtherId(option.value)
    setEmpty(null)
    // The search shows the new person, so the lookup marks it as the choice.
    lookupControls.current?.setQuery(createdLastName.current)
  }

  const submit = async () => {
    if (!otherId) return
    const added = await onAdd({
      guardianPersonId: role === 'ward' ? personId : otherId,
      wardPersonId: role === 'ward' ? otherId : personId,
      relation,
      isPrimaryPayer,
      consents,
      validFrom,
    })
    if (added) {
      setOtherId(null)
      setIsPrimaryPayer(false)
      setConsents(NO_CONSENTS)
    }
  }

  return (
    <form
      className="flex flex-col gap-3 border-t pt-4"
      aria-label={t(
        role === 'guardian' ? 'people.guardianships.add.guardianTitle' : 'people.guardianships.add.wardTitle',
      )}
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <h3 className="text-sm font-semibold">
        {t(role === 'guardian' ? 'people.guardianships.add.guardianTitle' : 'people.guardianships.add.wardTitle')}
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label>
            {t(role === 'guardian' ? 'people.guardianships.fields.guardian' : 'people.guardianships.fields.ward')}
          </Label>
          <LookupSelect
            value={otherId}
            onChange={setOtherId}
            fetchItems={fetchPersons}
            minQuery={0}
            placeholder={t('people.guardianships.fields.person.placeholder')}
            searchPlaceholder={t('people.guardianships.fields.person.search')}
            emptyLabel={t('people.guardianships.fields.person.empty')}
            loadingLabel={t('people.common.loading')}
            clearLabel={t('people.common.clear')}
            selectLabel={t('people.common.select')}
            selectedLabel={t('people.common.selected')}
            disabled={busy}
            onReady={(controls) => {
              lookupControls.current = controls
            }}
            selectedHintLabel={(id) => (created?.value === id ? created.label : id)}
          />
          {empty && !otherId ? (
            <PickerEmptyHint
              state={empty.state}
              term={empty.term}
              canCreate={canCreatePerson}
              create={{ kind: 'inline' }}
              labels={{
                none: t('people.picker.person.none'),
                noMatch: t('people.picker.person.noMatch'),
                add: t('people.picker.person.add'),
                addTerm: (term) => t('people.picker.person.addTerm', { term }),
                askAdmin: t('people.picker.askAdmin'),
              }}
              onCreate={(term) => {
                setCreating({ term })
              }}
              testId="people-guardianship-person-hint"
            />
          ) : null}
          <InlineCreateDialog
            id="people-guardianship-person-create"
            open={creating !== null}
            onOpenChange={(open) => {
              if (!open) setCreating(null)
            }}
            title={t('people.picker.person.createTitle')}
            description={t('people.picker.person.createHelp')}
            fields={[
              {
                id: 'firstName',
                label: t('people.persons.fields.firstName'),
                type: 'text',
                required: true,
                maxLength: 200,
              },
              {
                id: 'lastName',
                label: t('people.persons.fields.lastName'),
                type: 'text',
                required: true,
                maxLength: 200,
              },
              { id: 'birthDate', label: t('people.persons.fields.birthDate'), type: 'date' },
              { id: 'email', label: t('people.persons.fields.email'), type: 'email', maxLength: 320 },
            ]}
            initialValues={splitPersonName(creating?.term)}
            labels={{
              submit: t('people.picker.dialog.submit'),
              saving: t('people.picker.dialog.saving'),
              cancel: t('people.common.cancel'),
              close: t('people.picker.dialog.close'),
              required: t('people.picker.dialog.required'),
            }}
            notice={(values) => <DuplicateWarning values={values} testId="people-guardianship-person-duplicates" />}
            onCreate={createPerson}
            onCreated={selectCreated}
            describeError={(error) => ({ message: errorMessage(error, t('people.picker.person.createFailed')) })}
            testId="people-guardianship-person-create"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="people-guardianship-relation">{t('people.guardianships.fields.relation')}</Label>
          <RelationSelect
            id="people-guardianship-relation"
            value={relation}
            onChange={setRelation}
            disabled={busy}
            t={t}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="people-guardianship-from">{t('people.guardianships.fields.validFrom')}</Label>
          <Input
            id="people-guardianship-from"
            type="date"
            value={validFrom}
            disabled={busy}
            onChange={(event) => {
              setValidFrom(event.target.value)
            }}
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox
          id="people-guardianship-payer"
          checked={isPrimaryPayer}
          disabled={busy}
          onCheckedChange={(checked) => {
            setIsPrimaryPayer(checked === true)
          }}
        />
        <Label htmlFor="people-guardianship-payer">{t('people.guardianships.primaryPayer')}</Label>
      </div>
      <ConsentCheckboxes
        idPrefix="people-guardianship-consent"
        value={consents}
        onChange={setConsents}
        disabled={busy}
        t={t}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !otherId || !validFrom}>
          {t('people.guardianships.actions.add')}
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
          {t('people.common.cancel')}
        </Button>
      </div>
      {!otherId ? (
        <p className="text-muted-foreground text-xs">
          {t(role === 'guardian' ? 'people.guardianships.add.pickGuardian' : 'people.guardianships.add.pickWard')}
        </p>
      ) : null}
    </form>
  )
}

export function GuardianshipsPanel({ personId, canManage }: { personId: string; canManage: boolean }) {
  const t = useT()
  const today = useClubToday()
  const queryClient = useQueryClient()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [busy, setBusy] = React.useState(false)
  const [adding, setAdding] = React.useState<AddRole | null>(null)

  const query = useQuery({
    queryKey: ['people-guardianships', personId],
    queryFn: async () => {
      const data = await readApiResultOrThrow<{ items?: GuardianshipRow[] }>(
        `/api/people/guardianships?personId=${encodeURIComponent(personId)}&pageSize=100&sortField=validFrom&sortDir=desc`,
      )
      const rows = data.items ?? []
      const otherIds = [
        ...new Set(rows.map((row) => (row.guardianPersonId === personId ? row.wardPersonId : row.guardianPersonId))),
      ]
      const persons =
        otherIds.length > 0
          ? ((
              await readApiResultOrThrow<{ items?: PersonListRow[] }>(
                `/api/people/persons?ids=${encodeURIComponent(otherIds.join(','))}&pageSize=100`,
              )
            ).items ?? [])
          : []
      return { rows, persons: new Map(persons.map((person) => [person.id, person])) }
    },
  })

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['people-guardianships', personId] })
  }

  // A row's buttons stay disabled until the refresh after a write has brought the new lock tokens: released
  // earlier, a quick second click (Save again, End) sent the spent `updatedAt` and the server answered 409 (#1867,
  // lesson `release-row-buttons-after-the-refresh-not-before`). The ref refuses a click that lands before React
  // re-renders `busy`.
  const writing = React.useRef(false)
  const startWrite = (): boolean => {
    if (writing.current) return false
    writing.current = true
    setBusy(true)
    return true
  }
  const finishWrite = async () => {
    try {
      await refresh()
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  const add = async (body: Record<string, unknown>): Promise<boolean> => {
    if (!startWrite()) return false
    try {
      await apiCallOrThrow(
        '/api/people/guardianships',
        { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
        { errorMessage: t('people.guardianships.errors.add') },
      )
      flash(t('people.guardianships.flash.added'), 'success')
      return true
    } catch (error: unknown) {
      flash(errorMessage(error, t('people.guardianships.errors.add')), 'error')
      return false
    } finally {
      await finishWrite()
    }
  }

  const save = async (row: GuardianshipRow, state: EditorState): Promise<boolean> => {
    if (!startWrite()) return false
    try {
      const body = {
        id: row.id,
        relation: state.relation,
        isPrimaryPayer: state.isPrimaryPayer,
        validFrom: state.validFrom,
        validTo: state.validTo || null,
        ...(row.consents ? { consents: state.consents } : {}),
      }
      await withScopedApiRequestHeaders(buildOptimisticLockHeader(row.updatedAt), () =>
        apiCallOrThrow(
          '/api/people/guardianships',
          { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
          { errorMessage: t('people.guardianships.errors.save') },
        ),
      )
      flash(t('people.guardianships.flash.saved'), 'success')
      return true
    } catch (error: unknown) {
      if (!surfaceRecordConflict(error, t, { onRefresh: () => void refresh() })) {
        flash(errorMessage(error, t('people.guardianships.errors.save')), 'error')
      }
      return false
    } finally {
      await finishWrite()
    }
  }

  const end = async (row: GuardianshipRow) => {
    const confirmed = await confirm({ title: t('people.guardianships.confirm.end'), variant: 'destructive' })
    if (!confirmed) return
    if (!startWrite()) return
    try {
      await withScopedApiRequestHeaders(buildOptimisticLockHeader(row.updatedAt), () =>
        apiCallOrThrow(
          `/api/people/guardianships/${row.id}/end`,
          { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({}) },
          { errorMessage: t('people.guardianships.errors.end') },
        ),
      )
      flash(t('people.guardianships.flash.ended'), 'success')
    } catch (error: unknown) {
      if (!surfaceRecordConflict(error, t, { onRefresh: () => void refresh() })) {
        flash(errorMessage(error, t('people.guardianships.errors.end')), 'error')
      }
    } finally {
      await finishWrite()
    }
  }

  const rows = query.data?.rows ?? []
  const wards = rows.filter((row) => row.guardianPersonId === personId)
  const guardians = rows.filter((row) => row.wardPersonId === personId)
  // Links never chain (`guardianship_guardian_is_ward`, `guardianship_ward_is_guardian`): a person with a live
  // guardian gets no "Add a ward", a live guardian no "Add a guardian". Ended links do not count.
  const live = (row: GuardianshipRow) => periodStatus(row.validFrom, row.validTo, today) !== 'ended'
  const hasGuardian = guardians.some(live)
  const isGuardian = wards.some(live)
  const linkedIds = new Set(
    rows.filter(live).map((row) => (row.guardianPersonId === personId ? row.wardPersonId : row.guardianPersonId)),
  )
  const renderList = (title: string, list: GuardianshipRow[], counterpartOf: (row: GuardianshipRow) => string) =>
    list.length > 0 ? (
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-semibold">{title}</h3>
        <ul className="flex flex-col divide-y">
          {list.map((row) => (
            <GuardianshipItem
              key={row.id}
              row={row}
              counterpart={query.data?.persons.get(counterpartOf(row))}
              canManage={canManage}
              busy={busy}
              onEnd={(target) => {
                void end(target)
              }}
              onSave={save}
              onChanged={refresh}
              t={t}
            />
          ))}
        </ul>
      </div>
    ) : null

  return (
    <section className="bg-card flex flex-col gap-4 rounded-lg border p-4" aria-label={t('people.guardianships.title')}>
      <SectionHeader title={t('people.guardianships.title')} count={rows.length} />
      {query.isLoading ? <LoadingMessage label={t('people.common.loading')} /> : null}
      {query.error ? <ErrorMessage label={errorMessage(query.error, t('people.guardianships.errors.load'))} /> : null}
      {query.isSuccess && rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('people.guardianships.empty')}</p>
      ) : null}
      {renderList(t('people.guardianships.wards'), wards, (row) => row.wardPersonId)}
      {renderList(t('people.guardianships.guardians'), guardians, (row) => row.guardianPersonId)}
      {canManage && adding ? (
        <AddGuardianship
          key={adding}
          personId={personId}
          role={adding}
          linkedIds={linkedIds}
          busy={busy}
          onAdd={add}
          onClose={() => {
            setAdding(null)
          }}
          canCreatePerson={canManage}
          t={t}
        />
      ) : null}
      {canManage && !adding && query.isSuccess ? (
        <div className="flex flex-col gap-2 border-t pt-4">
          <div className="flex flex-wrap gap-2">
            {!isGuardian ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setAdding('guardian')
                }}
              >
                {t('people.guardianships.add.guardian')}
              </Button>
            ) : null}
            {!hasGuardian ? (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setAdding('ward')
                }}
              >
                {t('people.guardianships.add.ward')}
              </Button>
            ) : null}
          </div>
          {hasGuardian ? (
            <p className="text-muted-foreground text-xs">{t('people.guardianships.add.hasGuardianHint')}</p>
          ) : null}
          {isGuardian ? (
            <p className="text-muted-foreground text-xs">{t('people.guardianships.add.isGuardianHint')}</p>
          ) : null}
        </div>
      ) : null}
      {ConfirmDialogElement}
    </section>
  )
}
