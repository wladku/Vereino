'use client'
// "Ask for cover" for the session's coach (coach substitutions spec J-CS01 steps 1–2, UI row `/club/occurrences/[id]`
// (coach), DD-CS01, DD-CS02; #1581): next to "Report absence", a button that opens a dialog with an optional note for the
// colleagues (L-CS01: "not a reason, just a note"); while a request holds the session the block shows its state —
// "Cover requested · waiting for a colleague", or "{name} will cover · waiting for the coordinator" — with "Withdraw
// request". The session keeps its coach until the substitution is confirmed. Authorization stays on the routes.
import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { Notice, useVocabularyT } from '@vereino/ui'
import { canAskForCover } from '../../lib/cover-requests'
import { SUBSTITUTION_REASON_MAX } from '../../lib/substitutions'
import { errorText, type CalendarOccurrence } from './club-client'
import { COVER_REQUESTS_QUERY_KEY, askForCover, decideCover, useCoverRequests } from './cover-client'
import { DialogContent } from '@/components/ui/dialog'

export function CoverRequestBlock({
  occurrence,
  selfPersonId,
  label,
  onDone,
}: {
  occurrence: CalendarOccurrence
  selfPersonId: string | null
  /** "{activity}, {date} {time}" for the dialog's text. */
  label: string
  /** Called with the success message (empty after a refusal that only needs a refresh). */
  onDone: (message: string) => Promise<void>
}) {
  const t = useVocabularyT(useT())
  const queryClient = useQueryClient()
  const noteId = React.useId()
  const hintId = React.useId()
  const problemId = React.useId()
  const ownSession =
    selfPersonId !== null && occurrence.coachPersonId === selfPersonId && occurrence.status === 'planned'
  const query = useCoverRequests('me', occurrence.id, ownSession)
  const [open, setOpen] = React.useState(false)
  const [note, setNote] = React.useState('')
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)

  if (!ownSession || !query.data || query.data.status !== 'ok') return null
  const own = query.data.items.find((item) => item.role === 'requester') ?? null

  const finish = async (message: string) => {
    await queryClient.invalidateQueries({ queryKey: [COVER_REQUESTS_QUERY_KEY] })
    await onDone(message)
  }

  const close = (next: boolean) => {
    if (!next) {
      setNote('')
      setProblem(null)
    }
    setOpen(next)
  }

  const submit = async () => {
    setPending(true)
    setProblem(null)
    try {
      await askForCover(occurrence.id, note, t('activities.cover.errors.ask'))
      close(false)
      await finish(t('activities.cover.ask.done'))
    } catch (error: unknown) {
      setProblem(errorText(error, t('activities.cover.errors.ask')))
    } finally {
      setPending(false)
    }
  }

  const withdraw = async () => {
    if (!own) return
    setPending(true)
    try {
      await decideCover(own.id, 'withdraw', own.updatedAt, t('activities.cover.errors.decide'))
      await finish(t('activities.cover.withdraw.done'))
    } catch (error: unknown) {
      flash(errorText(error, t('activities.cover.errors.decide')), 'error')
      await finish('')
    } finally {
      setPending(false)
    }
  }

  if (own) {
    const waitingForCoordinator = own.status === 'accepted'
    return (
      <Notice data-testid="club-cover-state" data-status={own.status}>
        <div className="flex flex-col gap-2">
          <p className="font-semibold">
            {waitingForCoordinator
              ? t('activities.cover.state.accepted', { name: own.acceptedByName ?? '' })
              : t('activities.cover.state.open')}
          </p>
          <p className="text-sm">
            {waitingForCoordinator ? t('activities.cover.state.acceptedHint') : t('activities.cover.state.openHint')}
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={pending}
            data-testid="club-cover-withdraw"
            onClick={() => {
              void withdraw()
            }}
          >
            {t('activities.cover.withdraw.action')}
          </Button>
        </div>
      </Notice>
    )
  }

  if (!canAskForCover(occurrence, selfPersonId, false, new Date())) return null

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        data-testid="club-cover-ask"
        onClick={() => {
          setOpen(true)
        }}
      >
        {t('activities.cover.ask.action')}
      </Button>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent closeAriaLabel={t('activities.common.close')} data-testid="club-cover-dialog">
          <DialogHeader>
            <DialogTitle>{t('activities.cover.ask.title')}</DialogTitle>
            <DialogDescription>{t('activities.cover.ask.intro', { session: label })}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={noteId}>{t('activities.cover.ask.note')}</Label>
            <Textarea
              id={noteId}
              data-testid="club-cover-note"
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? `${hintId} ${problemId}` : hintId}
              maxLength={SUBSTITUTION_REASON_MAX}
              rows={3}
              value={note}
              disabled={pending}
              onChange={(event) => {
                setNote(event.target.value)
              }}
            />
            <p id={hintId} className="text-muted-foreground text-xs">
              {t('activities.cover.ask.noteHint', { max: SUBSTITUTION_REASON_MAX })}
            </p>
            {problem ? (
              <p id={problemId} className="text-destructive text-sm" role="alert" data-testid="club-cover-problem">
                {problem}
              </p>
            ) : null}
          </div>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending}
              onClick={() => {
                close(false)
              }}
            >
              {t('activities.common.back')}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              data-testid="club-cover-submit"
              disabled={pending}
              onClick={() => {
                void submit()
              }}
            >
              {t('activities.cover.ask.submit')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
