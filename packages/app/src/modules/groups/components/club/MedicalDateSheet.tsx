'use client'
// "Medical date" on the phone roster (M-23 squad, D-031 §3; #1548): a coordinator of the player's section enters the
// sports medical certificate "valid until" date in a bottom sheet instead of going to the panel. Over HTTP only
// (`groups` never imports `people`): the sheet reads the player's `medical` block and lock token with
// `GET /api/people/persons/{id}` (the block comes only for a writer — the club administrator, or a coordinator of one of
// the player's sections) and saves with `PUT /api/people/persons/{id}/medical` and the lock token. A player outside the
// caller's sections, or one without the block, reads "not yours" in the sheet; no refusal reaches react-query or the
// platform toast (the reads and the save handle 403 themselves). Without a `medical` consent the field is disabled and
// says so (staff never give that consent, BR-O1); a server refusal such as 409 `medical_consent_missing` shows as text.
// A stale lock closes the sheet through the platform conflict bar. The date is required (#1331 pattern).
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { apiCall, apiCallOrThrow, withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FieldErrorMessage,
  OWN_FORBIDDEN_HEADERS,
  RequiredMark,
  RequiredNote,
  fieldProblemProps,
  focusFirstProblem,
  problemOf,
  type FieldProblem,
  useVocabularyT,
} from '@vereino/ui'
import { OWN_FORBIDDEN_STATE, errorMessage } from '../client-helpers'
import { FormFrame, buttonClass } from '../MembershipDialogs'

/** The `medical` block of the person read, as `people` returns it to a writer. */
type MedicalBlock = { validUntil: string | null; consentInForce: boolean; updatedAt: string | null }

type MedicalLoad = { status: 'ok'; medical: MedicalBlock } | { status: 'not_yours' }

class MedicalLoadError extends Error {}

function medicalBlockOf(value: unknown): MedicalBlock | null {
  const medical = value && typeof value === 'object' ? (value as { medical?: unknown }).medical : null
  if (!medical || typeof medical !== 'object') return null
  const block = medical as { validUntil?: unknown; consentInForce?: unknown; updatedAt?: unknown }
  return {
    validUntil: typeof block.validUntil === 'string' ? block.validUntil : null,
    consentInForce: block.consentInForce === true,
    updatedAt: typeof block.updatedAt === 'string' ? block.updatedAt : null,
  }
}

function usePersonMedical(personId: string) {
  return useQuery({
    queryKey: ['groups-person-medical', personId],
    retry: false,
    gcTime: 0,
    queryFn: async (): Promise<MedicalLoad> => {
      const call = await apiCall<unknown>(`/api/people/persons/${encodeURIComponent(personId)}`, OWN_FORBIDDEN_STATE)
      if (call.status === 403 || call.status === 404) return { status: 'not_yours' }
      if (!call.ok) throw new MedicalLoadError(String(call.status))
      const medical = medicalBlockOf(call.result)
      return medical ? { status: 'ok', medical } : { status: 'not_yours' }
    },
  })
}

