'use client'
// "From a file" (training outline attachments spec J-OA01, *UI* → "From a file", DD-OA05, DD-OA08; REQ-OA04; #1733):
// links a paper outline in one step — the coach takes a photo (or picks a PDF), may type a topic, an age category and
// a length, and saves; the outline is created with the file in one request. Empty topic → the file's name; the age
// category may stay empty; the length is prefilled with the session's length when the caller knows it (the server
// fills it otherwise). Used in the session's outline card and on the new outline page. States: picking, uploading
// (announced), a refused file or field shown at its field (422), any other failure with the picked file kept for a
// retry.
import * as React from 'react'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import {
  ErrorSummary,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  fieldProblemProps,
  focusFirstProblem,
  problemOf,
  useClubVocabularyT,
  type FieldProblem,
} from '@vereino/ui'
import { OUTLINE_FILE_ACCEPT } from '../../lib/files'
import { OUTLINE_LIMITS } from '../../lib/outline'
import { createOutlineFromFile, errorText, useAgeCategories } from './club-client'

type Field = 'file' | 'topic' | 'duration'

const SERVER_FIELDS: Record<string, Field> = { file: 'file', topic: 'topic', durationMinutes: 'duration' }

export function FromFileSheet({
  target,
  defaultMinutes,
  onCreated,
  onCancel,
}: {
  target: { occurrenceId?: string; activityId?: string }
  /** The session's length, when the caller knows it; otherwise the server fills the length. */
  defaultMinutes?: number
  onCreated: (created: { id: string }) => Promise<void> | void
  onCancel?: () => void
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const idBase = React.useId()
  const ids: Record<Field, string> = {
    file: `${idBase}-file`,
    topic: `${idBase}-topic`,
    duration: `${idBase}-duration`,
  }
  const ages = useAgeCategories()
  const [file, setFile] = React.useState<File | null>(null)
  // A local preview of a picked photo; the object URL is revoked when the pick changes or the sheet closes.
  const preview = React.useMemo(() => (file?.type.startsWith('image/') ? URL.createObjectURL(file) : null), [file])
  const [topic, setTopic] = React.useState('')
  const [ageCategory, setAgeCategory] = React.useState('')
  const [duration, setDuration] = React.useState(defaultMinutes ? String(defaultMinutes) : '')
  const [attempted, setAttempted] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')
  const [serverProblem, setServerProblem] = React.useState<FieldProblem | null>(null)
  const [failure, setFailure] = React.useState<string | null>(null)

  React.useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview)
    },
    [preview],
  )

  const ownProblems = (): FieldProblem[] => {
    const found: FieldProblem[] = []
    if (!file) found.push({ fieldId: ids.file, message: t('training.fromFile.problems.file') })
    const typed = topic.trim().length
    if (typed > 0 && typed < OUTLINE_LIMITS.topic.min) {
      found.push({ fieldId: ids.topic, message: t('training.editor.problems.topic') })
    }
    if (duration.trim()) {
      const minutes = Number.parseInt(duration, 10)
      if (!(minutes >= OUTLINE_LIMITS.duration.min && minutes <= OUTLINE_LIMITS.duration.max)) {
        found.push({ fieldId: ids.duration, message: t('training.editor.problems.duration') })
      }
    }
    return found
  }
  const problems: FieldProblem[] = [...(attempted ? ownProblems() : []), ...(serverProblem ? [serverProblem] : [])]

  const save = async () => {
    const missing = ownProblems()
    setServerProblem(null)
    setFailure(null)
    if (missing.length > 0 || !file) {
      setAttempted(true)
      focusFirstProblem(missing)
      return
    }
    setBusy(true)
    setAnnouncement(t('training.files.working'))
    try {
      const created = await createOutlineFromFile(
        { file, ...target, topic, ageCategory, durationMinutes: duration, language: locale === 'en' ? 'en' : 'pl' },
        t('training.fromFile.errors.save'),
      )
      setAnnouncement(t('training.fromFile.saved'))
      await onCreated(created)
    } catch (error: unknown) {
      setAnnouncement('')
      const message = errorText(error, t('training.fromFile.errors.save'))
      const named = (error as { field?: unknown } | null)?.field
      const field = typeof named === 'string' ? SERVER_FIELDS[named] : undefined
      if (field) {
        const problem = { fieldId: ids[field], message }
        setServerProblem(problem)
        focusFirstProblem([problem])
      } else {
        setFailure(message)
      }
    } finally {
      setBusy(false)
    }
  }

  const fieldError = (field: Field) => (
    <FieldErrorMessage
      fieldId={ids[field]}
      message={problemOf(problems, ids[field])}
      data-testid={`training-from-file-${field}-error`}
    />
  )
  const hintId = `${idBase}-hint`
  const listId = `${idBase}-ages`
  return (
    <form
      className="flex flex-col gap-3 rounded-lg border p-3"
      noValidate
      aria-label={t('training.fromFile.title')}
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
      data-testid="training-from-file-sheet"
    >
      <ErrorSummary
        title={t('foundation.forms.problemsTitle')}
        problems={problems}
        data-testid="training-from-file-problems"
      />
      <RequiredNote text={t('foundation.forms.requiredNote')} />
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.file}>
          {t('training.fromFile.file')}
          <RequiredMark />
        </Label>
        <input
          id={ids.file}
          type="file"
          accept={OUTLINE_FILE_ACCEPT}
          className="file:bg-muted min-h-11 text-sm file:mr-3 file:min-h-11 file:rounded-md file:border-0 file:px-3"
          disabled={busy}
          aria-required
          {...fieldProblemProps(problems, ids.file, hintId)}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null)
            setServerProblem(null)
            setFailure(null)
          }}
          data-testid="training-from-file-input"
        />
        <p id={hintId} className="text-muted-foreground text-xs">
          {t('training.files.hint')}
        </p>
        {fieldError('file')}
        {preview && file ? (
          // A local preview of the picked photo (an object URL, never uploaded until "Save").
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview}
            alt={file.name}
            className="max-h-40 w-full rounded-md border object-contain"
            data-testid="training-from-file-preview"
          />
        ) : null}
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.topic}>{t('training.outline.fields.topic')}</Label>
        <Input
          id={ids.topic}
          className="min-h-11"
          value={topic}
          maxLength={OUTLINE_LIMITS.topic.max}
          placeholder={t('training.fromFile.topicPlaceholder')}
          disabled={busy}
          {...fieldProblemProps(problems, ids.topic)}
          onChange={(event) => {
            setTopic(event.target.value)
          }}
          data-testid="training-from-file-topic"
        />
        {fieldError('topic')}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${idBase}-age`}>{t('training.outline.fields.ageCategory')}</Label>
          <Input
            id={`${idBase}-age`}
            className="min-h-11"
            value={ageCategory}
            maxLength={OUTLINE_LIMITS.ageCategory}
            list={listId}
            disabled={busy}
            onChange={(event) => {
              setAgeCategory(event.target.value)
            }}
            data-testid="training-from-file-age"
          />
          <datalist id={listId}>
            {(ages.data ?? []).map((label) => (
              <option key={label} value={label} />
            ))}
          </datalist>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={ids.duration}>{t('training.outline.fields.duration')}</Label>
          <Input
            id={ids.duration}
            type="number"
            inputMode="numeric"
            className="min-h-11"
            value={duration}
            placeholder={t('training.fromFile.durationPlaceholder')}
            disabled={busy}
            {...fieldProblemProps(problems, ids.duration)}
            onChange={(event) => {
              setDuration(event.target.value)
            }}
            data-testid="training-from-file-duration"
          />
          {fieldError('duration')}
        </div>
      </div>
      {failure ? (
        <p className="text-destructive text-sm" role="alert" data-testid="training-from-file-failure">
          {failure}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" className="min-h-11" disabled={busy} data-testid="training-from-file-save">
          {t(failure ? 'training.fromFile.retry' : 'training.fromFile.save')}
        </Button>
        {onCancel ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={busy}
            onClick={onCancel}
            data-testid="training-from-file-cancel"
          >
            {t('training.editor.cancel')}
          </Button>
        ) : null}
      </div>
      <p className="sr-only" aria-live="polite" data-testid="training-from-file-announcement">
        {announcement}
      </p>
    </form>
  )
}
