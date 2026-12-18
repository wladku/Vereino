'use client'
// The files of a whole outline (training outline attachments spec *UI* → Files section, J-OA02, J-OA03; REQ-OA01,
// REQ-OA02; #1732): a list of PDFs and photos with their kind and size; "Open" shows a photo full screen and opens a
// PDF in the browser's viewer (a new tab); with `editable`, "Attach a PDF or a photo" (camera or file, one per pick,
// at most 5) and "Remove" (confirmed). An upload or a removal changes the outline's version, so both send the lock
// token and are offered only while the outline's form holds no unsaved change (`dirty`). Used on the phone editor, the
// read view (session card, locked outline) and the panel.
import * as React from 'react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { useClubVocabularyT } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { fileSizeParts, OUTLINE_FILE_ACCEPT, OUTLINE_FILE_LIMITS, type OutlineFileView } from '../../lib/files'
import { errorText, removeOutlineFile, uploadOutlineFile } from './club-client'

type FilesOutline = { id: string; updatedAt: string; files: OutlineFileView[] }

function SizeLabel({ size }: { size: number }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const { value, unit } = fileSizeParts(size)
  return <>{t(`training.files.size.${unit}`, { value })}</>
}

function PhotoDialog({ file, onClose }: { file: OutlineFileView; onClose: () => void }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const [missing, setMissing] = React.useState(false)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        className="max-h-[100dvh] max-w-[100vw] overflow-auto sm:max-w-3xl"
        data-testid="training-file-photo"
      >
        <DialogHeader>
          <DialogTitle className="break-all">{file.fileName}</DialogTitle>
          <DialogDescription className="sr-only">{t('training.files.photoDescription')}</DialogDescription>
        </DialogHeader>
        {missing ? (
          <p className="text-sm">{t('training.files.unavailable')}</p>
        ) : (
          // An authenticated route of this module; the platform image optimizer cannot forward the session.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={file.url}
            alt={file.fileName}
            className="h-auto w-full touch-pinch-zoom rounded-md object-contain"
            onError={() => {
              setMissing(true)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

export function OutlineFiles({
  outline,
  editable = false,
  dirty = false,
  onChanged,
}: {
  outline: FilesOutline
  /** Attach and remove are offered (the caller checked the lock and the grants). */
  editable?: boolean
  /** The outline's form holds unsaved changes: an upload would discard them, so it waits for the save. */
  dirty?: boolean
  /** After an upload or a removal: reload the outline (its version changed). */
  onChanged?: () => Promise<void>
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const inputId = React.useId()
  const hintId = `${inputId}-hint`
  const [busy, setBusy] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')
  const [problem, setProblem] = React.useState<string | null>(null)
  const [photo, setPhoto] = React.useState<OutlineFileView | null>(null)
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const files = outline.files
  const full = files.length >= OUTLINE_FILE_LIMITS.count
  if (!editable && files.length === 0) return null

  const run = async (write: () => Promise<void>, success: string, failure: string) => {
    setBusy(true)
    setProblem(null)
    setAnnouncement(t('training.files.working'))
    try {
      await write()
      setAnnouncement(success)
      flash(success, 'success')
      await onChanged?.()
    } catch (error: unknown) {
      setAnnouncement('')
      if (!surfaceRecordConflict(error, t)) {
        const message = errorText(error, failure)
        setProblem(message)
        flash(message, 'error')
      }
    } finally {
      setBusy(false)
    }
  }

  const upload = (file: File) =>
    run(
      async () => {
        await uploadOutlineFile(outline.id, file, outline.updatedAt, t('training.files.errors.upload'))
      },
      t('training.files.added'),
      t('training.files.errors.upload'),
    )

  const remove = async (file: OutlineFileView) => {
    const confirmed = await confirm({
      title: t('training.files.confirmRemove'),
      text: t('training.files.confirmRemoveText', { name: file.fileName }),
      confirmText: t('training.files.remove'),
      cancelText: t('training.editor.cancel'),
      variant: 'destructive',
    })
    if (!confirmed) return
    await run(
      async () => {
        await removeOutlineFile(outline.id, file.attachmentId, outline.updatedAt, t('training.files.errors.remove'))
      },
      t('training.files.removed'),
      t('training.files.errors.remove'),
    )
  }

  const headingId = `${inputId}-heading`
  return (
    <section
      className="flex flex-col gap-2 rounded-md border p-3"
      aria-labelledby={headingId}
      data-testid="training-files"
    >
      <h3 id={headingId} className="font-semibold">
        {t('training.files.title', { count: files.length, max: OUTLINE_FILE_LIMITS.count })}
      </h3>
      {files.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="training-files-empty">
          {t('training.files.empty')}
        </p>
      ) : (
        <ul className="flex flex-col divide-y">
          {files.map((file) => (
            <li
              key={file.attachmentId}
              className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between"
              data-testid="training-file"
              data-kind={file.kind}
            >
              <div className="flex min-w-0 flex-col">
                <span className="text-sm font-medium break-all" data-testid="training-file-name">
                  <span aria-hidden="true">{file.kind === 'pdf' ? '📄 ' : '🖼 '}</span>
                  {file.fileName}
                </span>
                <span className="text-muted-foreground text-xs">
                  {t(file.kind === 'pdf' ? 'training.files.kind.pdf' : 'training.files.kind.photo')} ·{' '}
                  <SizeLabel size={file.size} />
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {file.kind === 'pdf' ? (
                  <Button asChild variant="outline" className="min-h-11">
                    <a
                      href={file.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t('training.files.openPdf', { name: file.fileName })}
                      data-testid="training-file-open"
                    >
                      {t('training.files.open')}
                    </a>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    aria-label={t('training.files.openPhoto', { name: file.fileName })}
                    onClick={() => {
                      setPhoto(file)
                    }}
                    data-testid="training-file-open"
                  >
                    {t('training.files.open')}
                  </Button>
                )}
                {editable ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={busy || dirty}
                    aria-label={t('training.files.removeNamed', { name: file.fileName })}
                    onClick={() => void remove(file)}
                    data-testid="training-file-remove"
                  >
                    {t('training.files.remove')}
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {editable ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={inputId} className="text-sm font-medium">
            {t('training.files.attach')}
          </label>
          <input
            id={inputId}
            type="file"
            accept={OUTLINE_FILE_ACCEPT}
            disabled={busy || dirty || full}
            aria-describedby={hintId}
            className="min-h-11 text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:bg-transparent file:px-3"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void upload(file)
            }}
            data-testid="training-file-input"
          />
          <p id={hintId} className="text-muted-foreground text-xs">
            {full
              ? t('training.files.limitReached', { max: OUTLINE_FILE_LIMITS.count })
              : dirty
                ? t('training.files.saveFirst')
                : t('training.files.hint')}
          </p>
          {problem ? (
            <p className="text-destructive text-sm" role="alert" data-testid="training-file-problem">
              {problem}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {photo ? (
        <PhotoDialog
          file={photo}
          onClose={() => {
            setPhoto(null)
          }}
        />
      ) : null}
      {ConfirmDialogElement}
    </section>
  )
}
