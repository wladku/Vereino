'use client'
// `/club/training/plan` — the season plan of a team on the phone (season plan and inspection pack spec phase 2:
// *Season plan week*, *Plan coverage*, *UI/UX* → Plan; #2027): a group picker, then one card per week (its days, the
// theme and goal or "No plan", "2 of 3 outlines"), with "Add week", "Edit" and "Remove" for the writer the club setting
// names and "New outline for this week" (the outline form with the group, the week's theme as topic, its goal and the
// group's age category). The other side reads, under a banner saying who writes the plan. States: loading, error with
// retry, no team, not found, weeks without sessions.
import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FieldErrorMessage,
  MemberNotFound,
  MemberSkeleton,
  Notice,
  RequiredMark,
  RequiredNote,
  StatusTag,
  fieldProblemProps,
  focusFirstProblem,
  problemOf,
  useClubVocabularyT,
  type FieldProblem,
} from '@vereino/ui'
import { PLAN_LIMITS, openingWeek } from '../../lib/plan'
import { OUTLINES_HREF, errorText, outlineHref } from './club-client'
import {
  PLAN_OVERVIEW_HREF,
  PLAN_QUERY_KEY,
  createPlanWeek,
  deletePlanWeek,
  fieldErrorsOf,
  newOutlineForWeekHref,
  planHref,
  updatePlanWeek,
  useSeasonPlan,
  weekLabel,
  type PlanWeekRow,
  type SeasonPlan,
} from './plan-client'
import { TrainingClubFrame } from './TrainingClubFrame'

const selectClass =
  'border-input bg-background focus-visible:ring-ring min-h-11 rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none'

type Translate = ReturnType<typeof useT>

type FormState = { theme: string; goal: string; note: string }

function problemsOf(form: FormState, ids: Record<keyof FormState, string>, t: Translate): FieldProblem[] {
  const problems: FieldProblem[] = []
  const theme = form.theme.trim().length
  if (theme < PLAN_LIMITS.theme.min || theme > PLAN_LIMITS.theme.max) {
    problems.push({ fieldId: ids.theme, message: t('training.plan.problems.theme') })
  }
  if (form.goal.trim().length > PLAN_LIMITS.goal) {
    problems.push({ fieldId: ids.goal, message: t('training.plan.problems.goal') })
  }
  if (form.note.trim().length > PLAN_LIMITS.note) {
    problems.push({ fieldId: ids.note, message: t('training.plan.problems.note') })
  }
  return problems
}

function WeekForm({ week, groupId, onDone }: { week: PlanWeekRow; groupId: string; onDone: () => void }) {
  const t = useT()
  const queryClient = useQueryClient()
  const base = React.useId()
  const ids = { theme: `${base}-theme`, goal: `${base}-goal`, note: `${base}-note` }
  const [form, setForm] = React.useState<FormState>({
    theme: week.plan?.theme ?? '',
    goal: week.plan?.goal ?? '',
    note: week.plan?.note ?? '',
  })
  const [attempted, setAttempted] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [serverProblems, setServerProblems] = React.useState<FieldProblem[]>([])
  const local = attempted ? problemsOf(form, ids, t) : []
  const problems = [...local, ...serverProblems.filter((problem) => !local.some((p) => p.fieldId === problem.fieldId))]
  const set = (key: keyof FormState, value: string) => {
    setForm((current) => ({ ...current, [key]: value }))
    setServerProblems((current) => current.filter((problem) => problem.fieldId !== ids[key]))
  }

  const save = async () => {
    setAttempted(true)
    const found = problemsOf(form, ids, t)
    if (found.length > 0) {
      focusFirstProblem(found)
      return
    }
    setBusy(true)
    const input = { theme: form.theme.trim(), goal: form.goal.trim(), note: form.note.trim() }
    const failure = t('training.plan.errors.save')
    try {
      if (week.plan) await updatePlanWeek(week.plan.id, input, week.plan.updatedAt, failure)
      else await createPlanWeek({ ...input, groupId, weekStart: week.weekStart }, failure)
      flash(t('training.plan.saved'), 'success')
      await queryClient.invalidateQueries({ queryKey: [PLAN_QUERY_KEY] })
      onDone()
    } catch (error: unknown) {
      const fields = fieldErrorsOf(error)
      const named = (['theme', 'goal', 'note'] as const).filter((key) => fields[key])
      if (named.length > 0) {
        const next = named.map((key) => ({ fieldId: ids[key], message: fields[key] }))
        setServerProblems(next)
        focusFirstProblem(next)
      } else if (!surfaceRecordConflict(error, t)) {
        flash(errorText(error, failure), 'error')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
      data-testid="training-plan-form"
    >
      <RequiredNote text={t('foundation.forms.requiredNote')} />
      <ErrorSummary title={t('training.plan.problems.title')} problems={problems} />
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.theme}>
          {t('training.plan.fields.theme')}
          <RequiredMark />
        </Label>
        <Input
          id={ids.theme}
          value={form.theme}
          maxLength={PLAN_LIMITS.theme.max}
          aria-required
          onChange={(event) => {
            set('theme', event.target.value)
          }}
          data-testid="training-plan-theme"
          {...fieldProblemProps(problems, ids.theme)}
        />
        <FieldErrorMessage fieldId={ids.theme} message={problemOf(problems, ids.theme)} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.goal}>{t('training.plan.fields.goal')}</Label>
        <Textarea
          id={ids.goal}
          value={form.goal}
          maxLength={PLAN_LIMITS.goal}
          rows={3}
          onChange={(event) => {
            set('goal', event.target.value)
          }}
          data-testid="training-plan-goal"
          {...fieldProblemProps(problems, ids.goal, `${ids.goal}-help`)}
        />
        <p id={`${ids.goal}-help`} className="text-muted-foreground text-xs">
          {t('training.plan.fields.noNames')}
        </p>
        <FieldErrorMessage fieldId={ids.goal} message={problemOf(problems, ids.goal)} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.note}>{t('training.plan.fields.note')}</Label>
        <Textarea
          id={ids.note}
          value={form.note}
          maxLength={PLAN_LIMITS.note}
          rows={2}
          onChange={(event) => {
            set('note', event.target.value)
          }}
          data-testid="training-plan-note"
          {...fieldProblemProps(problems, ids.note)}
        />
        <FieldErrorMessage fieldId={ids.note} message={problemOf(problems, ids.note)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="min-h-11" disabled={busy} data-testid="training-plan-save">
          {t('training.plan.actions.save')}
        </Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={onDone} disabled={busy}>
          {t('training.plan.actions.cancel')}
        </Button>
      </div>
    </form>
  )
}

