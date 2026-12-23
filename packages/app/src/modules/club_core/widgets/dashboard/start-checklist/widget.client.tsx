'use client'
// The view of "Start of the club" (club start checklist spec *UI*, J-CS01, J-CS02; #1843): one link per step in the
// catalogue's order (the order is the advice, so open lines stay where they are), its state as a badge whose text is
// part of the link's name, the hint on open and unknown lines, and the step's further pages. When every required step
// is done the list folds to one line naming the club, with "Show steps" (local state only, nothing stored: Q-CS05).
// A 403 (a caller without `club_core.manage`) resolves to `null` and renders nothing. Texts use the club vocabulary.
// Below the steps, one link opens the how-to guides of `docs/help/` in the user's language (#1877).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import type { DashboardWidgetComponentProps } from '@open-mercato/shared/modules/dashboard/widgets'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { apiCall, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Progress } from '@open-mercato/ui/primitives/progress'
import { Tag } from '@open-mercato/ui/primitives/tag'
import { OWN_FORBIDDEN_HEADERS, StatusTag, nullWhenForbidden, useClubVocabularyT } from '@vereino/ui'
import {
  START_STATE_BADGE,
  clubHelpHref,
  setUpClubName,
  startExtraLinkKey,
  type ClubStartChecklistResponse,
} from '../../../lib/start-checklist'

const OWN_FORBIDDEN: RequestInit = { headers: { ...OWN_FORBIDDEN_HEADERS } }

type ChecklistLine = ClubStartChecklistResponse['items'][number]

function loadChecklist(): Promise<ClubStartChecklistResponse | null> {
  return nullWhenForbidden(() =>
    readApiResultOrThrow<ClubStartChecklistResponse>('/api/club_core/start-checklist', OWN_FORBIDDEN),
  )
}

async function loadShortName(): Promise<string | null> {
  const settings = await nullWhenForbidden(() =>
    readApiResultOrThrow<{ shortName?: unknown }>('/api/club_core/settings', OWN_FORBIDDEN),
  )
  return setUpClubName(settings?.shortName)
}

const StartChecklistWidget: React.FC<DashboardWidgetComponentProps<Record<string, never>>> = ({
  mode,
  refreshToken,
  onRefreshStateChange,
}) => {
  // The club's words for coaches (D-065): the `people` lines name them (#1844).
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const [expanded, setExpanded] = React.useState(false)
  const query = useQuery({
    queryKey: ['club_core', 'dashboard', 'startChecklist', refreshToken],
    queryFn: loadChecklist,
    enabled: mode === 'view',
    // The widget shows its own error with "Try again" at once instead of retrying in the background.
    retry: false,
  })
  const complete = query.data?.complete === true
  const clubName = useQuery({
    queryKey: ['club_core', 'dashboard', 'startChecklist', 'clubName', refreshToken],
    queryFn: loadShortName,
    enabled: mode === 'view' && complete,
    retry: false,
  })
  const fetching = query.isFetching

  React.useEffect(() => {
    onRefreshStateChange?.(fetching)
  }, [fetching, onRefreshStateChange])

  if (mode === 'settings') {
    return <p className="text-muted-foreground text-sm">{t('club_core.startChecklist.noSettings')}</p>
  }

  if (query.isError && !query.isFetching) {
    return (
      <ErrorMessage
        label={t('club_core.startChecklist.error')}
        action={
          <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
            {t('club_core.startChecklist.retry')}
          </Button>
        }
      />
    )
  }

  if (query.isFetching || query.data === undefined) {
    return <LoadingMessage label={t('club_core.startChecklist.loading')} />
  }

  const checklist = query.data
  if (checklist === null) return null

  const folded = checklist.complete && !expanded
  const name = clubName.data ?? null
  return (
    <div className="space-y-3" data-testid="club-start-checklist">
      <div aria-live="polite" className="space-y-3">
        {folded ? (
          <div
            className="flex flex-wrap items-center justify-between gap-3"
            data-testid="club-start-checklist-complete"
          >
            <p className="text-sm font-medium">
              {name
                ? t('club_core.startChecklist.complete', { club: name })
                : t('club_core.startChecklist.completeGeneric')}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setExpanded(true)
              }}
              data-testid="club-start-checklist-show"
            >
              {t('club_core.startChecklist.showSteps')}
            </Button>
          </div>
        ) : (
          <div data-testid="club-start-checklist-progress">
            <Progress
              value={checklist.requiredDone}
              max={Math.max(checklist.requiredTotal, 1)}
              tone={checklist.complete ? 'success' : 'accent'}
              label={t('club_core.startChecklist.progress', {
                done: checklist.requiredDone,
                total: checklist.requiredTotal,
              })}
              aria-label={t('club_core.startChecklist.progress', {
                done: checklist.requiredDone,
                total: checklist.requiredTotal,
              })}
            />
          </div>
        )}
      </div>
      {folded ? null : (
        <ul className="divide-y rounded-md border" data-testid="club-start-checklist-steps">
          {checklist.items.map((line) => (
            <StartLine key={line.key} line={line} t={t} />
          ))}
        </ul>
      )}
      <a
        href={clubHelpHref(locale)}
        target="_blank"
        rel="noopener noreferrer"
        className="text-primary inline-flex min-h-11 items-center text-sm underline-offset-4 hover:underline"
        data-testid="club-start-checklist-help"
      >
        {t('club_core.startChecklist.help')}
        <span className="sr-only"> {t('club_core.startChecklist.helpNewTab')}</span>
      </a>
    </div>
  )
}

function StartLine({ line, t }: { line: ChecklistLine; t: ReturnType<typeof useT> }) {
  const stateText = t(`club_core.startChecklist.state.${line.state}`)
  const hint =
    line.state === 'unknown'
      ? t('club_core.startChecklist.unknownHint')
      : line.state === 'open'
        ? t(line.hintKey)
        : null
  return (
    <li data-testid={`club-start-step-${line.key}`} data-state={line.state}>
      <Link
        href={line.href}
        className="hover:bg-muted focus-visible:ring-ring flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 focus-visible:ring-2 focus-visible:outline-none"
      >
        {/* The minimum width sends the tags below the text when both do not fit (two tags on a phone). */}
        <span className="min-w-28 flex-1" data-testid="club-start-step-text">
          <span className="text-sm font-medium">{t(line.labelKey)}</span>
          {hint ? <span className="text-muted-foreground block text-xs">{hint}</span> : null}
        </span>
        <span className="flex shrink-0 items-center gap-2" data-testid="club-start-step-tags">
          {line.required ? null : <Tag>{t('club_core.startChecklist.optional')}</Tag>}
          <StatusTag status={START_STATE_BADGE[line.state]}>{stateText}</StatusTag>
        </span>
      </Link>
      {line.extraHrefs.length > 0 ? (
        <span className="flex flex-wrap gap-3 px-3 pb-2">
          {line.extraHrefs.map((href, index) => (
            <Link
              key={href}
              href={href}
              className="text-primary inline-flex min-h-11 items-center text-xs underline-offset-4 hover:underline"
            >
              {t(startExtraLinkKey(line.labelKey, index))}
            </Link>
          ))}
        </span>
      ) : null}
    </li>
  )
}

export default StartChecklistWidget
