// The fixture import (fixture import spec phase 1, #1853): the club template as CSV or as an XLSX built in the test
// with JSZip (no binary fixture is committed), `POST /api/activities/fixtures/preview` (multipart) and
// `POST /api/activities/fixtures/commit` with the preview hash the page computes (SHA-256 of the `rowNo:stamp` lines of
// the kept rows, DD-FI07).
import { createHash } from 'node:crypto'
import { expect, type APIRequestContext } from '@playwright/test'
import JSZip from 'jszip'
import { listActivities } from './activities'
import { call } from './club'
import type { UploadFile } from './publication'

export const FIXTURE_HEADER = ['Data', 'Godzina', 'Gospodarz', 'Gość', 'Miejsce', 'Kolejka'] as const

/** One template row: date, time, home, away, venue, round (a number is written as a numeric XLSX cell). */
export type FixtureSheetRow = (string | number | null)[]

/** `YYYY-MM-DD` → `dd.mm.yyyy`, the way the league template writes dates. */
export function polishDate(date: string): string {
  const [year, month, day] = date.split('-')
  return `${day}.${month}.${year}`
}

/** Days since 1899-12-30: the Excel serial of a calendar date (1900 epoch). */
export function excelSerial(date: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000)
}

function csvCell(cell: string | number | null): string {
  const text = cell === null ? '' : String(cell)
  return /[",;\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function fixtureCsv(rows: FixtureSheetRow[]): UploadFile {
  const lines = [FIXTURE_HEADER as readonly (string | number | null)[], ...rows].map((row) =>
    row.map(csvCell).join(','),
  )
  return { name: 'terminarz.csv', mimeType: 'text/csv', buffer: Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`, 'utf8') }
}

function columnName(index: number): string {
  return String.fromCharCode(65 + index)
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** A minimal XLSX: header as shared strings, row text as inline strings, numbers (serial dates) as numeric cells. */
export async function fixtureXlsx(rows: FixtureSheetRow[]): Promise<UploadFile> {
  const shared = FIXTURE_HEADER.map((name) => `<si><t>${escapeXml(name)}</t></si>`).join('')
  const headerCells = FIXTURE_HEADER.map((_, index) => `<c r="${columnName(index)}1" t="s"><v>${String(index)}</v></c>`)
  const body = rows
    .map((row, rowIndex) => {
      const r = rowIndex + 2
      const cells = row
        .map((cell, index) => {
          const ref = `${columnName(index)}${String(r)}`
          if (cell === null) return ''
          if (typeof cell === 'number') return `<c r="${ref}"><v>${String(cell)}</v></c>`
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(cell)}</t></is></c>`
        })
        .join('')
      return `<row r="${String(r)}">${cells}</row>`
    })
    .join('')
  const zip = new JSZip()
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
  )
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  )
  zip.file(
    'xl/workbook.xml',
    '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Terminarz" sheetId="1" r:id="rId1"/></sheets></workbook>',
  )
  zip.file(
    'xl/_rels/workbook.xml.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
  )
  zip.file(
    'xl/sharedStrings.xml',
    `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${String(FIXTURE_HEADER.length)}" uniqueCount="${String(FIXTURE_HEADER.length)}">${shared}</sst>`,
  )
  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1">${headerCells.join('')}</row>${body}</sheetData></worksheet>`,
  )
  return {
    name: 'terminarz.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }),
  }
}

export type FixtureRef = { activityId: string; occurrenceId: string; startAt: string; endAt: string; updatedAt: string }

export type FixturePreviewRow = {
  rowNo: number
  fixture: {
    rowNo: number
    date: string
    time: string
    home: string
    away: string
    venue: string | null
    round: string | null
  } | null
  key?: string
  classification: string
  wouldBe?: string
  changes?: string[]
  conflict?: { kind: string; sessions?: unknown[]; blocks?: unknown[]; opening?: unknown[] }
  error?: { code: string; column: string | null }
  existing?: FixtureRef
  possibleMatch?: FixtureRef
  target?: {
    startAt: string
    endAt: string
    placeId: string | null
    venueName: string | null
    isAway: boolean
    opponent: string
    name: string
    description: string | null
  }
  stamp?: string
}