export function MedicalDateSheet({
  open,
  onOpenChange,
  personId,
  name,
  onSaved,
  onRefresh,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  personId: string
  name: string
  onSaved: () => void | Promise<void>
  onRefresh: () => void
}) {
  const t = useVocabularyT(useT())
  const ids = React.useId()
  const fieldId = `${ids}-valid-until`
  const hintId = `${fieldId}-hint`
  const load = usePersonMedical(personId)
  const medical = load.data?.status === 'ok' ? load.data.medical : null
  const [date, setDate] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const [submitted, setSubmitted] = React.useState(false)
  const [refusal, setRefusal] = React.useState<string | null>(null)
  const value = date ?? medical?.validUntil ?? ''
  const problems: FieldProblem[] =
    submitted && !value ? [{ fieldId, message: t('groups.club.medical.dateRequired') }] : []
  const writable = medical?.consentInForce === true

  const submit = async () => {
    if (pending || !medical || !writable) return
    setSubmitted(true)
    setRefusal(null)
    if (!value) {
      focusFirstProblem([{ fieldId, message: '' }])
      return
    }
    setPending(true)
    try {
      await withScopedApiRequestHeaders(
        { ...buildOptimisticLockHeader(medical.updatedAt), ...OWN_FORBIDDEN_HEADERS },
        () =>
          apiCallOrThrow(
            `/api/people/persons/${encodeURIComponent(personId)}/medical`,
            {
              method: 'PUT',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ validUntil: value }),
            },
            { errorMessage: t('groups.club.medical.saveError') },
          ),
      )
      onOpenChange(false)
      await onSaved()
    } catch (error: unknown) {
      if (surfaceRecordConflict(error, t, { onRefresh })) {
        onOpenChange(false)
        return
      }
      setRefusal(errorMessage(error, t('groups.club.medical.saveError')))
    } finally {
      setPending(false)
    }
  }

  let body: React.ReactNode
  if (!load.data && load.isFetching) {
    body = (
      <p className="text-muted-foreground text-sm" role="status" data-testid="club-medical-date-loading">
        {t('groups.club.loading')}
      </p>
    )
  } else if (!load.data) {
    body = (
      <div className="flex flex-col items-start gap-2">
        <p className="text-destructive text-sm" role="alert">
          {t('groups.club.medical.loadError')}
        </p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void load.refetch()}>
          {t('groups.club.retry')}
        </Button>
      </div>
    )
  } else if (!medical) {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="club-medical-date-not-yours">
        {t('groups.club.medical.notYours')}
      </p>
    )
  } else {
    body = (
      <form
        className="flex flex-col gap-3"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <ErrorSummary
          title={t('foundation.forms.problemsTitle')}
          problems={problems}
          data-testid="club-medical-date-problems"
        />
        <RequiredNote text={t('foundation.forms.requiredNote')} />
        <div className="flex flex-col gap-1">
          <Label htmlFor={fieldId}>
            {t('groups.club.medical.validUntil')}
            <RequiredMark />
          </Label>
          <Input
            id={fieldId}
            type="date"
            className="min-h-11 sm:w-60"
            required
            aria-required
            value={value}
            disabled={pending || !writable}
            {...fieldProblemProps(problems, fieldId, hintId)}
            data-testid="club-medical-date-input"
            onChange={(event) => {
              setDate(event.target.value)
            }}
          />
          <FieldErrorMessage fieldId={fieldId} message={problemOf(problems, fieldId)} />
          <p id={hintId} className="text-muted-foreground text-xs" data-testid="club-medical-date-hint">
            {writable ? t('groups.club.medical.sheetHint') : t('groups.club.medical.needsConsent')}
          </p>
        </div>
        {refusal ? (
          <p className="text-destructive text-sm" role="alert" data-testid="club-medical-date-refusal">
            {refusal}
          </p>
        ) : null}
      </form>
    )
  }

  const footer = (
    <>
      <Button
        type="button"
        variant="outline"
        className={buttonClass('sheet')}
        disabled={pending}
        onClick={() => {
          onOpenChange(false)
        }}
      >
        {t('groups.common.cancel')}
      </Button>
      {medical ? (
        <Button
          type="button"
          className={buttonClass('sheet')}
          disabled={pending || !writable}
          data-testid="club-medical-date-save"
          onClick={() => {
            void submit()
          }}
        >
          {t('groups.common.save')}
        </Button>
      ) : null}
    </>
  )
  return (
    <FormFrame
      surface="sheet"
      open={open}
      onOpenChange={onOpenChange}
      testId="club-medical-date-sheet"
      title={t('groups.club.medical.sheetTitle', { name })}
      description={t('groups.club.medical.sheetDescription')}
      onSubmitShortcut={() => void submit()}
      footer={footer}
    >
      {body}
    </FormFrame>
  )
}
