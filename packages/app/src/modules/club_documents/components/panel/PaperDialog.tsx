'use client'
// "Record paper" of the panel status table (participation declarations spec REQ-PD09, *UI and Interaction Contracts*;
// phase 2, #1698): on a missing or no-confirmer row, a dialog for a signed paper received by staff — the date on the
// paper (required, today by default, not after today, not before the version), the version (the current one by
// default), the confirmer the paper names (or nobody named) and an optional note (≤ 200) → `POST …/confirmations`
// with `channel: 'paper'`. The panel status rows carry no confirmers, so the picker comes from
// `GET /groups/{id}/status` of the row's first group; when that read fails or finds nobody, only "nobody named" is
// offered and the dialog says so. A 422 with a `field` shows at that field; any other refusal in the dialog.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { calendarDateInZone } from '@vereino/core'
import {
  ErrorSummary,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  fieldProblemProps,
  focusFirstProblem,
  nullWhenForbidden,
  problemOf,
  type FieldProblem,
} from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { NOTE_MAX } from '../../lib/documents'
import {
  codedMessage,
  dateLabel,
  readGroupStatus,
  recordPaper,
  refusalOf,
  type Confirmer,
  type StatusRow,
  type Translate,
  type VersionRow,
} from './panel-client'

const DATE_FIELD = 'club-documents-paper-date'
const VERSION_FIELD = 'club-documents-paper-version'
const BY_FIELD = 'club-documents-paper-by'
const NOTE_FIELD = 'club-documents-paper-note'
const NOBODY = 'nobody'

function dateProblem(t: Translate, value: string, earliest: string, today: string, locale: string): string | null {
  if (!value) return t('club_documents.panel.paper.dateRequired')
  if (value > today) return t('club_documents.panel.paper.dateFuture')
  if (value < earliest) return t('club_documents.panel.paper.dateBeforeVersion', { date: dateLabel(earliest, locale) })
  return null
}

