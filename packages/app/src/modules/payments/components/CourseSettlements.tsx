'use client'
// The settlements of the course overview (course fees spec REQ-CF09, J-CF05, *UI and Interaction Contracts* → Course
// overview, phase 4; #1492): one panel per participant who left with a settlement — a region labelled by the
// participant's name with the sessions used, what is owed, paid and to refund, the charges the confirmation cancels
// and the settlement charge; while proposed, "Waive", "Edit amount" (refund and a required reason) and "Confirm". Each
// decision sends the proposal's `updatedAt`; a stale proposal (409 `course_leave_stale`) is reloaded with a notice.
// Confirmed: what remains to refund (paid out through the existing refund paths, never automatically).
import * as React from 'react'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCallOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  StatusTag,
  fieldProblemProps,
  focusFirstProblem,
  problemOf,
  type FieldProblem,
} from '@vereino/ui'
import { MAX_COURSE_LEAVE_REASON } from '../lib/course-leave'
import { errorCode, errorMessage, formatMoney, fromGrosz, pluralFormOf, toGrosz } from './client-helpers'
import { DialogContent } from '@/components/ui/dialog'

export type CourseSettlement = {
  id: string
  status: 'proposed' | 'confirmed' | 'waived'
  leftOn: string
  usedSessions: number
  basisSessions: number
  chargedAmount: number
  paidAmount: number
  owedAmount: number
  refundAmount: number
  settlementAmount: number
  cancelCount: number
  refundOutstanding: number
  decidedAt: string | null
  updatedAt: string
}

export type SettlementParticipant = { personId: string; name: string; leave: CourseSettlement }

type Mode = 'confirm' | 'edit' | 'waive'

const STATUS_TONE = { proposed: 'warning', confirmed: 'success', waived: 'closed' } as const

