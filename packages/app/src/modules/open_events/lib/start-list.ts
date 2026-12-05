// The start list of an open event (open tournaments spec M-OE5, REQ-OE12, DD-OE11, Q-OE08; #1114): the accepted entries
// of each category in the order they were accepted, numbered 1…n, and the CSV the organiser downloads (`;` separated,
// a BOM so a spreadsheet reads Polish letters, CRLF line ends, one block per category). Contacts appear only in the
// organiser's export, never publicly. Pure and client-safe.

/** The order of acceptance: the decision time, then the confirmation, the creation and the id (stable). */
export type AcceptedOrder = {
  id: string
  decidedAt: Date | null
  confirmedAt: Date | null
  createdAt: Date
}

const time = (value: Date | null): number => (value ? value.getTime() : Number.POSITIVE_INFINITY)

export function byAcceptance(a: AcceptedOrder, b: AcceptedOrder): number {
  return (
    time(a.decidedAt) - time(b.decidedAt) ||
    time(a.confirmedAt) - time(b.confirmedAt) ||
    a.createdAt.getTime() - b.createdAt.getTime() ||
    a.id.localeCompare(b.id)
  )
}

export type StartListRow = {
  number: number
  kind: 'team' | 'individual'
  teamName: string | null
  clubName: string | null
  playersCount: number | null
  childName: string | null
  birthYear: number | null
  childClubName: string | null
  contactName: string
  contactPhone: string
  feeAmount: number | null
  feeState: string
}

export type StartListCategory = { name: string; kind: 'team' | 'individual'; rows: readonly StartListRow[] }

/** The CSV's texts in the reader's language (headers, "yes" / "no") and the decimal separator of the amounts. */
export type StartListCsvLabels = {
  decimalSeparator: '.' | ','
  yes: string
  no: string
  team: readonly [string, string, string, string, string, string, string, string]
  individual: readonly [string, string, string, string, string, string, string, string]
}

export const CSV_SEPARATOR = ';'

/** The byte order mark the file starts with. */
export const CSV_BOM = '﻿'

/** One field: a formula prefix is neutralised; quoted when it holds the separator, a quote or a line break. */
export function csvField(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[;"\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Minor units as a plain decimal with two places (`15000` → `150.00`, or `150,00`). */
export function minorToDecimal(minor: number, separator: '.' | ','): string {
  const sign = minor < 0 ? '-' : ''
  const absolute = Math.abs(minor)
  return `${sign}${String(Math.floor(absolute / 100))}${separator}${String(absolute % 100).padStart(2, '0')}`
}

const line = (fields: readonly string[]): string => fields.map(csvField).join(CSV_SEPARATOR)

const text = (value: string | number | null): string => (value === null ? '' : String(value))

/**
 * The start list as CSV: per category its name, the header row of its kind and one row per entry, then an empty line.
 * The fee is the amount fixed at acceptance (empty without a fee); "paid" says whether it was recorded as paid.
 */
export function startListCsv(categories: readonly StartListCategory[], labels: StartListCsvLabels): string {
  const lines: string[] = []
  for (const category of categories) {
    lines.push(line([category.name]))
    lines.push(line(category.kind === 'team' ? labels.team : labels.individual))
    for (const row of category.rows) {
      const fee = row.feeAmount === null ? '' : minorToDecimal(row.feeAmount, labels.decimalSeparator)
      const paid = row.feeState === 'paid' ? labels.yes : row.feeAmount ? labels.no : ''
      lines.push(
        line(
          category.kind === 'team'
            ? [
                String(row.number),
                text(row.teamName),
                text(row.clubName),
                text(row.playersCount),
                row.contactName,
                row.contactPhone,
                fee,
                paid,
              ]
            : [
                String(row.number),
                text(row.childName),
                text(row.birthYear),
                text(row.childClubName),
                row.contactName,
                row.contactPhone,
                fee,
                paid,
              ],
        ),
      )
    }
    lines.push('')
  }
  return CSV_BOM + lines.join('\r\n')
}

/** The file name of the download: the event's name made safe, then `start-list.csv`. */
export function startListFileName(eventName: string): string {
  const base = eventName
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .toLowerCase()
    .slice(0, 60)
    .replace(/^-+|-+$/g, '')
  return `${base ? `${base}-` : ''}start-list.csv`
}
