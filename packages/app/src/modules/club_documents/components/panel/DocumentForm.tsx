'use client'
// `/backend/club/documents/create` and `/backend/club/documents/[id]` (participation declarations spec *UI and
// Interaction Contracts*, J-PD01, J-PD05; REQ-PD01, REQ-PD02, REQ-PD06, REQ-PD14; #1697): the document's fields in a
// `CrudForm` — kind, title (1–120), scope (the whole club, a section or a group, picked by name), valid from / until and
// the draft text of the next version (≤ 20 000 characters, club text without personal data). Kind and scope are fixed
// once a version was published; an archived document is read-only. The editor adds Publish (`PublishDialog`), Archive
// and Restore, the versions with their print links, and the status table. A stale save (409) shows the platform's
// conflict bar and reloads the document; a 422 with a `field` shows at that field. Phase 2 (#1698): "Copy for the next
// term" (`CopyDialog`, J-PD07) on a published or archived document, "Remind" (REQ-PD07: a confirm dialog, then the
// count and the next allowed date; a 429 names that date) on a published document that asks, and "Record paper" in the
// status table (REQ-PD09).
import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CrudForm, type CrudField, type CrudFormGroup } from '@open-mercato/ui/backend/CrudForm'
import { ErrorMessage, RecordNotFoundState } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { createCrudFormError } from '@open-mercato/ui/backend/utils/serverErrors'
import { withFlash } from '@open-mercato/ui/backend/utils/flash'
import { Button } from '@open-mercato/ui/primitives/button'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { calendarDateInZone } from '@vereino/core'
import { StatusTag, browserTimeZone, useClubTimeZone } from '@vereino/ui'
import {
  BODY_MAX,
  DOCUMENT_KINDS,
  SCOPE_KINDS,
  TITLE_MAX,
  type DocumentKind,
  type ScopeKind,
} from '../../lib/documents'
import { isAsking } from '../../lib/status'
import { CopyDialog } from './CopyDialog'
import { DocumentStatusTable } from './DocumentStatusTable'
import { DocumentVersions } from './DocumentVersions'
import { PublishDialog } from './PublishDialog'
import {
  DOCUMENTS_KEY,
  DOCUMENT_KEY,
  LIST_HREF,
  STATUS_KEY,
  codedMessage,
  createDocument,
  dateLabel,
  documentAction,
  documentStatusTag,
  groupOptions,
  kindLabel,
  nextAllowedOnOf,
  pluralKey,
  readDocument,
  readVersionBody,
  refusalOf,
  remindDocument,
  sectionOptions,
  updateDocument,
  type DocumentDetail,
  type Translate,
} from './panel-client'

const ENTITY_ID = 'club_documents:document'

type DocumentFormValues = {
  id?: string
  kind: DocumentKind | ''
  title: string
  scopeKind: ScopeKind | ''
  sectionId: string | null
  groupId: string | null
  validFrom: string | null
  validUntil: string | null
  draftBody: string
  updatedAt?: string | null
}

const FORM_FIELDS = ['kind', 'title', 'scopeKind', 'sectionId', 'groupId', 'validFrom', 'validUntil', 'draftBody']

function textOrNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

