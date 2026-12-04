'use client'
// **From a template** in the staff "Duties" section (volunteer duty spec S-D1, J-VD02, REQ-VD09; phase 2, #1127): the
// templates of the session's section as a radio list, a preview of the chosen one on this session (each duty's window
// in the club zone, the number of people and the audience) and **Add**, which creates every duty as an independent
// slot in one step. A refusal names the item that does not fit the session. A coordinator without templates gets a link
// to the templates page.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@open-mercato/ui/primitives/sheet'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, formatTimeRange } from '@vereino/ui'
import { SheetContent } from '@/components/ui/dialog'
import { itemWindow } from '../lib/templates'
import {
  DUTIES_TEMPLATES_HREF,
  DUTIES_TEMPLATES_QUERY_KEY,
  applyTemplate,
  fetchTemplates,
  type TemplateView,
} from './duties-client'
import { SlotProblemText, type SlotProblem } from './slot-parts'

export function TemplateApplySheet({
  occurrenceId,
  sessionStart,
  timeZone,
  canCoordinate,
  onClose,
  onApplied,
}: {
  occurrenceId: string
  sessionStart: string
  timeZone: string
  canCoordinate: boolean
  onClose: () => void
  onApplied: (message: string) => Promise<void>
}) {
  const t = useT()
  const id = React.useId()
  const templates = useQuery({
    queryKey: [DUTIES_TEMPLATES_QUERY_KEY, 'occurrence', occurrenceId],
    queryFn: () => fetchTemplates({ occurrenceId }),
    retry: false,
  })
  const [chosen, setChosen] = React.useState<string | null>(null)
  const [problem, setProblem] = React.useState<SlotProblem | null>(null)
  const [busy, setBusy] = React.useState(false)
  const items = templates.data?.items ?? []
  const template = items.find((entry) => entry.id === chosen) ?? null

  const apply = async () => {
    if (!template) return
    setBusy(true)
    setProblem(null)
    try {
      const outcome = await applyTemplate(occurrenceId, template.id)
      if (outcome.ok) {
        await onApplied(t('duties.templates.apply.done', { name: template.name }))
        return
      }
      setProblem({ text: outcome.message ?? t('duties.club.writeError'), reload: false })
    } finally {
      setBusy(false)
    }
  }

  let body: React.ReactNode
  if (templates.isLoading) body = <MemberSkeleton shape="rows" label={t('duties.templates.loading')} />
  else if (templates.isError || !templates.data) {
    body = (
      <div className="flex flex-col gap-2" role="alert">
        <p className="text-sm">{t('duties.templates.error')}</p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 self-start"
          onClick={() => void templates.refetch()}
        >
          {t('duties.club.retry')}
        </Button>
      </div>
    )
  } else if (items.length === 0) {
    body = (
      <div className="flex flex-col gap-2" data-testid="duties-template-empty">
        <p className="text-muted-foreground text-sm">{t('duties.templates.apply.empty')}</p>
        {canCoordinate ? (
          <Link href={DUTIES_TEMPLATES_HREF} className="text-primary inline-flex min-h-11 items-center underline">
            {t('duties.templates.apply.manage')}
          </Link>
        ) : null}
      </div>
    )
  } else {
    body = (
      <>
        <fieldset className="flex flex-col gap-1">
          <legend className="mb-1 text-sm font-medium">{t('duties.templates.apply.choose')}</legend>
          {items.map((entry) => (
            <label key={entry.id} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="radio"
                name={`${id}-template`}
                className="size-5"
                value={entry.id}
                checked={chosen === entry.id}
                data-testid="duties-template-option"
                onChange={() => {
                  setChosen(entry.id)
                  setProblem(null)
                }}
              />
              <span>
                {entry.name}{' '}
                <span className="text-muted-foreground">
                  · {t('duties.templates.summary', { duties: entry.items.length, people: entry.people })}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
        {template ? <TemplatePreview template={template} sessionStart={sessionStart} timeZone={timeZone} /> : null}
        <SlotProblemText problem={problem} onReload={() => void templates.refetch()} />
      </>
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
        data-testid="duties-template-sheet"
      >
        <SheetHeader>
          <SheetTitle>{t('duties.templates.apply.title')}</SheetTitle>
          <SheetDescription>{t('duties.templates.apply.description')}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-2">{body}</div>
        <SheetFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={busy}
            onClick={onClose}
          >
            {t('duties.club.back')}
          </Button>
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            data-testid="duties-template-apply"
            disabled={busy || !template}
            onClick={() => void apply()}
          >
            {t('duties.templates.apply.add')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

/** The chosen template's duties on this session, in the club zone. */
function TemplatePreview({
  template,
  sessionStart,
  timeZone,
}: {
  template: TemplateView
  sessionStart: string
  timeZone: string
}) {
  const t = useT()
  const locale = useLocale()
  const start = new Date(sessionStart)
  return (
    <ul
      className="flex flex-col gap-1 rounded-md border p-2"
      aria-label={t('duties.templates.apply.preview', { name: template.name })}
      data-testid="duties-template-preview"
    >
      {template.items.map((item, index) => {
        const window = itemWindow(item, start)
        return (
          <li key={`${item.name}-${String(index)}`} className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <span className="font-medium">
              {t('duties.templates.apply.times', { count: item.capacity, name: item.name })}
            </span>
            <span className="text-muted-foreground tabular-nums">
              {formatTimeRange(window.startsAt, window.endsAt, locale, timeZone)}
            </span>
            <span className="text-muted-foreground">· {t(`duties.staff.audience.${item.audience}`)}</span>
          </li>
        )
      })}
    </ul>
  )
}
