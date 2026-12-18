'use client'
// "Copy for the next term" of the panel editor (participation declarations spec J-PD07, DD-PD07, REQ-PD01; phase 2,
// #1698): on a published or archived document, a dialog with the new draft's title (prefilled with the source's) and
// its term dates (prefilled one year after the source's, when it has them) → `POST …/copy`, then the editor of the new
// draft. A 422 (`validUntil` before `validFrom`) shows at its field; any other refusal in the dialog.
import * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  fieldProblemProps,
  focusFirstProblem,
  problemOf,
  type FieldProblem,
} from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { TITLE_MAX } from '../../lib/documents'
import { codedMessage, copyDocument, refusalOf, type DocumentDetail, type Translate } from './panel-client'

const TITLE_FIELD = 'club-documents-copy-title'
const FROM_FIELD = 'club-documents-copy-valid-from'
const UNTIL_FIELD = 'club-documents-copy-valid-until'

/** The same calendar date one year later (29 February → 28 February), or '' for none. */
function nextYear(value: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year + 1, month - 1, day))
  if (date.getUTCMonth() !== month - 1) date.setUTCDate(0)
  return date.toISOString().slice(0, 10)
}

function ownProblems(t: Translate, values: { title: string; validFrom: string; validUntil: string }): FieldProblem[] {
  const problems: FieldProblem[] = []
  if (!values.title.trim())
    problems.push({ fieldId: TITLE_FIELD, message: t('club_documents.panel.copy.titleRequired') })
  if (values.validFrom && values.validUntil && values.validUntil < values.validFrom) {
    problems.push({ fieldId: UNTIL_FIELD, message: t('club_documents.panel.form.datesInverted') })
  }
  return problems
}

export function CopyDialog({
  document,
  open,
  onOpenChange,
  onCopied,
}: {
  document: Pick<DocumentDetail, 'id' | 'title' | 'validFrom' | 'validUntil'>
  open: boolean
  onOpenChange: (open: boolean) => void
  onCopied: (id: string | null) => Promise<void>
}) {
  const t = useT()
  const [title, setTitle] = React.useState(document.title)
  const [validFrom, setValidFrom] = React.useState(() => nextYear(document.validFrom))
  const [validUntil, setValidUntil] = React.useState(() => nextYear(document.validUntil))
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [problems, setProblems] = React.useState<FieldProblem[]>([])

  const values = { title, validFrom, validUntil }
  // A mark clears as soon as its field is right again.
  const recheck = (next: typeof values) => {
    if (problems.length === 0) return
    const own = ownProblems(t, next)
    setProblems(problems.filter((entry) => own.some((item) => item.fieldId === entry.fieldId)))
  }

  const submit = async () => {
    if (pending) return
    const own = ownProblems(t, values)
    setProblems(own)
    if (own.length > 0) {
      focusFirstProblem(own)
      return
    }
    setPending(true)
    setProblem(null)
    try {
      const result = await copyDocument(document.id, {
        title: title.trim(),
        validFrom: validFrom || null,
        validUntil: validUntil || null,
      })
      onOpenChange(false)
      await onCopied(result?.id ?? null)
    } catch (error: unknown) {
      const { field } = refusalOf(error)
      if (field === 'validUntil' || field === 'validFrom' || field === 'title') {
        const fieldId = field === 'title' ? TITLE_FIELD : field === 'validFrom' ? FROM_FIELD : UNTIL_FIELD
        const message =
          field === 'validUntil'
            ? t('club_documents.panel.form.datesInverted')
            : codedMessage(t, error, t('club_documents.panel.copy.failed'))
        const next = [{ fieldId, message }]
        setProblems(next)
        focusFirstProblem(next)
      } else {
        setProblem(codedMessage(t, error, t('club_documents.panel.copy.failed')))
      }
    } finally {
      setPending(false)
    }
  }

  const titleProblem = problemOf(problems, TITLE_FIELD)
  const fromProblem = problemOf(problems, FROM_FIELD)
  const untilProblem = problemOf(problems, UNTIL_FIELD)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="default"
        closeAriaLabel={t('club_documents.panel.actions.close')}
        data-testid="club-documents-copy-dialog"
        onKeyDown={(event: React.KeyboardEvent) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            void submit()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('club_documents.panel.copy.title')}</DialogTitle>
          <DialogDescription>{t('club_documents.panel.copy.description')}</DialogDescription>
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
            data-testid="club-documents-copy-problems"
          />
          <RequiredNote text={t('foundation.forms.requiredNote')} />
          <div className="flex flex-col gap-2">
            <Label htmlFor={TITLE_FIELD}>
              {t('club_documents.panel.form.title')}
              <RequiredMark />
            </Label>
            <Input
              id={TITLE_FIELD}
              value={title}
              maxLength={TITLE_MAX}
              disabled={pending}
              aria-required
              {...fieldProblemProps(problems, TITLE_FIELD, `${TITLE_FIELD}-help`)}
              data-testid="club-documents-copy-title"
              onChange={(event) => {
                setTitle(event.target.value)
                recheck({ ...values, title: event.target.value })
              }}
            />
            <p id={`${TITLE_FIELD}-help`} className="text-muted-foreground text-xs">
              {t('club_documents.panel.copy.titleHelp')}
            </p>
            <FieldErrorMessage fieldId={TITLE_FIELD} message={titleProblem} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor={FROM_FIELD}>{t('club_documents.panel.form.validFrom')}</Label>
              <Input
                id={FROM_FIELD}
                type="date"
                value={validFrom}
                disabled={pending}
                {...fieldProblemProps(problems, FROM_FIELD)}
                data-testid="club-documents-copy-valid-from"
                onChange={(event) => {
                  setValidFrom(event.target.value)
                  recheck({ ...values, validFrom: event.target.value })
                }}
              />
              <FieldErrorMessage fieldId={FROM_FIELD} message={fromProblem} />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={UNTIL_FIELD}>{t('club_documents.panel.form.validUntil')}</Label>
              <Input
                id={UNTIL_FIELD}
                type="date"
                value={validUntil}
                min={validFrom || undefined}
                disabled={pending}
                {...fieldProblemProps(problems, UNTIL_FIELD)}
                data-testid="club-documents-copy-valid-until"
                onChange={(event) => {
                  setValidUntil(event.target.value)
                  recheck({ ...values, validUntil: event.target.value })
                }}
              />
              <FieldErrorMessage fieldId={UNTIL_FIELD} message={untilProblem} />
            </div>
          </div>
          {problem ? (
            <p className="text-destructive text-sm" role="alert" data-testid="club-documents-copy-problem">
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
              data-testid="club-documents-copy-cancel"
            >
              {t('club_documents.panel.actions.cancel')}
            </Button>
            <Button type="submit" disabled={pending} data-testid="club-documents-copy-confirm">
              {pending ? t('club_documents.panel.copy.copying') : t('club_documents.panel.copy.confirm')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