export function PaperDialog({
  documentId,
  row,
  versions,
  currentVersionId,
  timeZone,
  open,
  onOpenChange,
  onRecorded,
}: {
  documentId: string
  row: StatusRow
  versions: VersionRow[]
  currentVersionId: string | null
  timeZone: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onRecorded: () => Promise<void>
}) {
  const t = useT()
  const locale = useLocale()
  const today = React.useMemo(() => calendarDateInZone(new Date(), timeZone), [timeZone])
  const [confirmedOn, setConfirmedOn] = React.useState(today)
  const [versionId, setVersionId] = React.useState(currentVersionId ?? versions.at(0)?.id ?? '')
  const [byPersonId, setByPersonId] = React.useState(NOBODY)
  const [note, setNote] = React.useState('')
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [problems, setProblems] = React.useState<FieldProblem[]>([])

  const groupId = row.groups.at(0)?.id ?? null
  const picker = useQuery({
    queryKey: ['club_documents-panel-paper-confirmers', groupId],
    queryFn: () => nullWhenForbidden(() => readGroupStatus(groupId ?? '')),
    enabled: open && groupId !== null,
    retry: false,
  })
  const confirmers: Confirmer[] = React.useMemo(() => {
    const item = picker.data?.items.find((entry) => entry.id === documentId)
    return item?.rows.find((entry) => entry.personId === row.personId)?.confirmers ?? []
  }, [picker.data, documentId, row.personId])
  const pickerLoading = groupId !== null && picker.isLoading
  const pickerMissing = !pickerLoading && confirmers.length === 0

  const version = versions.find((entry) => entry.id === versionId) ?? null
  const earliest = version ? calendarDateInZone(new Date(version.publishedAt), timeZone) : ''

  const ownProblems = (date: string): FieldProblem[] => {
    const message = dateProblem(t, date, earliest, today, locale)
    return message ? [{ fieldId: DATE_FIELD, message }] : []
  }

  const submit = async () => {
    if (pending || !version) return
    const own = ownProblems(confirmedOn)
    setProblems(own)
    if (own.length > 0) {
      focusFirstProblem(own)
      return
    }
    setPending(true)
    setProblem(null)
    try {
      await recordPaper(documentId, {
        versionId: version.id,
        subjectPersonId: row.personId,
        confirmedOn,
        byPersonId: byPersonId === NOBODY ? null : byPersonId,
        note: note.trim() ? note.trim() : null,
      })
      onOpenChange(false)
      await onRecorded()
    } catch (error: unknown) {
      const { field } = refusalOf(error)
      const reason = (error as { problem?: unknown } | null)?.problem
      if (field === 'confirmedOn') {
        const message =
          reason === 'future'
            ? t('club_documents.panel.paper.dateFuture')
            : reason === 'before_publish'
              ? t('club_documents.panel.paper.dateBeforeVersion', { date: dateLabel(earliest, locale) })
              : codedMessage(t, error, t('club_documents.panel.paper.failed'))
        const next = [{ fieldId: DATE_FIELD, message }]
        setProblems(next)
        focusFirstProblem(next)
      } else if (field === 'byPersonId') {
        const next = [{ fieldId: BY_FIELD, message: t('club_documents.panel.paper.byInvalid') }]
        setProblems(next)
        focusFirstProblem(next)
      } else {
        setProblem(codedMessage(t, error, t('club_documents.panel.paper.failed')))
      }
    } finally {
      setPending(false)
    }
  }

  const dateError = problemOf(problems, DATE_FIELD)
  const byError = problemOf(problems, BY_FIELD)
  const name = row.displayName ?? t('club_documents.panel.noValue')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="default"
        closeAriaLabel={t('club_documents.panel.actions.close')}
        data-testid="club-documents-paper-dialog"
        onKeyDown={(event: React.KeyboardEvent) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            void submit()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('club_documents.panel.paper.title')}</DialogTitle>
          <DialogDescription>{t('club_documents.panel.paper.description', { name })}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <ErrorSummary
            title={t('foundation.forms.problemsTitle')}
            problems={problems}
            data-testid="club-documents-paper-problems"
          />
          <RequiredNote text={t('foundation.forms.requiredNote')} />
          <div className="flex flex-col gap-2">
            <Label htmlFor={DATE_FIELD}>
              {t('club_documents.panel.paper.date')}
              <RequiredMark />
            </Label>
            <Input
              id={DATE_FIELD}
              type="date"
              value={confirmedOn}
              min={earliest || undefined}
              max={today}
              disabled={pending}
              aria-required
              {...fieldProblemProps(problems, DATE_FIELD, `${DATE_FIELD}-help`)}
              data-testid="club-documents-paper-date"
              onChange={(event) => {
                setConfirmedOn(event.target.value)
                if (dateError && ownProblems(event.target.value).length === 0) setProblems([])
              }}
            />
            <p id={`${DATE_FIELD}-help`} className="text-muted-foreground text-xs">
              {t('club_documents.panel.paper.dateHelp')}
            </p>
            <FieldErrorMessage fieldId={DATE_FIELD} message={dateError} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={VERSION_FIELD}>{t('club_documents.panel.paper.version')}</Label>
            <Select
              value={versionId}
              disabled={pending || versions.length < 2}
              onValueChange={(value) => {
                setVersionId(value)
              }}
            >
              <SelectTrigger id={VERSION_FIELD} data-testid="club-documents-paper-version">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {versions.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    {entry.id === currentVersionId
                      ? t('club_documents.panel.paper.versionCurrent', { number: entry.number })
                      : t('club_documents.panel.version.number', { number: entry.number })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={BY_FIELD}>{t('club_documents.panel.paper.by')}</Label>
            <Select
              value={byPersonId}
              disabled={pending || pickerLoading}
              onValueChange={(value) => {
                setByPersonId(value)
                if (byError) setProblems([])
              }}
            >
              <SelectTrigger
                id={BY_FIELD}
                {...fieldProblemProps(problems, BY_FIELD, `${BY_FIELD}-help`)}
                data-testid="club-documents-paper-by"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NOBODY}>{t('club_documents.panel.paper.byNobody')}</SelectItem>
                {confirmers.map((entry) => (
                  <SelectItem key={entry.personId} value={entry.personId}>
                    {t(
                      entry.role === 'self'
                        ? 'club_documents.panel.paper.bySelf'
                        : 'club_documents.panel.paper.byGuardian',
                      { name: entry.displayName ?? t('club_documents.panel.noValue') },
                    )}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p
              id={`${BY_FIELD}-help`}
              className="text-muted-foreground text-xs"
              data-testid="club-documents-paper-by-help"
            >
              {pickerLoading
                ? t('club_documents.panel.paper.byLoading')
                : pickerMissing
                  ? t('club_documents.panel.paper.byUnavailable')
                  : t('club_documents.panel.paper.byHelp')}
            </p>
            <FieldErrorMessage fieldId={BY_FIELD} message={byError} />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={NOTE_FIELD}>{t('club_documents.panel.paper.note')}</Label>
            <Textarea
              id={NOTE_FIELD}
              value={note}
              maxLength={NOTE_MAX}
              rows={2}
              disabled={pending}
              aria-describedby={`${NOTE_FIELD}-help`}
              data-testid="club-documents-paper-note"
              onChange={(event) => {
                setNote(event.target.value)
              }}
            />
            <p id={`${NOTE_FIELD}-help`} className="text-muted-foreground text-xs">
              {t('club_documents.panel.paper.noteHelp', { count: note.length, max: NOTE_MAX })}
            </p>
          </div>
          {problem ? (
            <p className="text-destructive text-sm" role="alert" data-testid="club-documents-paper-problem">
              {problem}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                onOpenChange(false)
              }}
              data-testid="club-documents-paper-cancel"
            >
              {t('club_documents.panel.actions.cancel')}
            </Button>
            <Button type="submit" disabled={pending || !version} data-testid="club-documents-paper-confirm">
              {pending ? t('club_documents.panel.paper.saving') : t('club_documents.panel.paper.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
