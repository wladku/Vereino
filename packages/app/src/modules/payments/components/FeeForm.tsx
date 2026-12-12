'use client'
// `/backend/payments/fees/create` and `/backend/payments/fees/[id]/edit` (UX concept README B-20; payments spec
// REQ-011, REQ-018; issue #108): a fee schedule's name, its group **or** activity (the target kind decides which
// select shows, so the form never sends both), the period, the amount in PLN, the payment day 1–28 and the validity.
// A one-off fee for a `camp` activity is a fee with the period "one-off" and the camp as its activity. The period
// "Course" (course fees spec REQ-CF01, J-CF01; #1489) adds the sessions, the due date and the late-join rule; the
// validity is the course's term, and the edit page issues the course's charges ("Issue course charges"). A course is
// paid at once by its due date or, from phase 3 (#1491), in 2–12 instalments (`CoursePaymentEditor`); the edit page
// links to the course overview. "Valid until" is required (and marked so) while the period is "Course" (#1513): the
// period select reports its value to the form host, which rebuilds the fields. A refused instalment plan (the form's
// check or the server's 422 `course_instalments_invalid`) shows each problem at its instalment (#1512).
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { CrudForm, type CrudField, type CrudFormGroup } from '@open-mercato/ui/backend/CrudForm'
import { ErrorMessage, RecordNotFoundState } from '@open-mercato/ui/backend/detail'
import { createCrud, deleteCrud, fetchCrudList, updateCrud } from '@open-mercato/ui/backend/utils/crud'
import { withFlash } from '@open-mercato/ui/backend/utils/flash'
import { createCrudFormError } from '@open-mercato/ui/backend/utils/serverErrors'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import {
  FEE_PERIODS,
  LATE_JOIN_RULES,
  MAX_COURSE_SESSIONS,
  MAX_DUE_DAY,
  MIN_COURSE_SESSIONS,
  MIN_DUE_DAY,
} from '../lib/payments-rules'
import { courseInstalmentsProblemOf, findingsForProblem } from '../lib/course-instalment-findings'
import {
  CoursePaymentEditor,
  coursePaymentFindings,
  coursePaymentOf,
  instalmentFindingMessage,
  instalmentsPayload,
  isCoursePaymentValue,
} from './CoursePaymentEditor'
import { CourseIssuePanel } from './CourseIssuePanel'
import {
  FEES_HREF,
  activityOptions,
  errorMessage,
  fromGrosz,
  groupOptions,
  toGrosz,
  tolerant,
  type FeeRow,
  type Translate,
} from './client-helpers'
import { useClubToday } from '@vereino/ui'
import { errorCodeOf } from '@vereino/core'

const ENTITY_ID = 'payments:fee'

type FeeFormValues = Record<string, unknown> & { updatedAt?: string | null }

type PeriodSelectProps = {
  id: string
  value: unknown
  disabled?: boolean
  setValue: (value: unknown) => void
  onPeriodChange: (period: string) => void
  t: Translate
}