function SettlementDialog({
  participant,
  mode,
  onClose,
  onDone,
}: {
  participant: SettlementParticipant
  mode: Mode
  onClose: () => void
  onDone: () => Promise<void>
}) {
  const t = useT()
  const locale = useLocale()
  const ids = React.useId()
  const refundId = `${ids}-refund`
  const reasonId = `${ids}-reason`
  const { leave } = participant
  const [refund, setRefund] = React.useState(fromGrosz(leave.refundAmount))
  const [reason, setReason] = React.useState('')
  const [attempted, setAttempted] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)

  const ownProblems = (): FieldProblem[] => {
    if (mode !== 'edit') return []
    const list: FieldProblem[] = []
    const grosz = toGrosz(refund)
    if (grosz === null) list.push({ fieldId: refundId, message: t('payments.course.settlement.validation.refund') })
    if (!reason.trim()) list.push({ fieldId: reasonId, message: t('payments.course.settlement.validation.reason') })
    return list
  }
  const problems = attempted ? ownProblems() : []

  const submit = async () => {
    const missing = ownProblems()
    if (missing.length > 0) {
      setAttempted(true)
      focusFirstProblem(missing)
      return
    }
    setPending(true)
    setProblem(null)
    try {
      const body =
        mode === 'waive'
          ? { updatedAt: leave.updatedAt, ...(reason.trim() ? { reason: reason.trim() } : {}) }
          : mode === 'edit'
            ? { updatedAt: leave.updatedAt, refundAmount: toGrosz(refund), reason: reason.trim() }
            : { updatedAt: leave.updatedAt }
      await apiCallOrThrow(
        `/api/payments/course-leaves/${encodeURIComponent(leave.id)}/${mode === 'waive' ? 'waive' : 'confirm'}`,
        { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
        { errorMessage: t('payments.course.settlement.errors.save') },
      )
      flash(
        t(mode === 'waive' ? 'payments.course.settlement.flash.waived' : 'payments.course.settlement.flash.confirmed'),
        'success',
      )
      onClose()
      await onDone()
    } catch (error: unknown) {
      if (errorCode(error) === 'course_leave_stale') {
        flash(t('payments.course.settlement.stale'), 'warning')
        onClose()
        await onDone()
      } else {
        setProblem(errorMessage(error, t('payments.course.settlement.errors.save')))
      }
    } finally {
      setPending(false)
    }
  }

  const title = t(`payments.course.settlement.dialog.${mode}.title`, { name: participant.name })
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent closeAriaLabel={t('payments.common.close')} data-testid="course-settlement-dialog">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {mode === 'waive'
                ? t('payments.course.settlement.dialog.waive.help')
                : t(`payments.course.settlement.dialog.confirm.help.${pluralFormOf(leave.cancelCount, locale)}`, {
                    cancel: leave.cancelCount,
                    refund: formatMoney(mode === 'edit' ? (toGrosz(refund) ?? 0) : leave.refundAmount, locale),
                    settlement: formatMoney(leave.settlementAmount, locale),
                  })}
            </DialogDescription>
          </DialogHeader>
          {mode === 'edit' ? (
            <>
              <ErrorSummary
                title={t('foundation.forms.problemsTitle')}
                problems={problems}
                data-testid="course-settlement-problems"
              />
              <RequiredNote text={t('foundation.forms.requiredNote')} />
              <div className="flex flex-col gap-1">
                <Label htmlFor={refundId}>
                  {t('payments.course.settlement.fields.refund')}
                  <RequiredMark />
                </Label>
                <Input
                  id={refundId}
                  inputMode="decimal"
                  data-testid="course-settlement-refund"
                  aria-required
                  {...fieldProblemProps(problems, refundId, `${refundId}-hint`)}
                  value={refund}
                  disabled={pending}
                  onChange={(event) => {
                    setRefund(event.target.value)
                  }}
                />
                <p id={`${refundId}-hint`} className="text-muted-foreground text-xs">
                  {t('payments.course.settlement.fields.refundHint', {
                    paid: formatMoney(leave.settlementAmount > 0 ? 0 : leave.paidAmount, locale),
                  })}
                </p>
                <FieldErrorMessage fieldId={refundId} message={problemOf(problems, refundId)} />
              </div>
            </>
          ) : null}
          {mode !== 'confirm' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={reasonId}>
                {t('payments.course.settlement.fields.reason')}
                {mode === 'edit' ? <RequiredMark /> : null}
              </Label>
              <Textarea
                id={reasonId}
                data-testid="course-settlement-reason"
                rows={3}
                maxLength={MAX_COURSE_LEAVE_REASON}
                aria-required={mode === 'edit' ? true : undefined}
                {...fieldProblemProps(problems, reasonId)}
                value={reason}
                disabled={pending}
                onChange={(event) => {
                  setReason(event.target.value)
                }}
              />
              <FieldErrorMessage fieldId={reasonId} message={problemOf(problems, reasonId)} />
            </div>
          ) : null}
          {problem ? (
            <p className="text-destructive text-sm" role="alert" data-testid="course-settlement-problem">
              {problem}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              {t('payments.common.back')}
            </Button>
            <Button type="submit" data-testid="course-settlement-submit" disabled={pending}>
              {t(`payments.course.settlement.dialog.${mode}.submit`)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function SettlementPanel({
  participant,
  onDecide,
}: {
  participant: SettlementParticipant
  onDecide: (participant: SettlementParticipant, mode: Mode) => void
}) {
  const t = useT()
  const locale = useLocale()
  const headingId = React.useId()
  const { leave } = participant
  const facts = [
    t('payments.course.settlement.used', { used: leave.usedSessions, basis: leave.basisSessions }),
    t('payments.course.settlement.owed', { amount: formatMoney(leave.owedAmount, locale) }),
    t('payments.course.settlement.paid', { amount: formatMoney(leave.paidAmount, locale) }),
    t('payments.course.settlement.refund', { amount: formatMoney(leave.refundAmount, locale) }),
  ]
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-2 rounded-lg border p-4"
      data-testid="course-settlement"
      data-person-id={participant.personId}
      data-status={leave.status}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={headingId} className="text-base font-semibold">
          {t('payments.course.settlement.title', { name: participant.name })}
        </h3>
        <StatusTag status={STATUS_TONE[leave.status]} data-testid="course-settlement-status">
          {t(`payments.course.settlement.status.${leave.status}`)}
        </StatusTag>
      </div>
      <p className="text-sm tabular-nums" data-testid="course-settlement-facts">
        {facts.join(' · ')}
      </p>
      <ul className="text-muted-foreground list-disc pl-5 text-sm">
        {/* A waived settlement cancelled and issued nothing: every charge stays as issued (#1492). */}
        {leave.status === 'waived' ? (
          <li data-testid="course-settlement-waived">{t('payments.course.settlement.waivedNote')}</li>
        ) : null}
        {leave.status !== 'waived' && leave.cancelCount > 0 ? (
          <li>
            {t(`payments.course.settlement.cancels.${pluralFormOf(leave.cancelCount, locale)}`, {
              count: leave.cancelCount,
            })}
          </li>
        ) : null}
        {leave.status !== 'waived' && leave.settlementAmount > 0 ? (
          <li>
            {t('payments.course.settlement.settlementCharge', {
              amount: formatMoney(leave.settlementAmount, locale),
            })}
          </li>
        ) : null}
        {leave.status === 'confirmed' && leave.refundOutstanding > 0 ? (
          <li data-testid="course-settlement-to-refund">
            {t('payments.course.settlement.toRefund', { amount: formatMoney(leave.refundOutstanding, locale) })}
          </li>
        ) : null}
      </ul>
      {leave.status === 'proposed' ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            data-testid="course-settlement-waive"
            onClick={() => {
              onDecide(participant, 'waive')
            }}
          >
            {t('payments.course.settlement.actions.waive')}
          </Button>
          <Button
            type="button"
            variant="outline"
            data-testid="course-settlement-edit"
            onClick={() => {
              onDecide(participant, 'edit')
            }}
          >
            {t('payments.course.settlement.actions.edit')}
          </Button>
          <Button
            type="button"
            data-testid="course-settlement-confirm"
            onClick={() => {
              onDecide(participant, 'confirm')
            }}
          >
            {t('payments.course.settlement.actions.confirm')}
          </Button>
        </div>
      ) : null}
    </section>
  )
}

/** The settlements of the overview's participants; nothing without one. */
export function CourseSettlements({
  participants,
  leaveRule,
  onChanged,
}: {
  participants: readonly SettlementParticipant[]
  leaveRule: 'none' | 'unused_sessions'
  onChanged: () => Promise<void>
}) {
  const t = useT()
  const [open, setOpen] = React.useState<{ participant: SettlementParticipant; mode: Mode } | null>(null)
  const returnFocus = React.useRef<HTMLElement | null>(null)
  if (participants.length === 0) return null
  return (
    <div className="flex flex-col gap-3" data-testid="course-settlements">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold">{t('payments.course.settlement.heading')}</h2>
        <p className="text-muted-foreground text-sm">{t(`payments.course.settlement.rule.${leaveRule}`)}</p>
      </div>
      {participants.map((participant) => (
        <SettlementPanel
          key={participant.leave.id}
          participant={participant}
          onDecide={(next, mode) => {
            returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
            setOpen({ participant: next, mode })
          }}
        />
      ))}
      {open ? (
        <SettlementDialog
          participant={open.participant}
          mode={open.mode}
          onClose={() => {
            setOpen(null)
            returnFocus.current?.focus()
          }}
          onDone={onChanged}
        />
      ) : null}
    </div>
  )
}