function WeekCard({
  week,
  plan,
  current,
}: {
  week: PlanWeekRow
  plan: SeasonPlan & { group: NonNullable<SeasonPlan['group']> }
  current: boolean
}) {
  const t = useT()
  const locale = useLocale()
  const queryClient = useQueryClient()
  const [editing, setEditing] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const label = weekLabel(week.weekStart, week.weekEnd, locale)
  const { counts } = week

  const remove = async () => {
    if (!week.plan) return
    const ok = await confirm({
      title: t('training.plan.remove.title'),
      text: t('training.plan.remove.text', { week: label }),
      confirmText: t('training.plan.actions.remove'),
      variant: 'destructive',
    })
    if (!ok) return
    setBusy(true)
    const failure = t('training.plan.errors.remove')
    try {
      await deletePlanWeek(week.plan.id, week.plan.updatedAt, failure)
      flash(t('training.plan.removed'), 'success')
      await queryClient.invalidateQueries({ queryKey: [PLAN_QUERY_KEY] })
    } catch (error: unknown) {
      if (!surfaceRecordConflict(error, t)) flash(errorText(error, failure), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li
      className={`bg-card flex scroll-mt-28 flex-col gap-2 rounded-lg border p-4 ${current ? 'border-primary' : ''}`}
      data-testid="training-plan-week"
      data-week-start={week.weekStart}
      data-current={current ? 'yes' : 'no'}
      data-planned={week.plan ? 'yes' : 'no'}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">{label}</h2>
          {current ? (
            <StatusTag status="info" data-testid="training-plan-current-week">
              {t('training.plan.currentWeek')}
            </StatusTag>
          ) : null}
        </div>
        {counts.sessions > 0 ? (
          <StatusTag
            status={counts.covered === counts.sessions ? 'success' : 'neutral'}
            data-testid="training-plan-coverage"
          >
            {t('training.plan.coverage', { covered: counts.covered, sessions: counts.sessions })}
          </StatusTag>
        ) : (
          <span className="text-muted-foreground text-sm" data-testid="training-plan-no-sessions">
            {t('training.plan.noSessions')}
          </span>
        )}
      </div>
      {editing ? (
        <WeekForm
          week={week}
          groupId={plan.group.id}
          onDone={() => {
            setEditing(false)
          }}
        />
      ) : week.plan ? (
        <>
          <p className="font-medium" data-testid="training-plan-week-theme">
            {week.plan.theme}
          </p>
          {week.plan.goal ? <p className="text-sm">{week.plan.goal}</p> : null}
          {week.plan.note ? <p className="text-muted-foreground text-sm">{week.plan.note}</p> : null}
          {week.plan.outline ? (
            <Link
              href={outlineHref(week.plan.outline.id)}
              className="text-primary inline-flex min-h-11 items-center underline"
              data-testid="training-plan-week-outline"
            >
              {week.plan.outline.topic}
            </Link>
          ) : null}
        </>
      ) : (
        <p className="text-muted-foreground text-sm" data-testid="training-plan-week-empty">
          {t('training.plan.noPlan')}
        </p>
      )}
      {!editing ? (
        <div className="flex flex-wrap gap-2">
          {plan.canWrite ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setEditing(true)
              }}
              disabled={busy}
              data-testid={week.plan ? 'training-plan-edit' : 'training-plan-add'}
            >
              {t(week.plan ? 'training.plan.actions.edit' : 'training.plan.actions.add')}
            </Button>
          ) : null}
          {plan.canWrite && week.plan ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => void remove()}
              disabled={busy}
              data-testid="training-plan-remove"
            >
              {t('training.plan.actions.remove')}
            </Button>
          ) : null}
          {week.plan ? (
            <Button asChild variant="outline" className="min-h-11">
              <Link
                href={newOutlineForWeekHref({
                  groupId: plan.group.id,
                  topic: week.plan.theme,
                  goal: week.plan.goal,
                  ageCategory: plan.group.ageCategory,
                })}
                data-testid="training-plan-new-outline"
              >
                {t('training.plan.actions.newOutline')}
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}
      {ConfirmDialogElement}
    </li>
  )
}

