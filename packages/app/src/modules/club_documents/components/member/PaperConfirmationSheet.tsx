'use client'
// "Record a paper one" on the phone status page (participation declarations spec J-PD04 step 3, REQ-PD09; phase 2,
// #1698): a bottom sheet (focus trapped by the platform `Sheet`) for one participant whose family brought the signed
// paper — the date on the paper (required, default today, not after today), who signed it (the participant's
// confirmers, or "nobody named") and an optional note (up to 200 characters). It posts `channel: 'paper'` for the
// document's current version. A failed check lists the problems in `ErrorSummary`, marks each field and moves the
// focus to the first one; a 422 that names a `field` shows at that field (#1331). The host keys the sheet by its
// target, so each participant opens a fresh form.
import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@open-mercato/ui/primitives/sheet'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FIELD_GROUP_ATTRIBUTE,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  fieldProblemProps,
  focusFirstProblem,
  problemOf,
  withServerProblem,
  type FieldProblem,
} from '@vereino/ui'
import { SheetContent } from '@/components/ui/dialog'
import {
  GROUP_STATUS_QUERY_KEY,
  PAPER_NOTE_MAX,
  formatCalendarDate,
  recordPaper,
  type StatusDocument,
  type StatusRow,
} from './staff-client'

const NOBODY = 'nobody'

export type PaperTarget = { document: StatusDocument; row: StatusRow }

type FieldKey = 'date' | 'by' | 'note'