/** The fee period; the host learns the choice, because a course makes "Valid until" required. */
function FeePeriodSelect({ id, value, disabled, setValue, onPeriodChange, t }: PeriodSelectProps) {
  const current = typeof value === 'string' ? value : ''
  return (
    <Select
      value={current}
      onValueChange={(next) => {
        setValue(next)
        onPeriodChange(next)
      }}
      disabled={disabled}
    >
      <SelectTrigger id={id} aria-label={t('payments.fees.fields.period')} aria-required="true">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {FEE_PERIODS.map((period) => (
          <SelectItem key={period} value={period}>
            {t(`payments.fees.period.${period}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function useFeeFields(t: Translate, locale: string, initialPeriod: string | null) {
  // The period the user picked; until then the stored one (the edit page's record loads later) or a monthly fee.
  const [chosen, setPeriod] = React.useState<string | null>(null)
  const isCourse = (chosen ?? initialPeriod ?? 'monthly') === 'course'
  const fields = React.useMemo<CrudField[]>(
    () => [
      { id: 'name', label: t('payments.fees.fields.name'), type: 'text', required: true, maxLength: 200 },
      {
        id: 'targetKind',
        label: t('payments.fees.fields.targetKind'),
        type: 'select',
        required: true,
        options: [
          { value: 'group', label: t('payments.fees.targetKind.group') },
          { value: 'activity', label: t('payments.fees.targetKind.activity') },
        ],
        description: t('payments.fees.fields.targetKind.help'),
        layout: 'half',
      },
      {
        id: 'groupId',
        label: t('payments.fees.fields.group'),
        type: 'select',
        loadOptions: tolerant(groupOptions),
        visibleWhen: { field: 'targetKind', equals: 'group' },
        layout: 'half',
      },
      {
        id: 'activityId',
        label: t('payments.fees.fields.activity'),
        type: 'select',
        loadOptions: tolerant(activityOptions),
        visibleWhen: { field: 'targetKind', equals: 'activity' },
        layout: 'half',
      },
      {
        id: 'period',
        label: t('payments.fees.fields.period'),
        type: 'custom',
        required: true,
        component: ({ id, value, disabled, setValue }) => (
          <FeePeriodSelect
            id={id}
            value={value}
            disabled={disabled}
            setValue={setValue}
            onPeriodChange={setPeriod}
            t={t}
          />
        ),
        layout: 'half',
      },
      {
        id: 'amount',
        label: t('payments.fees.fields.amount'),
        type: 'text',
        required: true,
        description: t('payments.fees.fields.amount.help'),
        layout: 'half',
      },
      {
        id: 'dueDay',
        label: t('payments.fees.fields.dueDay'),
        type: 'number',
        required: true,
        description: t('payments.fees.fields.dueDay.help', { min: MIN_DUE_DAY, max: MAX_DUE_DAY }),
        layout: 'half',
      },
      {
        id: 'sessionCount',
        label: t('payments.fees.fields.sessionCount'),
        type: 'number',
        required: true,
        description: t('payments.fees.fields.sessionCount.help', {
          min: MIN_COURSE_SESSIONS,
          max: MAX_COURSE_SESSIONS,
        }),
        visibleWhen: { field: 'period', equals: 'course' },
        layout: 'half',
      },
      {
        id: 'coursePayment',
        label: t('payments.course.payment.label'),
        type: 'custom',
        rendersOwnError: true,
        visibleWhen: { field: 'period', equals: 'course' },
        component: ({ value, setValue, error, values }) => (
          <CoursePaymentEditor
            value={isCoursePaymentValue(value) ? value : coursePaymentOf({})}
            setValue={setValue}
            price={values?.amount}
            termEnd={values?.validTo}
            error={error}
            t={t}
            locale={locale}
          />
        ),
      },
      {
        id: 'lateJoinRule',
        label: t('payments.fees.fields.lateJoinRule'),
        type: 'select',
        required: true,
        options: LATE_JOIN_RULES.map((rule) => ({ value: rule, label: t(`payments.fees.lateJoinRule.${rule}`) })),
        description: t('payments.fees.fields.lateJoinRule.help'),
        visibleWhen: { field: 'period', equals: 'course' },
        layout: 'half',
      },
      { id: 'validFrom', label: t('payments.fees.fields.validFrom'), type: 'date', required: true, layout: 'half' },
      {
        id: 'validTo',
        label: t('payments.fees.fields.validTo'),
        type: 'date',
        required: isCourse,
        layout: 'half',
        description: t('payments.fees.fields.validTo.help'),
      },
    ],
    [t, locale, isCourse],
  )
  const groups = React.useMemo<CrudFormGroup[]>(
    () => [
      {
        id: 'fee',
        title: t('payments.fees.groups.fee'),
        column: 1,
        fields: [
          'name',
          'targetKind',
          'groupId',
          'activityId',
          'period',
          'amount',
          'dueDay',
          'sessionCount',
          'lateJoinRule',
          'coursePayment',
          'validFrom',
          'validTo',
        ],
      },
    ],
    [t],
  )
  return { fields, groups }
}

function toFormValues(row: FeeRow | null, today: string): FeeFormValues {
  return {
    name: row?.name ?? '',
    targetKind: row?.activityId ? 'activity' : 'group',
    groupId: row?.groupId ?? '',
    activityId: row?.activityId ?? '',
    period: row?.period ?? 'monthly',
    amount: fromGrosz(row?.amount),
    dueDay: row?.dueDay ?? 10,
    validFrom: row?.validFrom ?? today,
    validTo: row?.validTo ?? '',
    sessionCount: row?.sessionCount ?? '',
    coursePayment: coursePaymentOf(row ?? {}),
    lateJoinRule: row?.lateJoinRule ?? 'pro_rata_sessions',
    updatedAt: row?.updatedAt ?? null,
  }
}

/**
 * The request body: the target the kind selects (the other one cleared), the amount in grosz, and the course fields
 * for a course only (an empty due date is the day before the term, set by the server).
 */
function toPayload(values: FeeFormValues, t: Translate, locale: string) {
  const amount = toGrosz(values.amount)
  if (amount === null || amount <= 0) throw new Error(t('payments.fees.errors.amount'))
  const byActivity = values.targetKind === 'activity'
  const id = (value: unknown) => (typeof value === 'string' && value ? value : null)
  const course = values.period === 'course'
  const payment = isCoursePaymentValue(values.coursePayment) ? values.coursePayment : coursePaymentOf({})
  const instalments = course ? instalmentsPayload(payment) : null
  const findings = course ? coursePaymentFindings(payment, values.amount, values.validTo) : []
  if (findings.length) {
    // Every problem shows at its instalment (#1512); the form's message names the first one.
    const message = instalmentFindingMessage(t, findings[0], { price: values.amount, termEnd: values.validTo, locale })
    throw createCrudFormError(message, { coursePayment: message })
  }
  return {
    sessionCount: course && values.sessionCount !== '' ? Number(values.sessionCount) : null,
    dueOn: course && !instalments ? id(payment.dueOn) : null,
    instalments,
    lateJoinRule: course ? (id(values.lateJoinRule) ?? 'pro_rata_sessions') : null,
    name: typeof values.name === 'string' ? values.name.trim() : '',
    groupId: byActivity ? null : id(values.groupId),
    activityId: byActivity ? id(values.activityId) : null,
    period: values.period,
    amount,
    dueDay: Number(values.dueDay),
    validFrom: values.validFrom,
    validTo: typeof values.validTo === 'string' && values.validTo ? values.validTo : null,
  }
}

/**
 * Saves the fee; a 422 `course_instalments_invalid` becomes the instalment editor's error, worded for the problem
 * the server names (#1512), and the editor shows it at the instalment that has it.
 */
async function submitFee(
  values: FeeFormValues,
  t: Translate,
  locale: string,
  save: (body: object) => Promise<unknown>,
) {
  try {
    await save(toPayload(values, t, locale))
  } catch (error) {
    const problem =
      errorCodeOf(error) === 'course_instalments_invalid'
        ? courseInstalmentsProblemOf((error as { problem?: unknown }).problem)
        : null
    if (!problem) throw error
    const payment = isCoursePaymentValue(values.coursePayment) ? values.coursePayment : coursePaymentOf({})
    const [first] = findingsForProblem(coursePaymentFindings(payment, values.amount, values.validTo), problem)
    const message = instalmentFindingMessage(t, first, { price: values.amount, termEnd: values.validTo, locale })
    throw createCrudFormError(message, { coursePayment: message })
  }
}

export function FeeCreateForm() {
  const t = useT()
  const locale = useLocale()
  const today = useClubToday()
  const { fields, groups } = useFeeFields(t, locale, null)
  return (
    <CrudForm<FeeFormValues>
      title={t('payments.fees.create.title')}
      titleHeadingLevel={1}
      backHref={FEES_HREF}
      cancelHref={FEES_HREF}
      entityId={ENTITY_ID}
      fields={fields}
      groups={groups}
      initialValues={toFormValues(null, today)}
      submitLabel={t('payments.common.create')}
      successRedirect={withFlash(FEES_HREF, t('payments.fees.flash.created'), 'success')}
      onSubmit={async (values) => {
        await submitFee(values, t, locale, (body) => createCrud('payments/fees', body))
      }}
    />
  )
}

export function FeeEditForm({ id }: { id: string }) {
  const t = useT()
  const locale = useLocale()
  const today = useClubToday()
  const query = useQuery({
    queryKey: ['payments-fees-record', id],
    queryFn: async () => {
      const data = await fetchCrudList<FeeRow>('payments/fees', { ids: id, pageSize: 1 })
      return data.items[0] ?? null
    },
  })
  const row = query.data ?? null
  const { fields, groups } = useFeeFields(t, locale, row?.period ?? null)

  if (query.isSuccess && !row) {
    return (
      <RecordNotFoundState
        label={t('payments.fees.errors.notFound')}
        backHref={FEES_HREF}
        backLabel={t('payments.fees.actions.back')}
      />
    )
  }
  if (query.error) return <ErrorMessage label={errorMessage(query.error, t('payments.fees.errors.load'))} />

  return (
    <div className="flex flex-col gap-6">
      <CrudForm<FeeFormValues>
        key={row ? (row.updatedAt ?? row.id) : 'loading'}
        title={t('payments.fees.edit.title')}
        titleHeadingLevel={1}
        backHref={FEES_HREF}
        cancelHref={FEES_HREF}
        entityId={ENTITY_ID}
        fields={fields}
        groups={groups}
        isLoading={query.isLoading}
        loadingMessage={t('payments.fees.loading')}
        initialValues={{ ...toFormValues(row, today), id }}
        submitLabel={t('payments.common.save')}
        successRedirect={withFlash(FEES_HREF, t('payments.fees.flash.saved'), 'success')}
        deleteRedirect={withFlash(FEES_HREF, t('payments.fees.flash.deleted'), 'success')}
        onSubmit={async (values) => {
          await submitFee(values, t, locale, (body) => updateCrud('payments/fees', { id, ...body }))
        }}
        onDelete={async () => {
          await deleteCrud('payments/fees', id)
        }}
      />
      {row?.period === 'course' ? <CourseIssuePanel fee={row} /> : null}
    </div>
  )
}