/** The draft text editor: a long textarea with a counter, and (when empty) "start from the current version". */
function DraftBodyField({
  id,
  value,
  disabled,
  setValue,
  currentVersion,
  error,
  label,
}: {
  id: string
  label: string
  value: unknown
  disabled?: boolean
  setValue: (value: unknown) => void
  currentVersion: { id: string; number: number } | null
  error?: string
}) {
  const t = useT()
  const [loading, setLoading] = React.useState(false)
  const text = typeof value === 'string' ? value : ''
  const startFromCurrent = async () => {
    if (!currentVersion) return
    setLoading(true)
    try {
      setValue(await readVersionBody(currentVersion.id))
    } catch (cause: unknown) {
      flash(codedMessage(t, cause, t('club_documents.panel.form.draftBody.copyFailed')), 'error')
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <Textarea
        id={id}
        value={text}
        rows={14}
        maxLength={BODY_MAX}
        disabled={disabled}
        // CrudForm does not tie a custom field's label to its control.
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-count`}
        data-testid="club-documents-form-draft-body"
        onChange={(event) => {
          setValue(event.target.value)
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={`${id}-count`} className="text-muted-foreground text-xs tabular-nums">
          {t('club_documents.panel.form.draftBody.count', { count: text.length, max: BODY_MAX })}
        </span>
        {currentVersion && text.length === 0 && !disabled ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void startFromCurrent()}
            data-testid="club-documents-form-copy-current"
          >
            {t('club_documents.panel.form.draftBody.copyCurrent', { number: currentVersion.number })}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

function useDocumentFields(
  t: Translate,
  options: { scopeFixed: boolean; currentVersion: { id: string; number: number } | null },
) {
  const { scopeFixed, currentVersion } = options
  const fixedHelp = scopeFixed ? t('club_documents.panel.form.fixedAfterPublish') : undefined
  const draftBodyLabel = currentVersion
    ? t('club_documents.panel.form.draftBody.next', { number: currentVersion.number + 1 })
    : t('club_documents.panel.form.draftBody')
  const fields = React.useMemo<CrudField[]>(
    () => [
      {
        id: 'kind',
        label: t('club_documents.panel.form.kind'),
        type: 'select',
        required: true,
        disabled: scopeFixed,
        description: fixedHelp ?? t('club_documents.panel.form.kind.help'),
        options: DOCUMENT_KINDS.map((kind) => ({ value: kind, label: kindLabel(t, kind) })),
        layout: 'half',
      },
      {
        id: 'title',
        label: t('club_documents.panel.form.title'),
        type: 'text',
        required: true,
        maxLength: TITLE_MAX,
        layout: 'half',
      },
      {
        id: 'scopeKind',
        label: t('club_documents.panel.form.scopeKind'),
        type: 'select',
        required: true,
        disabled: scopeFixed,
        description: fixedHelp ?? t('club_documents.panel.form.scopeKind.help'),
        options: SCOPE_KINDS.map((kind) => ({ value: kind, label: t(`club_documents.panel.scopeKind.${kind}`) })),
        layout: 'half',
      },
      {
        id: 'sectionId',
        label: t('club_documents.panel.form.section'),
        type: 'select',
        required: true,
        disabled: scopeFixed,
        loadOptions: () => sectionOptions(),
        visibleWhen: { field: 'scopeKind', equals: 'section' },
        layout: 'half',
      },
      {
        id: 'groupId',
        label: t('club_documents.panel.form.group'),
        type: 'select',
        required: true,
        disabled: scopeFixed,
        loadOptions: () => groupOptions(),
        visibleWhen: { field: 'scopeKind', equals: 'group' },
        layout: 'half',
      },
      {
        id: 'validFrom',
        label: t('club_documents.panel.form.validFrom'),
        type: 'date',
        description: t('club_documents.panel.form.validFrom.help'),
        layout: 'half',
      },
      {
        id: 'validUntil',
        label: t('club_documents.panel.form.validUntil'),
        type: 'date',
        description: t('club_documents.panel.form.validUntil.help'),
        layout: 'half',
      },
      {
        id: 'draftBody',
        label: draftBodyLabel,
        type: 'custom',
        description: t('club_documents.panel.form.draftBody.help'),
        component: ({ id, value, disabled, setValue, error }) => (
          <DraftBodyField
            id={id}
            label={draftBodyLabel}
            value={value}
            disabled={disabled}
            setValue={setValue}
            currentVersion={currentVersion}
            error={error}
          />
        ),
      },
    ],
    [t, scopeFixed, fixedHelp, currentVersion, draftBodyLabel],
  )
  const groups = React.useMemo<CrudFormGroup[]>(
    () => [
      {
        id: 'details',
        title: t('club_documents.panel.form.groups.details'),
        column: 1,
        fields: ['kind', 'title', 'scopeKind', 'sectionId', 'groupId', 'validFrom', 'validUntil'],
      },
      { id: 'text', title: t('club_documents.panel.form.groups.text'), column: 1, fields: ['draftBody'] },
    ],
    [t],
  )
  return { fields, groups }
}

/** The client checks the server repeats: the picked section or group of its scope, and the order of the dates. */
function checkValues(t: Translate, values: Partial<DocumentFormValues>) {
  const errors: Record<string, string> = {}
  if (values.scopeKind === 'section' && !values.sectionId)
    errors.sectionId = t('club_documents.panel.form.sectionRequired')
  if (values.scopeKind === 'group' && !values.groupId) errors.groupId = t('club_documents.panel.form.groupRequired')
  const from = textOrNull(values.validFrom)
  const until = textOrNull(values.validUntil)
  if (from && until && until < from) errors.validUntil = t('club_documents.panel.form.datesInverted')
  if (Object.keys(errors).length > 0) throw createCrudFormError(t('club_documents.panel.form.invalid'), errors)
}

function scopePayload(values: Partial<DocumentFormValues>) {
  const scopeKind = values.scopeKind || 'club'
  return {
    kind: values.kind || undefined,
    scopeKind,
    sectionId: scopeKind === 'section' ? (values.sectionId ?? null) : null,
    groupId: scopeKind === 'group' ? (values.groupId ?? null) : null,
  }
}

function basePayload(values: Partial<DocumentFormValues>) {
  return {
    title: typeof values.title === 'string' ? values.title.trim() : '',
    validFrom: textOrNull(values.validFrom),
    validUntil: textOrNull(values.validUntil),
    draftBody: typeof values.draftBody === 'string' && values.draftBody.trim() ? values.draftBody : null,
  }
}

/** A refused save as the form shows it: a 422 with a `field` at that field, everything else as it came. */
function formError(t: Translate, error: unknown): unknown {
  const { code, field } = refusalOf(error)
  if (field && FORM_FIELDS.includes(field)) {
    const message =
      field === 'validUntil'
        ? t('club_documents.panel.form.datesInverted')
        : field === 'draftBody'
          ? t('club_documents.panel.form.draftBody.tooLong', { max: BODY_MAX })
          : codedMessage(t, error, t('club_documents.panel.form.invalid'))
    return createCrudFormError(message, { [field]: message }, { status: 422 })
  }
  if (code === 'club_documents_scope_not_found') {
    const message = t('club_documents.errors.club_documents_scope_not_found')
    return createCrudFormError(message, { sectionId: message, groupId: message }, { status: 404 })
  }
  return error
}

export function DocumentCreateForm() {
  const t = useT()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { fields, groups } = useDocumentFields(t, { scopeFixed: false, currentVersion: null })
  return (
    <CrudForm<DocumentFormValues>
      title={t('club_documents.panel.create.title')}
      titleHeadingLevel={1}
      backHref={LIST_HREF}
      cancelHref={LIST_HREF}
      entityId={ENTITY_ID}
      fields={fields}
      groups={groups}
      initialValues={{
        kind: 'rules',
        title: '',
        scopeKind: 'club',
        sectionId: null,
        groupId: null,
        validFrom: null,
        validUntil: null,
        draftBody: '',
      }}
      submitLabel={t('club_documents.panel.actions.saveDraft')}
      onSubmit={async (values) => {
        checkValues(t, values)
        let id: string | undefined
        try {
          const created = await createDocument({ ...scopePayload(values), ...basePayload(values) })
          id = created?.id
        } catch (error: unknown) {
          throw formError(t, error)
        }
        await queryClient.invalidateQueries({ queryKey: [DOCUMENTS_KEY] })
        router.push(
          withFlash(id ? `${LIST_HREF}/${id}` : LIST_HREF, t('club_documents.panel.flash.created'), 'success'),
        )
      }}
    />
  )
}

export function DocumentEditForm({ id }: { id: string }) {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const timeZone = useClubTimeZone() ?? browserTimeZone()
  const queryClient = useQueryClient()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [publishOpen, setPublishOpen] = React.useState(false)
  // A new key per opening starts the dialog fresh (switch on, no reason).
  const [publishKey, setPublishKey] = React.useState(0)
  const [dirty, setDirty] = React.useState(false)
  const [acting, setActing] = React.useState(false)
  const [copyOpen, setCopyOpen] = React.useState(false)
  const [copyKey, setCopyKey] = React.useState(0)
  // The date "Remind" is allowed again, once a reminder was sent or refused as too soon.
  const [remindAgainOn, setRemindAgainOn] = React.useState<string | null>(null)
  const query = useQuery({ queryKey: [DOCUMENT_KEY, id], queryFn: () => readDocument(id), retry: false })
  const document: DocumentDetail | null = query.data ?? null
  const latest = document?.versions[0] ?? null
  const currentVersion = React.useMemo(() => (latest ? { id: latest.id, number: latest.number } : null), [latest])
  const scopeFixed = (document?.versions.length ?? 0) > 0
  const { fields, groups } = useDocumentFields(t, { scopeFixed, currentVersion })

  const reload = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [DOCUMENT_KEY, id] }),
      queryClient.invalidateQueries({ queryKey: [DOCUMENTS_KEY] }),
      queryClient.invalidateQueries({ queryKey: [STATUS_KEY, id] }),
    ])
  }, [queryClient, id])

  if (query.error) {
    if (refusalOf(query.error).status === 404) {
      return (
        <RecordNotFoundState
          label={t('club_documents.errors.club_documents_not_found')}
          backHref={LIST_HREF}
          backLabel={t('club_documents.panel.actions.back')}
        />
      )
    }
    return <ErrorMessage label={codedMessage(t, query.error, t('club_documents.panel.errors.loadOne'))} />
  }

  const archived = document?.status === 'archived'
  const runAction = async (action: 'archive' | 'restore') => {
    if (!document || acting) return
    if (action === 'archive') {
      const confirmed = await confirm({
        title: t('club_documents.panel.archive.confirmTitle'),
        text: t('club_documents.panel.archive.confirmText'),
        confirmText: t('club_documents.panel.actions.archive'),
      })
      if (!confirmed) return
    }
    setActing(true)
    try {
      await documentAction(document.id, action, { updatedAt: document.updatedAt })
      flash(t(`club_documents.panel.flash.${action === 'archive' ? 'archived' : 'restored'}`), 'success')
    } catch (error: unknown) {
      if (!surfaceRecordConflict(error, t, { onRefresh: () => void reload() })) {
        flash(codedMessage(t, error, t('club_documents.panel.errors.action')), 'error')
      }
    } finally {
      setActing(false)
    }
    await reload()
  }

  const remind = async () => {
    if (!document || acting) return
    const confirmed = await confirm({
      title: t('club_documents.panel.remind.confirmTitle'),
      text: t('club_documents.panel.remind.confirmText'),
      confirmText: t('club_documents.panel.remind.confirm'),
    })
    if (!confirmed) return
    setActing(true)
    try {
      const result = await remindDocument(document.id)
      const recipients = result?.recipients ?? 0
      const next = result?.nextAllowedAt ?? null
      setRemindAgainOn(next)
      const sent =
        recipients === 0
          ? t('club_documents.panel.remind.sentNone')
          : t(pluralKey('club_documents.panel.remind.sent', recipients, locale), { count: recipients })
      flash(
        next ? `${sent} ${t('club_documents.panel.remind.againOn', { date: dateLabel(next, locale) })}` : sent,
        'success',
      )
    } catch (error: unknown) {
      const next = nextAllowedOnOf(error)
      if (refusalOf(error).code === 'club_documents_reminder_too_soon' && next) {
        setRemindAgainOn(next)
        flash(t('club_documents.panel.remind.againOn', { date: dateLabel(next, locale) }), 'error')
      } else {
        flash(codedMessage(t, error, t('club_documents.panel.remind.failed')), 'error')
      }
    } finally {
      setActing(false)
    }
  }

  const today = calendarDateInZone(new Date(), timeZone)
  const asking = document ? isAsking({ status: document.status, validUntil: document.validUntil }, today) : false
  const remindBlocked = remindAgainOn !== null && today < remindAgainOn
  const savedDraftEmpty = !document?.draftBody
  const publishHint = dirty
    ? t('club_documents.panel.publish.saveFirst')
    : savedDraftEmpty
      ? t('club_documents.panel.publish.needsText')
      : null

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold break-words" data-testid="club-documents-edit-title">
            {document?.title ?? t('club_documents.panel.edit.title')}
          </h1>
          {document ? (
            <StatusTag status={documentStatusTag(document.status)}>
              <span data-testid="club-documents-edit-status">
                {t(`club_documents.panel.status.${document.status}`)}
              </span>
            </StatusTag>
          ) : null}
        </div>
        {document ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {!archived ? (
                <Button
                  type="button"
                  disabled={acting || dirty || savedDraftEmpty}
                  aria-describedby={publishHint ? 'club-documents-publish-hint' : undefined}
                  onClick={() => {
                    setPublishKey((current) => current + 1)
                    setPublishOpen(true)
                  }}
                  data-testid="club-documents-publish"
                >
                  {t('club_documents.panel.actions.publish')}
                </Button>
              ) : null}
              {document.status === 'published' ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={acting}
                  onClick={() => void runAction('archive')}
                  data-testid="club-documents-archive"
                >
                  {t('club_documents.panel.actions.archive')}
                </Button>
              ) : null}
              {archived ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={acting}
                  onClick={() => void runAction('restore')}
                  data-testid="club-documents-restore"
                >
                  {t('club_documents.panel.actions.restore')}
                </Button>
              ) : null}
              {asking ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={acting || remindBlocked}
                  aria-describedby={remindAgainOn ? 'club-documents-remind-hint' : undefined}
                  onClick={() => void remind()}
                  data-testid="club-documents-remind"
                >
                  {t('club_documents.panel.remind.action')}
                </Button>
              ) : null}
              {document.status !== 'draft' ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={acting}
                  onClick={() => {
                    setCopyKey((current) => current + 1)
                    setCopyOpen(true)
                  }}
                  data-testid="club-documents-copy"
                >
                  {t('club_documents.panel.copy.action')}
                </Button>
              ) : null}
            </div>
            {asking && remindAgainOn ? (
              <p
                id="club-documents-remind-hint"
                className="text-muted-foreground text-sm"
                data-testid="club-documents-remind-hint"
              >
                {t('club_documents.panel.remind.againOn', { date: dateLabel(remindAgainOn, locale) })}
              </p>
            ) : null}
            {!archived && publishHint ? (
              <p id="club-documents-publish-hint" className="text-muted-foreground text-sm">
                {publishHint}
              </p>
            ) : null}
            {archived ? (
              <p className="text-muted-foreground text-sm" data-testid="club-documents-archived-note">
                {t('club_documents.panel.archive.note')}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <CrudForm<DocumentFormValues>
        key={document ? document.updatedAt : 'loading'}
        title={t('club_documents.panel.edit.formTitle')}
        titleHeadingLevel={2}
        backHref={LIST_HREF}
        cancelHref={LIST_HREF}
        entityId={ENTITY_ID}
        fields={fields}
        groups={groups}
        isLoading={query.isLoading}
        loadingMessage={t('club_documents.panel.loading')}
        readOnly={archived}
        onDirtyChange={setDirty}
        initialValues={{
          id,
          kind: document?.kind ?? '',
          title: document?.title ?? '',
          scopeKind: document?.scopeKind ?? '',
          sectionId: document?.sectionId ?? null,
          groupId: document?.groupId ?? null,
          validFrom: document?.validFrom ?? null,
          validUntil: document?.validUntil ?? null,
          draftBody: document?.draftBody ?? '',
          updatedAt: document?.updatedAt ?? null,
        }}
        submitLabel={t('club_documents.panel.actions.save')}
        onSubmit={async (values) => {
          if (!document) return
          checkValues(t, values)
          try {
            await updateDocument(document.id, {
              updatedAt: document.updatedAt,
              ...(scopeFixed ? {} : scopePayload(values)),
              ...basePayload(values),
            })
          } catch (error: unknown) {
            // A stale save keeps the typed text: the form shows the platform's conflict bar, whose refresh reloads.
            throw formError(t, error)
          }
          flash(t('club_documents.panel.flash.saved'), 'success')
          await reload()
        }}
      />
      {document ? <DocumentVersions versions={document.versions} currentVersionId={document.currentVersionId} /> : null}
      {document && document.status !== 'draft' ? (
        <DocumentStatusTable
          documentId={document.id}
          scopeKind={document.scopeKind}
          sectionId={document.sectionId}
          paper={
            document.status === 'published'
              ? { versions: document.versions, currentVersionId: document.currentVersionId }
              : null
          }
        />
      ) : null}
      {document ? (
        <PublishDialog
          key={publishKey}
          documentId={document.id}
          updatedAt={document.updatedAt}
          open={publishOpen}
          onOpenChange={setPublishOpen}
          onPublished={async ({ number }) => {
            flash(
              number === null
                ? t('club_documents.panel.flash.publishedPlain')
                : t('club_documents.panel.flash.published', { number }),
              'success',
            )
            await reload()
          }}
          onConflict={reload}
        />
      ) : null}
      {document && document.status !== 'draft' ? (
        <CopyDialog
          key={copyKey}
          document={document}
          open={copyOpen}
          onOpenChange={setCopyOpen}
          onCopied={async (copyId) => {
            await queryClient.invalidateQueries({ queryKey: [DOCUMENTS_KEY] })
            router.push(
              withFlash(
                copyId ? `${LIST_HREF}/${copyId}` : LIST_HREF,
                t('club_documents.panel.flash.copied'),
                'success',
              ),
            )
          }}
        />
      ) : null}
      {ConfirmDialogElement}
    </div>
  )
}
