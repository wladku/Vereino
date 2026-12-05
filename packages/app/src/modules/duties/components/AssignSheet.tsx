'use client'
// **Assign** (volunteer duty spec REQ-VD14, J-VD04, S-D1, S-D2; phase 4, #1129): a bottom sheet with the eligible people
// of the slot who are not on it (full names, by last name), a name filter, and per person **Assign**. The assignment
// holds a place until the person accepts or declines in the app, or it expires; the sheet says so before the click. A
// person who already holds a duty at an overlapping time is listed as such and cannot be picked. Refusals (the place went
// meanwhile, the slot closed) show in the sheet. Phone first.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@open-mercato/ui/primitives/sheet'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton } from '@vereino/ui'
import { SheetContent } from '@/components/ui/dialog'
import { DUTIES_CANDIDATES_QUERY_KEY, assign, fetchCandidates } from './duties-client'
import { SlotProblemText, problemOf, type SlotProblem } from './slot-parts'

const FIELD_CLASS =
  'border-input bg-background focus-visible:ring-ring min-h-11 w-full rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none'

/** The filter text after the person stopped typing for a moment. */
function useSettled(value: string, delayMs = 250): string {
  const [settled, setSettled] = React.useState(value)
  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setSettled(value)
    }, delayMs)
    return () => {
      window.clearTimeout(timer)
    }
  }, [value, delayMs])
  return settled
}

export function AssignSheet({
  slotId,
  slotName,
  onClose,
  onAssigned,
}: {
  slotId: string
  slotName: string
  onClose: () => void
  onAssigned: (message: string) => Promise<void>
}) {
  const t = useT()
  const id = React.useId()
  const [filter, setFilter] = React.useState('')
  const q = useSettled(filter)
  const candidates = useQuery({
    queryKey: [DUTIES_CANDIDATES_QUERY_KEY, slotId, q],
    queryFn: () => fetchCandidates(slotId, q),
    retry: false,
    placeholderData: (previous) => previous,
  })
  const [busy, setBusy] = React.useState<string | null>(null)
  const [problem, setProblem] = React.useState<SlotProblem | null>(null)

  const pick = async (personId: string, name: string) => {
    setBusy(personId)
    setProblem(null)
    try {
      const outcome = await assign(slotId, personId)
      if (outcome.ok) {
        await onAssigned(t('duties.assign.done', { name, duty: slotName }))
        return
      }
      setProblem(problemOf(outcome, t))
      await candidates.refetch()
    } finally {
      setBusy(null)
    }
  }

  let body: React.ReactNode
  if (candidates.isLoading) body = <MemberSkeleton shape="rows" label={t('duties.assign.loading')} />
  else if (candidates.isError) {
    body = (
      <div className="flex flex-col gap-2" role="alert">
        <p className="text-sm">{t('duties.assign.error')}</p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 self-start"
          onClick={() => void candidates.refetch()}
        >
          {t('duties.club.retry')}
        </Button>
      </div>
    )
  } else if (!candidates.data) {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="duties-assign-closed">
        {t('duties.assign.closed')}
      </p>
    )
  } else if (candidates.data.items.length === 0) {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="duties-assign-empty">
        {q ? t('duties.assign.noMatch') : t('duties.assign.empty')}
      </p>
    )
  } else {
    body = (
      <ul className="flex flex-col gap-1" aria-label={t('duties.assign.people')} data-testid="duties-candidates">
        {candidates.data.items.map((candidate) => {
          const nameId = `${id}-${candidate.personId}`
          return (
            <li
              key={candidate.personId}
              className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b py-1 text-sm last:border-b-0"
              data-testid="duties-candidate"
              data-person-id={candidate.personId}
            >
              <span className="flex flex-col">
                <span id={nameId}>{candidate.fullName}</span>
                {candidate.overlap ? (
                  <span className="text-muted-foreground text-xs">{t('duties.assign.overlap')}</span>
                ) : null}
              </span>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                data-testid="duties-candidate-assign"
                aria-label={t('duties.assign.pickNamed', { name: candidate.fullName })}
                disabled={busy !== null || candidate.overlap}
                onClick={() => void pick(candidate.personId, candidate.fullName)}
              >
                {t('duties.assign.pick')}
              </Button>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <SheetContent
        side="bottom"
        className="max-h-dvh rounded-t-xl"
        closeLabel={t('duties.club.close')}
        data-testid="duties-assign-sheet"
      >
        <SheetHeader>
          <SheetTitle>{t('duties.assign.title', { duty: slotName })}</SheetTitle>
          <SheetDescription>{t('duties.assign.description')}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-filter`}>{t('duties.assign.filter')}</Label>
            <input
              id={`${id}-filter`}
              type="search"
              className={FIELD_CLASS}
              value={filter}
              maxLength={100}
              autoComplete="off"
              data-testid="duties-assign-filter"
              onChange={(event) => {
                setFilter(event.target.value)
              }}
            />
          </div>
          {body}
          <SlotProblemText problem={problem} onReload={() => void candidates.refetch()} />
        </div>
        <SheetFooter>
          <Button type="button" variant="outline" className="min-h-11 w-full sm:w-auto" onClick={onClose}>
            {t('duties.club.back')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
