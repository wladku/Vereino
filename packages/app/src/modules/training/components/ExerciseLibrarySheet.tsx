'use client'
// "Add from library" (exercise library spec *UI* → `ExerciseLibrarySheet`, J-EX02, J-EX03, DD-EX12; REQ-EX02…REQ-EX04;
// #1690, #1723): a full-height sheet on the phone and a dialog in the panel, opened from one part of an outline, with two
// tabs that page on their own. The tab "Library" (phase 2) holds the exercises of listed outlines of the shared library
// and (phase 3) the exercises clubs shared, with their tags, rating and uses (hidden while the library is off or the
// coach may not use it): searched by text, filtered by part, discipline, age category, topic, equipment and number of
// players, sorted by rating, uses or newest; a topic, equipment or players filter leaves outline exercises out (they
// carry no tags) and the tab says so. A shared exercise's card links to its page (rating and report). The tab "Mine and club" holds the caller's own and the club's exercises, searched by name (after
// 300 ms or Enter) and filtered by part (the part the sheet was opened from, which can be cleared), scope, discipline,
// topic, equipment and number of players, newest first or by name. Each tab pages 20 at a time with "Load more". A card opens its preview; "Add to <part>" loads a
// copy into the outline (disabled with its reason on a full part or an outline with unsaved changes). States: loading,
// empty (with guidance, or "clear filters"), error with retry; the result count is announced.
import * as React from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import { apiCallOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@open-mercato/ui/primitives/tabs'
import type { useT } from '@open-mercato/shared/lib/i18n/context'
import { DEFAULT_DISCIPLINE, DISCIPLINE_IDS, disciplineTemplate, exerciseTagCatalogue } from '@vereino/core'
import { DialogContent } from '@/components/ui/dialog'
import type { OutlinePart } from '../lib/outline'
import Link from 'next/link'
import {
  EXERCISES_QUERY_KEY,
  LIBRARY_EXERCISES_QUERY_KEY,
  exerciseListUrl,
  fetchLibraryExercises,
  libraryExerciseHref,
  useLibraryExercisesAvailable,
  type Exercise,
  type ExerciseFilters,
  type ExercisePage,
  type ExerciseSource,
  type LibraryExercise,
  type LibraryExerciseFilters,
  type LibraryExercisePage,
} from './exercise-client'

type Translate = ReturnType<typeof useT>

const PAGE_SIZE = 20
const selectClass = 'border-input bg-background min-h-11 rounded-md border px-3 text-base'

function useDebounced<T>(value: T, ms: number): [T, (value: T) => void] {
  const [debounced, setDebounced] = React.useState(value)
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value)
    }, ms)
    return () => {
      clearTimeout(timer)
    }
  }, [value, ms])
  return [debounced, setDebounced]
}

export function tagSummary(exercise: Exercise, t: Translate): string {
  const equipment = exercise.equipment.map((value) =>
    t(`training.exerciseTags.${exercise.discipline}.equipment.${value}`, value),
  )
  const players =
    exercise.playersMin !== null && exercise.playersMax !== null
      ? t('training.exercises.playersRange', { from: exercise.playersMin, to: exercise.playersMax })
      : null
  return [...equipment.slice(0, 3), players].filter(Boolean).join(' · ')
}

