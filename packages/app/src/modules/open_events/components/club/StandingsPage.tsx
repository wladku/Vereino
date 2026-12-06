'use client'
// `/club/open-events/[clubEventId]/standings` — the final standings, on the phone (open tournaments spec M-OE6,
// REQ-OE15, BR-OE10, Q-OE09; #1114): per team category its accepted teams with a place field each (ties allowed, an
// empty field leaves a team unplaced), "Published on the event page" and Save; individual categories have no
// standings. Saving sends the version it read: a 409 shows "changed by someone else" with a reload; a 422 names the
// rule. Changes are audited and undoable. States: loading skeleton, error with retry, not found, no access, a category
// without accepted teams.
import * as React from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert, AlertDescription } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import { clubEntriesHref } from '../../lib/paths'
import { FIELD_CLASS } from './EntryParts'
import { OpenEventsClubFrame } from './OpenEventsClubFrame'
import { STANDINGS_QUERY_KEY, placeFromText, saveStandings, useStandings, type CategoryStandings } from './day-client'
import { useOpenEvent } from './open-events-client'

type Notice = 'saved' | 'conflict' | 'invalid' | 'error' | null

function StandingsForm({ standings, onReload }: { standings: CategoryStandings; onReload: () => void }) {
  const t = useT()
  const queryClient = useQueryClient()
  const [places, setPlaces] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(standings.teams.map((team) => [team.entryId, team.place ? String(team.place) : ''])),
  )
  const [published, setPublished] = React.useState(standings.published)
  const [saving, setSaving] = React.useState(false)
  const [notice, setNotice] = React.useState<Notice>(null)
  const parsed = standings.teams.map((team) => ({
    entryId: team.entryId,
    place: placeFromText(places[team.entryId] ?? ''),
  }))
  const invalid = new Set(
    parsed
      .filter(
        (item) => item.place === 'invalid' || (typeof item.place === 'number' && item.place > standings.teams.length),
      )
      .map((item) => item.entryId),
  )
  const publishedId = `open-standings-published-${standings.category.id}`

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (invalid.size > 0) {
      setNotice('invalid')
      return
    }
    setSaving(true)
    setNotice(null)
    const outcome = await saveStandings(standings.category.id, {
      places: parsed.flatMap((item) =>
        typeof item.place === 'number' ? [{ entryId: item.entryId, place: item.place }] : [],
      ),
      published,
      updatedAt: standings.updatedAt,
    })
    setSaving(false)
    if (outcome.status === 'ok') {
      queryClient.setQueryData([STANDINGS_QUERY_KEY, standings.category.id], {
        status: 'ok',
        standings: outcome.standings,
      })
      setNotice('saved')
      return
    }
    setNotice(outcome.status === 'not_found' ? 'error' : outcome.status)
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)} noValidate>
      <ol className="flex flex-col gap-2">
        {standings.teams.map((team) => {
          const fieldId = `open-standings-place-${team.entryId}`
          const bad = invalid.has(team.entryId)
          return (
            <li
              key={team.entryId}
              className="bg-card flex items-center justify-between gap-3 rounded-lg border p-3"
              data-testid="open-standings-team"
              data-entry-id={team.entryId}
            >
              <label htmlFor={fieldId} className="flex min-w-0 flex-col">
                <span className="font-medium break-words">{team.teamName}</span>
                {team.clubName ? (
                  <span className="text-muted-foreground text-sm break-words">{team.clubName}</span>
                ) : null}
              </label>
              <input
                id={fieldId}
                type="text"
                inputMode="numeric"
                maxLength={3}
                className={`${FIELD_CLASS} w-20 text-center`}
                aria-invalid={bad}
                aria-describedby={`${standings.category.id}-places-help`}
                placeholder="—"
                value={places[team.entryId] ?? ''}
                data-testid="open-standings-place"
                onChange={(changeEvent) => {
                  const value = changeEvent.target.value
                  setPlaces((current) => ({ ...current, [team.entryId]: value }))
                  setNotice(null)
                }}
              />
            </li>
          )
        })}
      </ol>
      <p id={`${standings.category.id}-places-help`} className="text-muted-foreground text-sm">
        {t('open_events.standings.placesHelp', { count: standings.teams.length })}
      </p>
      <div className="flex min-h-11 items-center gap-3">
        <input
          id={publishedId}
          type="checkbox"
          className="h-5 w-5"
          checked={published}
          data-testid="open-standings-published"
          onChange={(changeEvent) => {
            setPublished(changeEvent.target.checked)
            setNotice(null)
          }}
        />
        <label htmlFor={publishedId} className="text-sm font-medium">
          {t('open_events.standings.published')}
        </label>
      </div>
      {notice ? (
        <Alert
          style="light"
          status={notice === 'saved' ? 'success' : notice === 'conflict' ? 'warning' : 'error'}
          data-testid="open-standings-notice"
          data-notice={notice}
        >
          <AlertDescription>
            <span className="flex flex-wrap items-center gap-2">
              <span>{t(`open_events.standings.notice.${notice}`)}</span>
              {notice === 'conflict' ? (
                <Button type="button" variant="outline" className="min-h-11" onClick={onReload}>
                  {t('open_events.standings.reload')}
                </Button>
              ) : null}
            </span>
          </AlertDescription>
        </Alert>
      ) : null}
      <div>
        <Button type="submit" className="min-h-11" disabled={saving} data-testid="open-standings-save">
          {t(saving ? 'open_events.standings.saving' : 'open_events.standings.save')}
        </Button>
      </div>
    </form>
  )
}

