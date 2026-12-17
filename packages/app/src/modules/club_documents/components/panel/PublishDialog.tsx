'use client'
// "Publish" of the panel editor (participation declarations spec J-PD01 step 3, J-PD05; REQ-PD02; #1697): the dialog
// reads `GET …/publish-preview` and says how many people the publish asks ("Publishing asks 34 people to confirm (52
// guardians and 3 adults)"). From version 2 on it offers "Ask everyone to confirm again" (on by default); off, the
// version is a correction that keeps the earlier confirmations and needs a reason of 1–200 characters. A refusal is shown
// in the dialog, a reason refusal (422 `club_documents_reason_required`) at its field; a stale document (409) closes the
// dialog and offers the reload.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Label } from '@open-mercato/ui/primitives/label'
import { SwitchField } from '@open-mercato/ui/primitives/switch-field'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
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
import { REASON_MAX } from '../../lib/documents'
import { codedMessage, documentAction, pluralKey, readPublishPreview, refusalOf } from './panel-client'

const REASON_FIELD = 'club-documents-publish-reason'

export function PublishDialog({
  documentId,
  updatedAt,
  open,
  onOpenChange,
  onPublished,
  onConflict,
}: {
  documentId: string
  updatedAt: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onPublished: (result: { number: number | null; askedCount: number }) => Promise<void>
  onConflict: () => Promise<void>
}) {
  const t = useT()
  const locale = useLocale()
  const [asksAgain, setAsksAgain] = React.useState(true)
  const [reason, setReason] = React.useState('')
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [problems, setProblems] = React.useState<FieldProblem[]>([])

  const preview = useQuery({
    queryKey: ['club_documents-panel-publish-preview', documentId],
    queryFn: () => readPublishPreview(documentId),
    enabled: open,
    staleTime: 0,
  })
  const firstVersion = (preview.data?.nextNumber ?? 1) === 1
  const needsReason = !firstVersion && !asksAgain

  const reasonProblems = (text: string): FieldProblem[] =>
    needsReason && text.trim().length === 0
      ? [{ fieldId: REASON_FIELD, message: t('club_documents.panel.publish.reasonRequired') }]
      : []

  const submit = async () => {
    if (pending || !preview.data) return
    const own = reasonProblems(reason)
    setProblems(own)
    if (own.length > 0) {
      focusFirstProblem(own)
      return
    }
    setPending(true)
    setProblem(null)
    try {
      const result = await documentAction(documentId, 'publish', {
        updatedAt,
        asksAgain: firstVersion ? true : asksAgain,
        changeReason: needsReason ? reason.trim() : null,
      })
      onOpenChange(false)
      await onPublished({ number: result?.number ?? null, askedCount: result?.askedCount ?? 0 })
    } catch (error: unknown) {
      const { code } = refusalOf(error)
      if (code === 'club_documents_reason_required') {
        const next = [{ fieldId: REASON_FIELD, message: t('club_documents.errors.club_documents_reason_required') }]
        setProblems(next)
        focusFirstProblem(next)
      } else if (surfaceRecordConflict(error, t, { onRefresh: () => void onConflict() })) {
        onOpenChange(false)
        await onConflict()
      } else {
        setProblem(codedMessage(t, error, t('club_documents.panel.publish.failed')))
      }
    } finally {
      setPending(false)
    }
  }

  const reasonProblem = problemOf(problems, REASON_FIELD)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="default"
        closeAriaLabel={t('club_documents.panel.actions.close')}
        data-testid="club-documents-publish-dialog"
        onKeyDown={(event: React.KeyboardEvent) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            void submit()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>
            {preview.data
              ? t('club_documents.panel.publish.titleNumbered', { number: preview.data.nextNumber })
              : t('club_documents.panel.publish.title')}
          </DialogTitle>
          <DialogDescription data-testid="club-documents-publish-preview">
            {preview.isLoading
              ? t('club_documents.panel.publish.loading')
              : preview.error
                ? t('club_documents.panel.publish.previewFailed')
                : preview.data
                  ? `${t(pluralKey('club_documents.panel.publish.preview', preview.data.confirmers, locale), {
                      count: preview.data.confirmers,
                    })} ${t('club_documents.panel.publish.previewSplit', {
                      guardians: preview.data.guardians,
                      adults: preview.data.adults,
                    })}`
                  : null}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          {preview.error ? (
            <Button
              type="button"
              variant="outline"
              className="self-start"
              onClick={() => void preview.refetch()}
              data-testid="club-documents-publish-retry"
            >
              {t('club_documents.panel.actions.retry')}
            </Button>
          ) : null}
          {preview.data && preview.data.noConfirmer > 0 ? (
            <p className="text-muted-foreground text-sm" data-testid="club-documents-publish-no-confirmer">
              {t(pluralKey('club_documents.panel.publish.noConfirmer', preview.data.noConfirmer, locale), {
                count: preview.data.noConfirmer,
              })}
            </p>
          ) : null}
          {preview.data && !firstVersion ? (
            <SwitchField
              label={t('club_documents.panel.publish.asksAgain')}
              description={
                asksAgain
                  ? t('club_documents.panel.publish.asksAgainOn')
                  : t('club_documents.panel.publish.asksAgainOff')
              }
              checked={asksAgain}
              disabled={pending}
              onCheckedChange={(checked) => {
                setAsksAgain(checked)
                if (checked) setProblems([])
              }}
              data-testid="club-documents-publish-asks-again"
            />
          ) : null}
          {needsReason ? (
            <div className="flex flex-col gap-2">
              <ErrorSummary
                title={t('foundation.forms.problemsTitle')}
                problems={problems}
                data-testid="club-documents-publish-problems"
              />
              <RequiredNote text={t('foundation.forms.requiredNote')} />
              <Label htmlFor={REASON_FIELD}>
                {t('club_documents.panel.publish.reason')}
                <RequiredMark />
              </Label>
              <Textarea
                id={REASON_FIELD}
                value={reason}
                maxLength={REASON_MAX}
                rows={2}
                disabled={pending}
                aria-required
                {...fieldProblemProps(problems, REASON_FIELD, `${REASON_FIELD}-help`)}
                data-testid="club-documents-publish-reason"
                onChange={(event) => {
                  setReason(event.target.value)
                  if (reasonProblem && event.target.value.trim()) setProblems([])
                }}
              />
              <p id={`${REASON_FIELD}-help`} className="text-muted-foreground text-xs">
                {t('club_documents.panel.publish.reasonHelp', { count: reason.length, max: REASON_MAX })}
              </p>
              <FieldErrorMessage fieldId={REASON_FIELD} message={reasonProblem} />
            </div>
          ) : null}
          {problem ? (
            <p className="text-destructive text-sm" role="alert" data-testid="club-documents-publish-problem">
              {problem}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => {
              onOpenChange(false)
            }}
            data-testid="club-documents-publish-cancel"
          >
            {t('club_documents.panel.actions.cancel')}
          </Button>
          <Button
            type="button"
            disabled={pending || !preview.data}
            onClick={() => void submit()}
            data-testid="club-documents-publish-confirm"
          >
            {pending ? t('club_documents.panel.publish.publishing') : t('club_documents.panel.publish.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
