'use client'
// `/club/training/exercises` and `/club/training/exercises/[id]` — the coach's exercises on the phone (exercise library
// spec *UI*, J-EX01; REQ-EX01; #1690). The list shows the caller's own and the club's exercises, searched by name and
// filtered by scope and part; an exercise opens its page, where whoever may change it edits the fields and tags,
// makes it a club exercise, sets or removes its image or deletes it (each write sends the version; a 409 shows the
// shared conflict bar) and shares it in the library (phase 3, #1690), and anyone else reads it. States: loading, empty with guidance, error with retry, not found.
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import {
  MemberSkeleton,
  StatusTag,
  focusFirstProblem,
  useClubVocabularyT,
  withServerProblem,
  type FieldProblem,
} from '@vereino/ui'
import { OUTLINE_PARTS, type OutlinePart } from '../../lib/outline'
import { ExerciseFields, exerciseFormOf, exerciseInputOf, exerciseProblems } from '../ExerciseFields'
import { tagSummary } from '../ExerciseLibrarySheet'
import { serverProblem } from '../SaveExerciseDialog'
import {
  EXERCISES_HREF,
  EXERCISES_QUERY_KEY,
  EXERCISE_QUERY_KEY,
  deleteExercise,
  exerciseHref,
  removeExerciseImage,
  setExerciseImage,
  updateExercise,
  useAgeCategoryOptions,
  useExercise,
  useExercises,
  type Exercise,
} from '../exercise-client'
import { OUTLINES_HREF } from './club-client'
import { ExerciseSharePanel } from './ExerciseSharePanel'
import { TrainingClubFrame } from './TrainingClubFrame'

type Translate = ReturnType<typeof useT>

const selectClass = 'border-input bg-background min-h-11 rounded-md border px-3 text-base'

function ExerciseRow({ exercise, t }: { exercise: Exercise; t: Translate }) {
  const summary = tagSummary(exercise, t)
  return (
    <li>
      <Link
        href={exerciseHref(exercise.id)}
        className="hover:bg-muted flex min-h-11 flex-col gap-1 rounded-md border p-3"
        data-testid="training-exercise-row"
      >
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-semibold">{exercise.name}</span>
          <span className="text-muted-foreground shrink-0 text-sm">
            {t('training.outline.minutesShort', { minutes: exercise.minutes })}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-2 text-xs">
          <StatusTag status={exercise.visibility === 'club' ? 'info' : 'neutral'}>
            {t(exercise.visibility === 'club' ? 'training.exercises.badges.club' : 'training.exercises.badges.own')}
          </StatusTag>
          {exercise.parts.map((part) => (
            <span key={part} className="text-muted-foreground">
              {t(`training.outline.parts.${part}`)}
            </span>
          ))}
          {summary ? <span className="text-muted-foreground">{summary}</span> : null}
        </span>
      </Link>
    </li>
  )
}

