// The checked bytes of an outline file upload (training outline attachments spec DD-OA03, DD-OA04; #1732, #1733),
// shared by `POST /api/training/outlines/{id}/files` and `POST /api/training/outlines/from-file`: a PDF up to 10 MB or
// a photo (JPEG, PNG or WebP) up to 5 MB, read from its bytes, never from its name; a photo is re-encoded without its
// metadata (location, camera), and one the stripper cannot read is refused. 422 `outline_file_missing`,
// `outline_file_format_unsupported`, `outline_file_too_large`.
import { storedFileName, stripImageMetadata } from '@vereino/core'
import type { CheckedOutlineFile } from '../commands/files'
import { throwFieldError } from '../commands/shared'
import { checkOutlineFile } from '../lib/files'

export async function checkedOutlineFile(file: FormDataEntryValue | null): Promise<CheckedOutlineFile> {
  if (!file || typeof file === 'string') return throwFieldError('outline_file_missing', 'file')
  const uploaded = Buffer.from(await file.arrayBuffer())
  const checked = checkOutlineFile(uploaded)
  if (!checked.ok) {
    if (checked.problem === 'too_large') return throwFieldError('outline_file_too_large', 'file')
    if (checked.problem === 'empty') return throwFieldError('outline_file_missing', 'file')
    return throwFieldError('outline_file_format_unsupported', 'file')
  }
  let buffer = uploaded
  if (checked.format !== 'pdf') {
    // DD-OA04: a phone photo carries the place it was taken; the stored file never does.
    const stripped = stripImageMetadata(uploaded, checked.format)
    if (!stripped.ok) return throwFieldError('outline_file_format_unsupported', 'file')
    buffer = Buffer.from(stripped.bytes)
  }
  return {
    buffer,
    fileName: storedFileName(file.name, checked.format, checked.kind === 'pdf' ? 'outline' : 'photo'),
    mimeType: checked.mimeType,
    kind: checked.kind,
  }
}