export function PaperConfirmationSheet({
  target,
  groupId,
  today,
  onClose,
  onRecorded,
}: {
  target: PaperTarget | null
  groupId: string
  /** The club's calendar date: the default and the latest date on the paper. */
  today: string
  onClose: () => void
  onRecorded: (name: string) => void
}) {
  const t = useT()
  const locale = useLocale()
  const ids = React.useId()
  const queryClient = useQueryClient()
  const fieldId = (key: FieldKey) => `${ids}-${key}`
  const [date, setDate] = React.useState(today)
  const [by, setBy] = React.useState(NOBODY)
  const [note, setNote] = React.useState('')
  const [submitted, setSubmitted] = React.useState(false)
  const [server, setServer] = React.useState<FieldProblem | null>(null)
  const [failure, setFailure] = React.useState<string | null>(null)

  const own: FieldProblem[] = []
  if (submitted) {
    if (!date) own.push({ fieldId: fieldId('date'), message: t('club_documents.staff.paper.errors.dateRequired') })
    else if (date > today) {
      own.push({ fieldId: fieldId('date'), message: t('club_documents.staff.paper.errors.dateFuture') })
    }
    if (note.length > PAPER_NOTE_MAX) {
      own.push({
        fieldId: fieldId('note'),
        message: t('club_documents.staff.paper.errors.noteTooLong', { max: PAPER_NOTE_MAX }),
      })
    }
  }
  const order = (['date', 'by', 'note'] as const).map(fieldId)
  const problems = withServerProblem(own, server, order)

  const mutation = useMutation({
    mutationFn: async () => {
      if (!target?.document.currentVersion) throw new Error('[internal] the paper sheet has no current version')
      return recordPaper(target.document.id, {
        versionId: target.document.currentVersion.id,
        subjectPersonId: target.row.personId,
        confirmedOn: date,
        byPersonId: by === NOBODY ? null : by,
        note,
      })
    },
    onSuccess: async (outcome) => {
      if (outcome.ok) {
        await queryClient.invalidateQueries({ queryKey: [GROUP_STATUS_QUERY_KEY, groupId] })
        onRecorded(target?.row.displayName ?? t('club_documents.staff.unknownPerson'))
        return
      }
      if (outcome.status === 422 && (outcome.field === 'confirmedOn' || outcome.field === 'byPersonId')) {
        const key: FieldKey = outcome.field === 'confirmedOn' ? 'date' : 'by'
        const problem = {
          fieldId: fieldId(key),
          message: t(
            key === 'date'
              ? 'club_documents.staff.paper.errors.dateRejected'
              : 'club_documents.staff.paper.errors.byRejected',
          ),
        }
        setServer(problem)
        requestAnimationFrame(() => focusFirstProblem([problem]))
        return
      }
      setFailure(t('club_documents.staff.paper.errors.save'))
    },
    onError: () => {
      setFailure(t('club_documents.staff.paper.errors.save'))
    },
  })

  const submit = (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitted(true)
    setServer(null)
    setFailure(null)
    const check: FieldProblem[] = []
    if (!date || date > today) check.push({ fieldId: fieldId('date'), message: '' })
    if (note.length > PAPER_NOTE_MAX) check.push({ fieldId: fieldId('note'), message: '' })
    if (check.length > 0) {
      requestAnimationFrame(() => focusFirstProblem(check))
      return
    }
    mutation.mutate()
  }

  const confirmers = target?.row.confirmers ?? []
  const name = target?.row.displayName ?? t('club_documents.staff.unknownPerson')
  const pending = mutation.isPending

  return (
    <Sheet
      open={target !== null}
      onOpenChange={(open) => {
        if (!open && !pending) onClose()
      }}
    >
      <SheetContent
        side="bottom"
        className="max-h-dvh rounded-t-xl"
        closeLabel={t('club_documents.staff.paper.close')}
        data-testid="club-documents-paper-sheet"
      >
        <form noValidate onSubmit={submit} className="flex min-h-0 flex-col">
          <SheetHeader>
            <SheetTitle>{t('club_documents.staff.paper.title')}</SheetTitle>
            <SheetDescription>
              {t('club_documents.staff.paper.description', {
                name,
                title: target?.document.title ?? '',
                number: target?.document.currentVersion?.number ?? '',
              })}
            </SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-2">
            <ErrorSummary
              title={t('foundation.forms.problemsTitle')}
              problems={problems}
              data-testid="club-documents-paper-problems"
            />
            <RequiredNote text={t('foundation.forms.requiredNote')} />
            <div className="flex flex-col gap-1">
              <Label htmlFor={fieldId('date')}>
                {t('club_documents.staff.paper.date')}
                <RequiredMark />
              </Label>
              <Input
                id={fieldId('date')}
                type="date"
                className="min-h-11"
                value={date}
                max={today}
                aria-required="true"
                disabled={pending}
                data-testid="club-documents-paper-date"
                {...fieldProblemProps(problems, fieldId('date'), `${fieldId('date')}-hint`)}
                onChange={(event) => {
                  setDate(event.target.value)
                  if (server?.fieldId === fieldId('date')) setServer(null)
                }}
              />
              <p id={`${fieldId('date')}-hint`} className="text-muted-foreground text-xs">
                {t('club_documents.staff.paper.dateHint', { date: formatCalendarDate(today, locale) })}
              </p>
              <FieldErrorMessage fieldId={fieldId('date')} message={problemOf(problems, fieldId('date'))} />
            </div>
            <fieldset
              id={fieldId('by')}
              {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}
              className="flex flex-col gap-1"
              {...fieldProblemProps(problems, fieldId('by'))}
            >
              <legend className="mb-1 text-sm font-medium">{t('club_documents.staff.paper.by')}</legend>
              {[
                ...confirmers.map((confirmer) => ({
                  value: confirmer.personId,
                  label: t(`club_documents.staff.paper.confirmer.${confirmer.role}`, {
                    name: confirmer.displayName ?? t('club_documents.staff.unknownPerson'),
                  }),
                })),
                { value: NOBODY, label: t('club_documents.staff.paper.nobody') },
              ].map((option) => (
                <label key={option.value} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                  <input
                    type="radio"
                    name={fieldId('by')}
                    value={option.value}
                    checked={by === option.value}
                    disabled={pending}
                    className="size-5"
                    data-testid="club-documents-paper-by"
                    onChange={() => {
                      setBy(option.value)
                      if (server?.fieldId === fieldId('by')) setServer(null)
                    }}
                  />
                  <span className="break-words">{option.label}</span>
                </label>
              ))}
              <FieldErrorMessage fieldId={fieldId('by')} message={problemOf(problems, fieldId('by'))} />
            </fieldset>
            <div className="flex flex-col gap-1">
              <Label htmlFor={fieldId('note')}>{t('club_documents.staff.paper.note')}</Label>
              <Textarea
                id={fieldId('note')}
                value={note}
                rows={3}
                disabled={pending}
                data-testid="club-documents-paper-note"
                {...fieldProblemProps(problems, fieldId('note'), `${fieldId('note')}-hint`)}
                onChange={(event) => {
                  setNote(event.target.value)
                }}
              />
              <p id={`${fieldId('note')}-hint`} className="text-muted-foreground text-xs">
                {t('club_documents.staff.paper.noteHint', { count: note.length, max: PAPER_NOTE_MAX })}
              </p>
              <FieldErrorMessage fieldId={fieldId('note')} message={problemOf(problems, fieldId('note'))} />
            </div>
            {failure ? (
              <p role="alert" className="text-destructive text-sm" data-testid="club-documents-paper-error">
                {failure}
              </p>
            ) : null}
          </div>
          <SheetFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              disabled={pending}
              onClick={onClose}
            >
              {t('club_documents.staff.paper.cancel')}
            </Button>
            <Button
              type="submit"
              className="min-h-11 w-full sm:w-auto"
              disabled={pending}
              data-testid="club-documents-paper-submit"
            >
              {t(pending ? 'club_documents.staff.paper.saving' : 'club_documents.staff.paper.submit')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