function ExerciseList() {
  const t = useClubVocabularyT(useT(), apiCall)
  const [search, setSearch] = React.useState('')
  const [scope, setScope] = React.useState<'all' | 'mine' | 'club'>('all')
  const [part, setPart] = React.useState<OutlinePart | ''>('')
  const query = useExercises({ q: search.trim() || undefined, scope, part, pageSize: 50 })
  const items = query.data?.items ?? []
  let body: React.ReactNode
  if (!query.data && query.isFetching) body = <MemberSkeleton shape="rows" label={t('training.exercises.loading')} />
  else if (query.isError) {
    body = (
      <ErrorMessage
        label={t('training.exercises.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('training.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (items.length === 0) {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="training-exercises-empty">
        {t(search || scope !== 'all' || part ? 'training.exercises.sheet.emptyFiltered' : 'training.exercises.empty')}
      </p>
    )
  } else {
    body = (
      <ul className="flex flex-col gap-2" data-testid="training-exercises-list">
        {items.map((exercise) => (
          <ExerciseRow key={exercise.id} exercise={exercise} t={t} />
        ))}
      </ul>
    )
  }
  return (
    <section className="flex flex-col gap-4" aria-labelledby="training-exercises-heading">
      <Link href={OUTLINES_HREF} className="text-primary inline-flex min-h-11 items-center text-sm underline">
        {t('training.editor.back')}
      </Link>
      <h1 id="training-exercises-heading" className="text-xl font-semibold">
        {t('training.exercises.title')}
      </h1>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor="training-exercises-search">{t('training.exercises.sheet.search')}</Label>
          <Input
            id="training-exercises-search"
            type="search"
            className="min-h-11"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
            }}
            data-testid="training-exercises-search"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="training-exercises-scope">{t('training.exercises.filters.scope')}</Label>
          <select
            id="training-exercises-scope"
            className={selectClass}
            value={scope}
            onChange={(event) => {
              setScope(event.target.value as typeof scope)
            }}
            data-testid="training-exercises-scope"
          >
            <option value="all">{t('training.exercises.scopes.all')}</option>
            <option value="mine">{t('training.exercises.scopes.mine')}</option>
            <option value="club">{t('training.exercises.scopes.club')}</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="training-exercises-part">{t('training.library.part')}</Label>
          <select
            id="training-exercises-part"
            className={selectClass}
            value={part}
            onChange={(event) => {
              setPart(event.target.value as OutlinePart | '')
            }}
          >
            <option value="">{t('training.library.anyPart')}</option>
            {OUTLINE_PARTS.map((value) => (
              <option key={value} value={value}>
                {t(`training.outline.parts.${value}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {body}
    </section>
  )
}

function ReadOnlyExercise({ exercise, t }: { exercise: Exercise; t: Translate }) {
  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="training-exercise-read">
      <p>{t('training.outline.minutesShort', { minutes: exercise.minutes })}</p>
      {exercise.organisation ? <p className="whitespace-pre-line">{exercise.organisation}</p> : null}
      {exercise.coachingPoints ? <p className="whitespace-pre-line">{exercise.coachingPoints}</p> : null}
      <p className="text-muted-foreground">{tagSummary(exercise, t)}</p>
      {exercise.authorName ? (
        <p className="text-muted-foreground">{t('training.exercises.author', { name: exercise.authorName })}</p>
      ) : null}
    </div>
  )
}

function ExerciseEditor({ exercise, t }: { exercise: Exercise; t: Translate }) {
  const idBase = React.useId()
  const router = useRouter()
  const queryClient = useQueryClient()
  const ages = useAgeCategoryOptions(exercise.sectionId)
  const [initial] = React.useState(() => exerciseFormOf(exercise))
  const [form, setForm] = React.useState(initial)
  const [attempted, setAttempted] = React.useState(false)
  const [server, setServer] = React.useState<FieldProblem | null>(null)
  const [busy, setBusy] = React.useState(false)
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const dirty = JSON.stringify(form) !== JSON.stringify(initial)
  const own = exerciseProblems(form, idBase, t)
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: [EXERCISE_QUERY_KEY] })
    await queryClient.invalidateQueries({ queryKey: [EXERCISES_QUERY_KEY] })
  }
  const run = async (write: () => Promise<void>, success: string, failure: string) => {
    setBusy(true)
    try {
      await write()
      flash(success, 'success')
    } catch (error: unknown) {
      const problem = serverProblem(error, idBase, failure)
      if (problem) setServer(problem)
      else if (!surfaceRecordConflict(error, t)) {
        flash(error instanceof Error && error.message ? error.message : failure, 'error')
      }
    } finally {
      setBusy(false)
    }
  }
  const save = async () => {
    setAttempted(true)
    setServer(null)
    if (own.length > 0) {
      focusFirstProblem(own)
      return
    }
    await run(
      async () => {
        await updateExercise(
          exercise.id,
          exerciseInputOf(form),
          exercise.updatedAt,
          t('training.exercises.errors.save'),
        )
        await refresh()
      },
      t('training.exercises.updated'),
      t('training.exercises.errors.save'),
    )
  }
  const remove = async () => {
    const confirmed = await confirm({
      title: t('training.exercises.confirmDelete'),
      text: t('training.exercises.confirmDeleteText'),
      confirmText: t('training.editor.delete'),
      cancelText: t('training.editor.cancel'),
      variant: 'destructive',
    })
    if (!confirmed) return
    await run(
      async () => {
        await deleteExercise(exercise.id, exercise.updatedAt, t('training.exercises.errors.delete'))
        await refresh()
        router.push(EXERCISES_HREF)
      },
      t('training.exercises.deleted'),
      t('training.exercises.errors.delete'),
    )
  }
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
      data-testid="training-exercise-form"
    >
      <ExerciseFields
        idBase={idBase}
        form={form}
        onChange={(next) => {
          setForm(next)
          setServer(null)
        }}
        problems={withServerProblem(own, server, [])}
        attempted={attempted}
        ageOptions={ages.data?.items ?? []}
        disciplineEditable={!exercise.sectionId}
        clubSwitch={exercise.mine || exercise.visibility === 'own' ? 'on' : 'locked'}
        t={t}
      />
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">{t('training.outline.fields.image')}</span>
        {exercise.imageUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={exercise.imageUrl}
              alt={t('training.outline.imageAlt', { name: exercise.name })}
              className="max-h-48 w-full rounded-md border object-contain"
              data-testid="training-exercise-form-image"
            />
            <div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy || dirty}
                onClick={() =>
                  void run(
                    async () => {
                      await removeExerciseImage(exercise.id, exercise.updatedAt, t('training.editor.errors.image'))
                      await refresh()
                    },
                    t('training.editor.imageRemoved'),
                    t('training.editor.errors.image'),
                  )
                }
              >
                {t('training.editor.removeImage')}
              </Button>
            </div>
          </>
        ) : null}
        {dirty ? (
          <p className="text-muted-foreground text-xs">{t('training.editor.imageSaveFirst')}</p>
        ) : (
          <Input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="min-h-11"
            aria-label={t('training.editor.addImage')}
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file) return
              void run(
                async () => {
                  await setExerciseImage(exercise.id, file, exercise.updatedAt, t('training.editor.errors.image'))
                  await refresh()
                },
                t('training.editor.imageAdded'),
                t('training.editor.errors.image'),
              )
            }}
            data-testid="training-exercise-form-image-input"
          />
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" className="min-h-11" disabled={busy || !dirty} data-testid="training-exercise-form-save">
          {t('training.editor.save')}
        </Button>
        <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => void remove()}>
          {t('training.editor.delete')}
        </Button>
      </div>
      {ConfirmDialogElement}
    </form>
  )
}

function ExistingExercise({ id }: { id: string }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const query = useExercise(id)
  if (!query.data && query.isFetching) return <MemberSkeleton shape="fields" label={t('training.exercises.loading')} />
  if (!query.data) {
    return (
      <ErrorMessage
        label={t('training.exercises.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('training.club.actions.retry')}
          </Button>
        }
      />
    )
  }
  if (query.data.status !== 'ok') {
    return (
      <Alert style="light" status="warning" data-testid="training-exercise-missing">
        <p className="max-w-prose">{t('training.errors.exercise_not_found')}</p>
      </Alert>
    )
  }
  const exercise = query.data.exercise
  return (
    <>
      <h1 className="text-xl font-semibold" data-testid="training-exercise-title">
        {exercise.name}
      </h1>
      {exercise.credit ? (
        <p className="text-muted-foreground text-sm">{t('training.exercises.credit', { club: exercise.credit })}</p>
      ) : null}
      {exercise.editable ? (
        <ExerciseEditor key={exercise.updatedAt} exercise={exercise} t={t} />
      ) : (
        <ReadOnlyExercise exercise={exercise} t={t} />
      )}
      <ExerciseSharePanel exercise={exercise} t={t} />
    </>
  )
}

export function ExercisesPage({ id }: { id: string | null }) {
  const t = useClubVocabularyT(useT(), apiCall)
  return (
    <TrainingClubFrame skeleton={id ? 'fields' : 'rows'}>
      {() =>
        id ? (
          <section className="flex flex-col gap-4" aria-label={t('training.exercises.title')}>
            <Link href={EXERCISES_HREF} className="text-primary inline-flex min-h-11 items-center text-sm underline">
              {t('training.exercises.back')}
            </Link>
            <ExistingExercise id={id} />
          </section>
        ) : (
          <ExerciseList />
        )
      }
    </TrainingClubFrame>
  )
}