function ExerciseCard({
  exercise,
  part,
  disabledReason,
  busy,
  onAdd,
  t,
}: {
  exercise: Exercise
  part: OutlinePart
  disabledReason: string | null
  busy: boolean
  onAdd: () => void
  t: Translate
}) {
  const summary = tagSummary(exercise, t)
  return (
    <li className="flex flex-col gap-2 rounded-md border p-3" data-testid="training-library-exercise">
      <details>
        <summary className="flex min-h-11 cursor-pointer flex-col justify-center">
          <span className="flex items-baseline justify-between gap-2">
            <span className="font-semibold" data-testid="training-library-exercise-name">
              {exercise.name}
            </span>
            <span className="text-muted-foreground shrink-0 text-sm">
              {t('training.outline.minutesShort', { minutes: exercise.minutes })}
            </span>
          </span>
          <span className="text-muted-foreground text-xs">
            {[
              t(exercise.visibility === 'club' ? 'training.exercises.badges.club' : 'training.exercises.badges.own'),
              summary,
              exercise.credit ? t('training.exercises.credit', { club: exercise.credit }) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </summary>
        <div className="mt-2 flex flex-col gap-2 text-sm" data-testid="training-library-exercise-preview">
          {exercise.organisation ? (
            <p className="whitespace-pre-line">
              <span className="font-medium">{t('training.outline.fields.organisation')}: </span>
              {exercise.organisation}
            </p>
          ) : null}
          {exercise.coachingPoints ? (
            <p className="whitespace-pre-line">
              <span className="font-medium">{t('training.outline.fields.coachingPoints')}: </span>
              {exercise.coachingPoints}
            </p>
          ) : null}
          {exercise.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={exercise.imageUrl}
              alt={t('training.outline.imageAlt', { name: exercise.name })}
              className="max-h-48 w-full rounded-md border object-contain"
            />
          ) : null}
        </div>
      </details>
      <div className="flex flex-col items-end gap-1">
        <Button
          type="button"
          className="min-h-11"
          disabled={busy || disabledReason !== null}
          aria-describedby={disabledReason ? `exercise-${exercise.id}-reason` : undefined}
          onClick={onAdd}
          data-testid="training-library-exercise-add"
        >
          {t('training.exercises.sheet.add', { part: t(`training.outline.parts.${part}`) })}
          <span className="sr-only"> — {exercise.name}</span>
        </Button>
        {disabledReason ? (
          <span id={`exercise-${exercise.id}-reason`} className="text-muted-foreground text-xs">
            {disabledReason}
          </span>
        ) : null}
      </div>
    </li>
  )
}

type TabProps = {
  part: OutlinePart
  disabledReason: string | null
  busy: boolean
  onAdd: (source: ExerciseSource, name: string) => void
  searchRef: React.RefObject<HTMLInputElement | null>
  t: Translate
}

function MineTab({ part, disabledReason, busy, onAdd, searchRef, t }: TabProps) {
  const [text, setText] = React.useState('')
  const [q, setQ] = useDebounced(text, 300)
  const [partOnly, setPartOnly] = React.useState(true)
  const [scope, setScope] = React.useState<'all' | 'mine' | 'club'>('all')
  const [discipline, setDiscipline] = React.useState('')
  const [topic, setTopic] = React.useState('')
  const [equipment, setEquipment] = React.useState('')
  const [players, setPlayers] = React.useState('')
  const [sort, setSort] = React.useState<'newest' | 'name'>('newest')
  const filters: ExerciseFilters = {
    q: q.trim() || undefined,
    scope,
    part: partOnly ? part : undefined,
    discipline: discipline || undefined,
    topic: topic || undefined,
    equipment: equipment || undefined,
    players: players || undefined,
    sort,
  }
  const query = useInfiniteQuery({
    queryKey: [EXERCISES_QUERY_KEY, 'sheet', filters],
    initialPageParam: 1,
    queryFn: async ({ pageParam }): Promise<ExercisePage> => {
      const call = await apiCallOrThrow<ExercisePage>(
        exerciseListUrl({ ...filters, page: pageParam, pageSize: PAGE_SIZE }),
      )
      return call.result ?? { items: [], total: 0, page: 1, pageSize: PAGE_SIZE, totalPages: 0 }
    },
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  })
  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const total = query.data?.pages[0]?.total ?? 0
  const filtered = Boolean(filters.q || filters.part || discipline || topic || equipment || players || scope !== 'all')
  const clear = () => {
    setText('')
    setQ('')
    setPartOnly(false)
    setScope('all')
    setDiscipline('')
    setTopic('')
    setEquipment('')
    setPlayers('')
  }
  const catalogue = discipline ? exerciseTagCatalogue(discipline) : null
  const partLabel = t(`training.outline.parts.${part}`)
  return (
    <div className="flex flex-col gap-3">
      <form
        role="search"
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          // The dialog renders inside an editor's form (a portal): its submit must not reach that form.
          event.stopPropagation()
          setQ(text)
        }}
      >
        <Label htmlFor="training-library-search">{t('training.exercises.sheet.search')}</Label>
        <Input
          id="training-library-search"
          ref={searchRef}
          type="search"
          className="min-h-11"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
          data-testid="training-library-search"
        />
      </form>
      <div className="flex flex-wrap gap-2">
        <label className="inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={partOnly}
            onChange={(event) => {
              setPartOnly(event.target.checked)
            }}
            data-testid="training-library-part-filter"
          />
          {partLabel}
        </label>
        <select
          aria-label={t('training.exercises.filters.scope')}
          className={selectClass}
          value={scope}
          onChange={(event) => {
            setScope(event.target.value as typeof scope)
          }}
          data-testid="training-library-scope"
        >
          <option value="all">{t('training.exercises.scopes.all')}</option>
          <option value="mine">{t('training.exercises.scopes.mine')}</option>
          <option value="club">{t('training.exercises.scopes.club')}</option>
        </select>
        <select
          aria-label={t('training.exercises.filters.sort')}
          className={selectClass}
          value={sort}
          onChange={(event) => {
            setSort(event.target.value as typeof sort)
          }}
        >
          <option value="newest">{t('training.exercises.sort.newest')}</option>
          <option value="name">{t('training.exercises.sort.name')}</option>
        </select>
      </div>
      <details className="rounded-md border p-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
          {t('training.exercises.filters.more')}
        </summary>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select
            aria-label={t('training.exercises.fields.discipline')}
            className={selectClass}
            value={discipline}
            onChange={(event) => {
              setDiscipline(event.target.value)
              setTopic('')
              setEquipment('')
            }}
            data-testid="training-library-discipline"
          >
            <option value="">{t('training.exercises.filters.anyDiscipline')}</option>
            {DISCIPLINE_IDS.map((id) => (
              <option key={id} value={id}>
                {t(`training.exercises.disciplines.${id}`, id)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('training.exercises.fields.topics')}
            className={selectClass}
            value={topic}
            disabled={!catalogue}
            onChange={(event) => {
              setTopic(event.target.value)
            }}
            data-testid="training-library-topic"
          >
            <option value="">{t('training.exercises.filters.anyTopic')}</option>
            {(catalogue?.topics ?? []).map((value) => (
              <option key={value} value={value}>
                {t(`training.exerciseTags.${discipline}.topics.${value}`, value)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('training.exercises.fields.equipment')}
            className={selectClass}
            value={equipment}
            disabled={!catalogue}
            onChange={(event) => {
              setEquipment(event.target.value)
            }}
          >
            <option value="">{t('training.exercises.filters.anyEquipment')}</option>
            {(catalogue?.equipment ?? []).map((value) => (
              <option key={value} value={value}>
                {t(`training.exerciseTags.${discipline}.equipment.${value}`, value)}
              </option>
            ))}
          </select>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            className="min-h-11"
            aria-label={t('training.exercises.filters.players')}
            placeholder={t('training.exercises.filters.players')}
            value={players}
            onChange={(event) => {
              setPlayers(event.target.value)
            }}
          />
        </div>
      </details>
      <p className="sr-only" aria-live="polite" data-testid="training-library-count">
        {query.data ? t('training.exercises.sheet.count', { count: total }) : ''}
      </p>
      {query.isError ? (
        <div className="flex flex-col gap-2" role="alert">
          <p className="text-sm">{t('training.exercises.errors.load')}</p>
          <div>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
              {t('training.club.actions.retry')}
            </Button>
          </div>
        </div>
      ) : null}
      {!query.data && query.isFetching ? (
        <p className="text-muted-foreground text-sm" aria-busy="true">
          {t('training.exercises.loading')}
        </p>
      ) : null}
      {query.data && items.length === 0 ? (
        <div className="flex flex-col gap-2" data-testid="training-library-empty">
          <p className="text-sm">
            {t(filtered ? 'training.exercises.sheet.emptyFiltered' : 'training.exercises.sheet.emptyMine')}
          </p>
          {filtered ? (
            <div>
              <Button type="button" variant="outline" className="min-h-11" onClick={clear}>
                {t('training.exercises.sheet.clearFilters')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <ul className="flex flex-col gap-2">
        {items.map((exercise) => (
          <ExerciseCard
            key={exercise.id}
            exercise={exercise}
            part={part}
            disabledReason={disabledReason}
            busy={busy}
            onAdd={() => {
              onAdd({ kind: 'exercise', ref: exercise.id }, exercise.name)
            }}
            t={t}
          />
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t('training.exercises.sheet.loadMore')}
        </Button>
      ) : null}
    </div>
  )
}

function LibraryExerciseCard({
  exercise,
  part,
  disabledReason,
  busy,
  onAdd,
  t,
}: {
  exercise: LibraryExercise
  part: OutlinePart
  disabledReason: string | null
  busy: boolean
  onAdd: () => void
  t: Translate
}) {
  const reasonId = `library-exercise-${exercise.ref.replace(/[^a-z0-9-]/gi, '-')}-reason`
  // An outline's exercise keeps the phase 2 test ids; a shared or starter one has its own (#1690).
  const testId =
    exercise.source === 'outline' ? 'training-library-outline-exercise' : 'training-library-shared-exercise'
  const tags = exercise.tags
  const tagLine = tags
    ? [
        ...tags.equipment
          .slice(0, 3)
          .map((value) => t(`training.exerciseTags.${exercise.discipline}.equipment.${value}`, value)),
        tags.playersMin !== null && tags.playersMax !== null
          ? t('training.exercises.playersRange', { from: tags.playersMin, to: tags.playersMax })
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  const rating =
    exercise.averageRating === null
      ? t('training.library.rating.none')
      : t('training.library.rating.average', { average: exercise.averageRating, count: exercise.ratingCount })
  return (
    <li className="flex flex-col gap-2 rounded-md border p-3" data-testid={testId}>
      <details>
        <summary className="flex min-h-11 cursor-pointer flex-col justify-center">
          <span className="flex items-baseline justify-between gap-2">
            <span className="font-semibold" data-testid={`${testId}-name`}>
              {exercise.name}
            </span>
            <span className="text-muted-foreground shrink-0 text-sm">
              {t('training.outline.minutesShort', { minutes: exercise.minutes })}
            </span>
          </span>
          <span className="text-muted-foreground text-xs">
            {[
              exercise.source === 'outline'
                ? t('training.exercises.library.fromOutline', { topic: exercise.topic ?? '' })
                : t(`training.exercises.library.source.${exercise.source}`),
              exercise.ageCategory,
              tagLine,
              t('training.exercises.credit', { club: exercise.clubName }),
              exercise.authorName,
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
          <span className="text-muted-foreground text-xs">
            {rating} · {t('training.library.uses', { count: exercise.userCount })}
          </span>
        </summary>
        <div className="mt-2 flex flex-col gap-2 text-sm" data-testid={`${testId}-preview`}>
          {exercise.organisation ? (
            <p className="whitespace-pre-line">
              <span className="font-medium">{t('training.outline.fields.organisation')}: </span>
              {exercise.organisation}
            </p>
          ) : null}
          {exercise.coachingPoints ? (
            <p className="whitespace-pre-line">
              <span className="font-medium">{t('training.outline.fields.coachingPoints')}: </span>
              {exercise.coachingPoints}
            </p>
          ) : null}
          {exercise.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={exercise.imageUrl}
              alt={t('training.outline.imageAlt', { name: exercise.name })}
              className="max-h-48 w-full rounded-md border object-contain"
            />
          ) : null}
          {exercise.source !== 'outline' ? (
            <Link
              href={libraryExerciseHref(exercise.ref)}
              className="text-primary inline-flex min-h-11 items-center underline"
              data-testid={`${testId}-open`}
            >
              {t('training.exercises.library.openExercise')}
            </Link>
          ) : null}
        </div>
      </details>
      <div className="flex flex-col items-end gap-1">
        <Button
          type="button"
          className="min-h-11"
          disabled={busy || disabledReason !== null}
          aria-describedby={disabledReason ? reasonId : undefined}
          onClick={onAdd}
          data-testid={`${testId}-add`}
        >
          {t('training.exercises.sheet.add', { part: t(`training.outline.parts.${part}`) })}
          <span className="sr-only"> — {exercise.name}</span>
        </Button>
        {disabledReason ? (
          <span id={reasonId} className="text-muted-foreground text-xs">
            {disabledReason}
          </span>
        ) : null}
      </div>
    </li>
  )
}

function LibraryTab({ part, disabledReason, busy, onAdd, searchRef, t }: TabProps) {
  const [text, setText] = React.useState('')
  const [q, setQ] = useDebounced(text, 300)
  const [partOnly, setPartOnly] = React.useState(true)
  const [discipline, setDiscipline] = React.useState('')
  const [ageCategory, setAgeCategory] = React.useState('')
  const [topic, setTopic] = React.useState('')
  const [equipment, setEquipment] = React.useState('')
  const [players, setPlayers] = React.useState('')
  const [sort, setSort] = React.useState<'ranking' | 'used' | 'newest'>('ranking')
  const filters: LibraryExerciseFilters = {
    q: q.trim() || undefined,
    part: partOnly ? part : undefined,
    discipline: discipline || undefined,
    ageCategory: ageCategory || undefined,
    topic: topic || undefined,
    equipment: equipment || undefined,
    players: players || undefined,
    sort,
  }
  const query = useInfiniteQuery({
    queryKey: [LIBRARY_EXERCISES_QUERY_KEY, 'sheet', filters],
    initialPageParam: 1,
    queryFn: ({ pageParam }): Promise<LibraryExercisePage> =>
      fetchLibraryExercises({ ...filters, page: pageParam, pageSize: PAGE_SIZE }),
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  })
  const items = query.data?.pages.flatMap((page) => page.items) ?? []
  const total = query.data?.pages[0]?.total ?? 0
  const taggedOnly = Boolean(topic || equipment || players)
  const filtered = Boolean(filters.q || filters.part || discipline || ageCategory || taggedOnly)
  const clear = () => {
    setText('')
    setQ('')
    setPartOnly(false)
    setDiscipline('')
    setAgeCategory('')
    setTopic('')
    setEquipment('')
    setPlayers('')
  }
  const catalogue = discipline ? exerciseTagCatalogue(discipline) : null
  const ageCategories = disciplineTemplate(discipline || DEFAULT_DISCIPLINE).ageCategories
  return (
    <div className="flex flex-col gap-3">
      <form
        role="search"
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          event.stopPropagation()
          setQ(text)
        }}
      >
        <Label htmlFor="training-library-outline-search">{t('training.exercises.library.search')}</Label>
        <Input
          id="training-library-outline-search"
          ref={searchRef}
          type="search"
          className="min-h-11"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
          }}
          data-testid="training-library-outline-search"
        />
      </form>
      <div className="flex flex-wrap gap-2">
        <label className="inline-flex min-h-11 items-center gap-2 rounded-full border px-3 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={partOnly}
            onChange={(event) => {
              setPartOnly(event.target.checked)
            }}
            data-testid="training-library-outline-part-filter"
          />
          {t(`training.outline.parts.${part}`)}
        </label>
        <select
          aria-label={t('training.exercises.filters.sort')}
          className={selectClass}
          value={sort}
          onChange={(event) => {
            setSort(event.target.value as typeof sort)
          }}
          data-testid="training-library-outline-sort"
        >
          <option value="ranking">{t('training.exercises.library.sort.ranking')}</option>
          <option value="used">{t('training.exercises.library.sort.used')}</option>
          <option value="newest">{t('training.exercises.sort.newest')}</option>
        </select>
      </div>
      <details className="rounded-md border p-2">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
          {t('training.exercises.filters.more')}
        </summary>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <select
            aria-label={t('training.exercises.fields.discipline')}
            className={selectClass}
            value={discipline}
            onChange={(event) => {
              setDiscipline(event.target.value)
              setAgeCategory('')
              setTopic('')
              setEquipment('')
            }}
            data-testid="training-library-outline-discipline"
          >
            <option value="">{t('training.exercises.filters.anyDiscipline')}</option>
            {DISCIPLINE_IDS.map((id) => (
              <option key={id} value={id}>
                {t(`training.exercises.disciplines.${id}`, id)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('training.exercises.fields.ageCategories')}
            className={selectClass}
            value={ageCategory}
            disabled={ageCategories.length === 0}
            onChange={(event) => {
              setAgeCategory(event.target.value)
            }}
            data-testid="training-library-outline-age"
          >
            <option value="">{t('training.exercises.library.anyAgeCategory')}</option>
            {ageCategories.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </select>
          <select
            aria-label={t('training.exercises.fields.topics')}
            className={selectClass}
            value={topic}
            disabled={!catalogue}
            onChange={(event) => {
              setTopic(event.target.value)
            }}
            data-testid="training-library-outline-topic"
          >
            <option value="">{t('training.exercises.filters.anyTopic')}</option>
            {(catalogue?.topics ?? []).map((value) => (
              <option key={value} value={value}>
                {t(`training.exerciseTags.${discipline}.topics.${value}`, value)}
              </option>
            ))}
          </select>
          <select
            aria-label={t('training.exercises.fields.equipment')}
            className={selectClass}
            value={equipment}
            disabled={!catalogue}
            onChange={(event) => {
              setEquipment(event.target.value)
            }}
          >
            <option value="">{t('training.exercises.filters.anyEquipment')}</option>
            {(catalogue?.equipment ?? []).map((value) => (
              <option key={value} value={value}>
                {t(`training.exerciseTags.${discipline}.equipment.${value}`, value)}
              </option>
            ))}
          </select>
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            className="min-h-11"
            aria-label={t('training.exercises.filters.players')}
            placeholder={t('training.exercises.filters.players')}
            value={players}
            onChange={(event) => {
              setPlayers(event.target.value)
            }}
          />
        </div>
        <p className="text-muted-foreground mt-2 text-xs">{t('training.exercises.library.tagFiltersNote')}</p>
      </details>
      <p className="sr-only" aria-live="polite" data-testid="training-library-outline-count">
        {query.data ? t('training.exercises.sheet.count', { count: total }) : ''}
      </p>
      {query.isError ? (
        <div className="flex flex-col gap-2" role="alert">
          <p className="text-sm">{t('training.exercises.errors.load')}</p>
          <div>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
              {t('training.club.actions.retry')}
            </Button>
          </div>
        </div>
      ) : null}
      {!query.data && query.isFetching ? (
        <p className="text-muted-foreground text-sm" aria-busy="true">
          {t('training.exercises.loading')}
        </p>
      ) : null}
      {query.data && items.length === 0 ? (
        <div className="flex flex-col gap-2" data-testid="training-library-outline-empty">
          <p className="text-sm">
            {t(
              taggedOnly
                ? 'training.exercises.library.emptyTagged'
                : filtered
                  ? 'training.exercises.sheet.emptyFiltered'
                  : 'training.exercises.library.empty',
            )}
          </p>
          {filtered ? (
            <div>
              <Button type="button" variant="outline" className="min-h-11" onClick={clear}>
                {t('training.exercises.sheet.clearFilters')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      <ul className="flex flex-col gap-2">
        {items.map((exercise) => (
          <LibraryExerciseCard
            key={exercise.ref}
            exercise={exercise}
            part={part}
            disabledReason={disabledReason}
            busy={busy}
            onAdd={() => {
              onAdd({ kind: exercise.source, ref: exercise.ref }, exercise.name)
            }}
            t={t}
          />
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          {t('training.exercises.sheet.loadMore')}
        </Button>
      ) : null}
    </div>
  )
}

const SHEET_TABS = ['mine', 'library'] as const
type SheetTab = (typeof SHEET_TABS)[number]

export function ExerciseLibrarySheet({
  open,
  onOpenChange,
  part,
  disabledReason,
  busy,
  onAdd,
  t,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  part: OutlinePart
  /** Why "Add" is disabled (a full part, unsaved changes), or null. */
  disabledReason: string | null
  busy: boolean
  onAdd: (source: ExerciseSource, name: string) => void
  t: Translate
}) {
  const [tab, setTab] = React.useState<SheetTab>('mine')
  const available = useLibraryExercisesAvailable(open).data === true
  // The search field of the open tab takes the focus (instead of the dialog's first button).
  const searchRef = React.useRef<HTMLInputElement>(null)
  React.useEffect(() => {
    searchRef.current?.focus()
  }, [tab])
  const partLabel = t(`training.outline.parts.${part}`)
  const props: TabProps = { part, disabledReason, busy, onAdd, searchRef, t }
  const shown: SheetTab = available ? tab : 'mine'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-dvh w-full max-w-lg flex-col gap-3 overflow-y-auto"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          searchRef.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('training.exercises.sheet.title', { part: partLabel })}</DialogTitle>
          <DialogDescription>
            {t(available ? 'training.exercises.sheet.description' : 'training.exercises.sheet.tabMine')}
          </DialogDescription>
        </DialogHeader>
        {/* One tree whatever the library's state, so the open tab keeps its search while availability resolves. */}
        <Tabs
          value={shown}
          onValueChange={(value: string) => {
            setTab(SHEET_TABS.find((entry) => entry === value) ?? 'mine')
          }}
        >
          <TabsList aria-label={t('training.exercises.sheet.tabsLabel')}>
            <TabsTrigger value="mine">{t('training.exercises.sheet.tabMine')}</TabsTrigger>
            {available ? (
              <TabsTrigger value="library" data-testid="training-library-tab-library">
                {t('training.exercises.sheet.tabLibrary')}
              </TabsTrigger>
            ) : null}
          </TabsList>
          <TabsContent value={shown} className="pt-3">
            {shown === 'library' ? <LibraryTab key="library" {...props} /> : <MineTab key="mine" {...props} />}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