export type FixturePreview = {
  teamNames: string[]
  ourTeam: string | null
  homePlaceId: string | null
  matchMinutes: number
  rows: FixturePreviewRow[]
  notInFile: { occurrenceId: string; activityId: string; startAt: string; name: string }[]
  providerFailed: boolean
  previewHash: string
  counts: Record<string, number>
  error?: string
  code?: string
  field?: string
}

export type FixtureCommitAnswer = {
  created?: number
  adopted?: number
  updated?: number
  moved?: number
  opponentsCreated?: number
  activityIds?: string[]
  error?: string
  code?: string
  conflicts?: { rowNo: number; kind: string }[]
}

/** `POST /api/activities/fixtures/preview`: multipart `file` with the form fields. */
export async function previewFixtures(
  request: APIRequestContext,
  token: string,
  file: UploadFile,
  fields: { groupId: string; ourTeam?: string; homePlaceId?: string; matchMinutes?: number },
): Promise<{ status: number; body: FixturePreview | null }> {
  const multipart: Record<string, string | UploadFile> = { file, groupId: fields.groupId }
  if (fields.ourTeam) multipart.ourTeam = fields.ourTeam
  if (fields.homePlaceId) multipart.homePlaceId = fields.homePlaceId
  if (fields.matchMinutes !== undefined) multipart.matchMinutes = String(fields.matchMinutes)
  const response = await request.fetch('/api/activities/fixtures/preview', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    multipart,
    timeout: 60_000,
  })
  return { status: response.status(), body: (await response.json().catch(() => null)) as FixturePreview | null }
}

/** A preview that must answer 200. */
export async function previewOk(
  request: APIRequestContext,
  token: string,
  file: UploadFile,
  fields: { groupId: string; ourTeam?: string; homePlaceId?: string; matchMinutes?: number },
): Promise<FixturePreview> {
  const result = await previewFixtures(request, token, file, fields)
  expect(result.status, `POST /api/activities/fixtures/preview ${JSON.stringify(result.body)}`).toBe(200)
  if (!result.body) throw new Error('[internal] the preview answered no body')
  return result.body
}

/** The preview hash of the kept rows, computed as the page does. */
export function previewHashOf(rows: readonly FixturePreviewRow[], keep: readonly number[]): string {
  const kept = new Set(keep)
  const text = rows
    .filter((row) => kept.has(row.rowNo) && row.stamp)
    .sort((a, b) => a.rowNo - b.rowNo)
    .map((row) => `${String(row.rowNo)}:${String(row.stamp)}`)
    .join('\n')
  return createHash('sha256').update(text).digest('hex')
}

/** The rows a preview offers to write (they carry a stamp), as the page keeps them by default. */
export const writableRows = (preview: FixturePreview): number[] =>
  preview.rows.filter((row) => row.stamp).map((row) => row.rowNo)

/** `POST /api/activities/fixtures/commit` of a preview, keeping `keep` (default: every writable row). */
export async function commitFixtures(
  request: APIRequestContext,
  token: string,
  groupId: string,
  preview: FixturePreview,
  keep: number[] = writableRows(preview),
) {
  return call<FixtureCommitAnswer>(request, 'POST', '/api/activities/fixtures/commit', token, {
    data: {
      groupId,
      ourTeam: preview.ourTeam,
      homePlaceId: preview.homePlaceId,
      matchMinutes: preview.matchMinutes,
      fixtures: preview.rows.flatMap((row) => (row.fixture ? [row.fixture] : [])),
      keep,
      previewHash: previewHashOf(preview.rows, keep),
    },
  })
}

/** The rows of a preview by their row number. */
export function rowOf(preview: FixturePreview, rowNo: number): FixturePreviewRow {
  const row = preview.rows.find((item) => item.rowNo === rowNo)
  if (!row) throw new Error(`[test] row ${String(rowNo)} is not in the preview: ${JSON.stringify(preview.rows)}`)
  return row
}

/** The live `match` activities of a group. */
export async function matchesOf(request: APIRequestContext, token: string, groupId: string) {
  const list = await listActivities(request, token, `&groupId=${groupId}`)
  expect(list.status).toBe(200)
  return list.items.filter((item) => item.type === 'match')
}
