'use client'
// The staging pilot action on a club's register row (operator usage statistics spec *UI* → Register detail, J-US06;
// DD-US11, REQ-US06; #1400): "Mark as staging pilot" on a not counted row of a non-production instance, "Remove staging
// pilot mark" on a marked one, each with a required reason for the history. The reason field takes the focus, Esc
// closes, Enter confirms; an empty reason shows the form's problem summary and the message under the field. A 409
// `staging_pilot_not_allowed` is shown at the dialog; a stale version (409 `version_conflict`) closes it and reloads.
import * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  fieldProblemProps,
  focusFirstProblem,
  type FieldProblem,
} from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { errorCode, type PilotDetail } from './pilot-client'
import { sendStagingPilot } from './usage-client'

const REASON_ID = 'staging-pilot-reason'

type Props = {
  open: boolean
  pilot: PilotDetail
  onClose: () => void
  /** After a write or a version conflict: the page reloads the row and its history. */
  onChanged: () => Promise<void> | void
}

export function StagingPilotDialog({ open, pilot, onClose, onChanged }: Props) {
  const t = useT()
  const [reason, setReason] = React.useState('')
  const [problems, setProblems] = React.useState<FieldProblem[]>([])
  const [failure, setFailure] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const [openedFor, setOpenedFor] = React.useState(false)
  const reasonRef = React.useRef<HTMLInputElement>(null)
  if (openedFor !== open) {
    setOpenedFor(open)
    setReason('')
    setProblems([])
    setFailure(null)
  }
  if (!open) return null
  const mark = !pilot.stagingPilot
  const prefix = mark ? 'pilot_register.stagingPilot.mark' : 'pilot_register.stagingPilot.unmark'

  const submit = async () => {
    if (reason.trim() === '') {
      const found = [{ fieldId: REASON_ID, message: t('pilot_register.dialog.reasonRequired') }]
      setProblems(found)
      focusFirstProblem(found)
      return
    }
    setPending(true)
    setFailure(null)
    try {
      await sendStagingPilot(pilot.id, { stagingPilot: mark, reason: reason.trim(), updatedAt: pilot.updatedAt })
      flash(t(`${prefix}.done`), 'success')
      onClose()
      await onChanged()
    } catch (error: unknown) {
      const code = errorCode(error)
      if (code === 'version_conflict') {
        flash(t('pilot_register.errors.version_conflict'), 'error')
        onClose()
        await onChanged()
      } else {
        setFailure(code ? t(`pilot_register.errors.${code}`, code) : t('pilot_register.errors.save'))
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent
        closeAriaLabel={t('pilot_register.dialog.close')}
        data-testid="staging-pilot-dialog"
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void submit()
          }
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          reasonRef.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{t(`${prefix}.title`)}</DialogTitle>
          <DialogDescription>{t(`${prefix}.description`, { club: pilot.clubName })}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <ErrorSummary
            title={t('foundation.forms.problemsTitle')}
            problems={problems}
            data-testid="staging-pilot-problems"
          />
          <RequiredNote text={t('foundation.forms.requiredNote')} />
          <div className="grid gap-1.5">
            <Label htmlFor={REASON_ID}>
              {t('pilot_register.fields.reason')}
              <RequiredMark />
            </Label>
            <Input
              id={REASON_ID}
              ref={reasonRef}
              maxLength={500}
              aria-required
              value={reason}
              onChange={(event) => {
                setReason(event.target.value)
                if (event.target.value.trim() !== '') setProblems([])
              }}
              {...fieldProblemProps(problems, REASON_ID)}
            />
            <FieldErrorMessage
              fieldId={REASON_ID}
              message={problems[0]?.message ?? null}
              data-testid="staging-pilot-reason-error"
            />
          </div>
          {failure ? (
            <p role="alert" className="text-status-error-text text-sm" data-testid="staging-pilot-error">
              {failure}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            {t('pilot_register.dialog.cancel')}
          </Button>
          <Button type="button" disabled={pending} data-testid="staging-pilot-submit" onClick={() => void submit()}>
            {t(pending ? 'pilot_register.dialog.saving' : `${prefix}.submit`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
