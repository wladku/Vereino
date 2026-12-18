import { describe, expect, it } from '@jest/globals'
import {
  checkOutlineFile,
  clampFileName,
  fileCountOf,
  fileFits,
  fileKindOf,
  fileSizeParts,
  findFile,
  isFileOnly,
  OUTLINE_FILE_LIMITS,
  outlineFileUrl,
  outlineFileViews,
  readFiles,
  withFile,
  withoutFile,
  type OutlineFileRef,
} from '../files'
import { emptyParts } from '../outline'

const ascii = (text: string) => Array.from(text, (char) => char.charCodeAt(0))
const PDF_HEAD = ascii('%PDF-1.7\n')
const JPEG_HEAD = [0xff, 0xd8, 0xff, 0xe0]

function sized(head: number[], size: number): Uint8Array {
  const bytes = new Uint8Array(size)
  bytes.set(head)
  return bytes
}

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const O = '33333333-3333-4333-8333-333333333333'

const file = (attachmentId: string, kind: 'pdf' | 'photo' = 'pdf'): OutlineFileRef => ({
  attachmentId,
  ownerOutlineId: O,
  kind,
  fileName: kind === 'pdf' ? 'Plan.pdf' : 'IMG_0412.jpg',
  size: 2048,
  addedAt: '2026-12-18T08:00:00.000Z',
})

describe('outline files — checks by bytes', () => {
  it('accepts a PDF up to 10 MB and a photo up to 5 MB', () => {
    expect(checkOutlineFile(sized(PDF_HEAD, OUTLINE_FILE_LIMITS.pdfBytes))).toEqual({
      ok: true,
      format: 'pdf',
      kind: 'pdf',
      mimeType: 'application/pdf',
      size: OUTLINE_FILE_LIMITS.pdfBytes,
    })
    expect(checkOutlineFile(sized(JPEG_HEAD, OUTLINE_FILE_LIMITS.photoBytes))).toMatchObject({
      ok: true,
      format: 'jpeg',
      kind: 'photo',
      mimeType: 'image/jpeg',
    })
  })

  it('refuses a PDF above 10 MB, a photo above 5 MB, an empty and a foreign file', () => {
    expect(checkOutlineFile(sized(PDF_HEAD, OUTLINE_FILE_LIMITS.pdfBytes + 1))).toEqual({
      ok: false,
      problem: 'too_large',
    })
    expect(checkOutlineFile(sized(JPEG_HEAD, OUTLINE_FILE_LIMITS.photoBytes + 1))).toEqual({
      ok: false,
      problem: 'too_large',
    })
    expect(checkOutlineFile(new Uint8Array())).toEqual({ ok: false, problem: 'empty' })
    // An HTML file named `.pdf` is refused: the name is never read.
    expect(checkOutlineFile(Uint8Array.from(ascii('<html><script>')))).toEqual({
      ok: false,
      problem: 'format_unsupported',
    })
  })

  it('maps formats to kinds', () => {
    expect(fileKindOf('pdf')).toBe('pdf')
    expect(fileKindOf('png')).toBe('photo')
    expect(fileKindOf('webp')).toBe('photo')
  })
})

describe('outline files — the list', () => {
  it('reads a valid list and anything else as none', () => {
    expect(readFiles([file(A)])).toEqual([file(A)])
    expect(readFiles(null)).toEqual([])
    expect(readFiles('[]')).toEqual([])
    expect(readFiles([{ attachmentId: 'x' }])).toEqual([])
    expect(readFiles([file(A), file(B), file(A), file(B), file(A), file(B)])).toEqual([])
  })

  it('counts a stored list, also one read as JSON text', () => {
    expect(fileCountOf([file(A), file(B)])).toBe(2)
    expect(fileCountOf(JSON.stringify([file(A)]))).toBe(1)
    expect(fileCountOf('not json')).toBe(0)
    expect(fileCountOf(undefined)).toBe(0)
  })

  it('allows at most 5 files', () => {
    const four = [file(A), file(B), file(A), file(B)]
    expect(fileFits(four)).toBe(true)
    expect(fileFits(withFile(four, file(A)))).toBe(false)
  })

  it('adds, finds and removes a file', () => {
    const list = withFile([file(A)], file(B, 'photo'))
    expect(list.map((item) => item.attachmentId)).toEqual([A, B])
    expect(findFile(list, B)?.kind).toBe('photo')
    expect(findFile(list, O)).toBeNull()
    expect(withoutFile(list, A)).toEqual([file(B, 'photo')])
  })

  it('derives a file-only outline', () => {
    expect(isFileOnly(emptyParts(), [file(A)])).toBe(true)
    expect(isFileOnly(emptyParts(), [])).toBe(false)
    const typed = emptyParts()
    typed.cool_down = [{ name: 'Stretch', minutes: 5, organisation: '', coachingPoints: '', image: null }]
    expect(isFileOnly(typed, [file(A)])).toBe(false)
  })

  it('cuts a long name and keeps its extension', () => {
    expect(clampFileName('Plan.pdf')).toBe('Plan.pdf')
    const long = `${'a'.repeat(250)}.pdf`
    expect(clampFileName(long)).toHaveLength(OUTLINE_FILE_LIMITS.fileName)
    expect(clampFileName(long).endsWith('.pdf')).toBe(true)
    // No extension, or one too long to be an extension: a plain cut.
    expect(clampFileName('b'.repeat(250))).toBe('b'.repeat(OUTLINE_FILE_LIMITS.fileName))
    expect(clampFileName(`x.${'c'.repeat(250)}`)).toHaveLength(OUTLINE_FILE_LIMITS.fileName)
  })
})

describe('outline files — views', () => {
  it('builds the authenticated route and the client view', () => {
    expect(outlineFileUrl(O, A)).toBe(`/api/training/outlines/${O}/files/${A}`)
    expect(outlineFileViews(O, [file(A)])).toEqual([
      { attachmentId: A, kind: 'pdf', fileName: 'Plan.pdf', size: 2048, url: `/api/training/outlines/${O}/files/${A}` },
    ])
  })

  it('formats a size', () => {
    expect(fileSizeParts(512)).toEqual({ value: '512', unit: 'B' })
    expect(fileSizeParts(1536)).toEqual({ value: '2', unit: 'KB' })
    expect(fileSizeParts(2.4 * 1024 * 1024)).toEqual({ value: '2.4', unit: 'MB' })
  })
})