function Plan() {
  const t = useClubVocabularyT(useT(), apiCall)
  const id = React.useId()
  const router = useRouter()
  const params = useSearchParams()
  const query = useSeasonPlan(params.get('groupId'))
  const plan = query.data?.status === 'ok' ? query.data.data : null
  const listRef = React.useRef<HTMLUListElement>(null)
  // The page opens at the current week once per team (#2035): a save, a removal or a refetch of the same team keeps
  // the scroll position; the focus stays where it is and the jump is instant.
  const openedFor = React.useRef<string | null>(null)
  const groupKey = plan?.group?.id ?? null
  const target = plan ? openingWeek(plan.weeks, plan.currentWeekStart) : null
  React.useEffect(() => {
    if (!groupKey || openedFor.current === groupKey) return
    openedFor.current = groupKey
    if (!target) return
    const card = listRef.current?.querySelector<HTMLElement>(`[data-week-start="${target}"]`)
    card?.scrollIntoView?.({ block: 'start', behavior: 'instant' })
  }, [groupKey, target])

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('training.plan.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('training.plan.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('training.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (!plan) {
    body = (
      <MemberNotFound
        title={t('training.plan.notFoundTitle')}
        message={t('training.plan.notFound')}
        data-testid="training-plan-missing"
      />
    )
  } else if (!plan.group) {
    body = (
      <p className="text-muted-foreground" data-testid="training-plan-no-groups">
        {t('training.plan.noGroups')}
      </p>
    )
  } else {
    const group = plan.group
    body = (
      <>
        {!plan.canWrite ? (
          <Notice data-testid="training-plan-read-only">
            {t(plan.author === 'coordinator' ? 'training.plan.readOnly.coordinator' : 'training.plan.readOnly.coach')}
          </Notice>
        ) : null}
        <ul ref={listRef} className="flex flex-col gap-3" data-testid="training-plan-weeks">
          {plan.weeks.map((week) => (
            <WeekCard
              key={week.weekStart}
              week={week}
              plan={{ ...plan, group }}
              current={week.weekStart === plan.currentWeekStart}
            />
          ))}
        </ul>
      </>
    )
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby={`${id}-heading`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 id={`${id}-heading`} className="text-xl font-semibold">
          {t('training.plan.title')}
        </h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="min-h-11">
            <Link href={PLAN_OVERVIEW_HREF} data-testid="training-plan-overview-link">
              {t('training.plan.overview.title')}
            </Link>
          </Button>
          <Button asChild variant="outline" className="min-h-11">
            <Link href={OUTLINES_HREF}>{t('training.plan.back')}</Link>
          </Button>
        </div>
      </div>
      <p className="text-muted-foreground text-sm">{t('training.plan.intro')}</p>
      {plan?.group ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-group`}>{t('training.plan.group')}</Label>
          <select
            id={`${id}-group`}
            className={selectClass}
            value={plan.group.id}
            onChange={(event) => {
              router.replace(planHref(event.target.value))
            }}
            data-testid="training-plan-group"
          >
            {plan.groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {body}
    </section>
  )
}

export function PlanPage() {
  return <TrainingClubFrame>{() => <Plan />}</TrainingClubFrame>
}