function CategoryStandingsBlock({ categoryId, name }: { categoryId: string; name: string }) {
  const t = useT()
  const query = useStandings(categoryId)
  // A reload after a conflict starts the form again from the standings read anew.
  const [generation, setGeneration] = React.useState(0)
  const load = query.data
  const standings = load?.status === 'ok' ? load.standings : null
  const headingId = `open-standings-heading-${categoryId}`
  let body: React.ReactNode
  if (load === null || load?.status === 'not_found') {
    body = <p className="text-muted-foreground">{t('open_events.errors.open_event_not_found')}</p>
  } else if (!standings && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('open_events.club.loading')} />
  } else if (!standings) {
    body = (
      <ErrorMessage
        label={t('open_events.standings.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('open_events.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (standings.teams.length === 0) {
    body = <p className="text-muted-foreground">{t('open_events.standings.noTeams')}</p>
  } else {
    body = (
      <StandingsForm
        key={generation}
        standings={standings}
        onReload={() => {
          void query.refetch().then(() => {
            setGeneration((current) => current + 1)
          })
        }}
      />
    )
  }
  return (
    <section
      className="flex flex-col gap-3"
      aria-labelledby={headingId}
      data-testid="open-standings-category"
      data-category-id={categoryId}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-lg font-semibold break-words">
          {name}
        </h2>
        {standings ? (
          <StatusTag status={standings.published ? 'success' : 'neutral'}>
            {t(standings.published ? 'open_events.standings.isPublished' : 'open_events.standings.isHidden')}
          </StatusTag>
        ) : null}
      </div>
      {body}
    </section>
  )
}

function Standings({ clubEventId }: { clubEventId: string }) {
  const t = useT()
  const event = useOpenEvent(clubEventId)
  const load = event.data
  const detail = load?.status === 'ok' ? load.detail : null
  const back = (
    <Link
      href={clubEntriesHref(clubEventId, 'accepted')}
      className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
    >
      {t('open_events.standings.back')}
    </Link>
  )
  if (load?.status === 'not_found') {
    return (
      <section className="flex flex-col gap-3" data-testid="open-standings-not-found">
        {back}
        <h1 className="text-xl font-semibold">{t('open_events.entries.list.notFoundTitle')}</h1>
        <p className="text-muted-foreground">{t('open_events.errors.open_event_not_found')}</p>
      </section>
    )
  }
  let body: React.ReactNode
  if (!detail && event.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('open_events.club.loading')} />
  } else if (!detail) {
    body = (
      <ErrorMessage
        label={t('open_events.standings.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void event.refetch()}>
            {t('open_events.club.actions.retry')}
          </Button>
        }
      />
    )
  } else {
    const teams = detail.categories.filter((category) => category.kind === 'team')
    body =
      teams.length === 0 ? (
        <p className="text-muted-foreground" data-testid="open-standings-empty">
          {t('open_events.standings.noTeamCategories')}
        </p>
      ) : (
        teams.map((category) => (
          <CategoryStandingsBlock key={category.id} categoryId={category.id} name={category.name} />
        ))
      )
  }
  return (
    <section className="flex flex-col gap-4" aria-labelledby="open-standings-title" data-testid="open-standings-page">
      {back}
      <div className="flex flex-col gap-1">
        <h1 id="open-standings-title" className="text-xl font-semibold">
          {t('open_events.standings.title')}
        </h1>
        {detail ? <p className="text-muted-foreground break-words">{detail.clubEvent.name}</p> : null}
        <p className="text-muted-foreground text-sm">{t('open_events.standings.intro')}</p>
      </div>
      {body}
    </section>
  )
}

export function StandingsPage({ clubEventId }: { clubEventId: string }) {
  return <OpenEventsClubFrame>{() => <Standings clubEventId={clubEventId} />}</OpenEventsClubFrame>
}
