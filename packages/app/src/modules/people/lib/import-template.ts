// The template file of the family import (#1797): a CSV with the headers the column suggestion recognises
// (`import-mapping.ts`), both guardians included, and one fictional example row, so a sheet made from it maps every column, the group
// included, without a manual step. The header texts and the example come from the i18n catalogs (the page builds
// the rows); this file fixes the columns and writes the CSV. Pure.
import type { ImportField } from './import-mapping'

/** The template's columns, in order: the child, the first guardian, the second guardian (#2095), the group. */
export const IMPORT_TEMPLATE_FIELDS: readonly ImportField[] = [
  'participant.firstName',
  'participant.lastName',
  'participant.birthDate',
  'participant.pesel',
  'participant.externalId',
  'guardian1.firstName',
  'guardian1.lastName',
  'guardian1.email',
  'guardian1.phone',
  'guardian2.firstName',
  'guardian2.lastName',
  'guardian2.email',
  'guardian2.phone',
  'group',
]

export const IMPORT_TEMPLATE_FILE_NAME = 'people-import-template.csv'

/** The example row leaves the PESEL empty: any number that passes the checksum may be a real person's. */
const BLANK_EXAMPLE: ReadonlySet<ImportField> = new Set<ImportField>(['participant.pesel'])

/**
 * The header and the example row of the template, their texts read through `text` from the catalog keys
 * `people.imports.template.header.<field>` and `people.imports.template.example.<field>`.
 */
export function importTemplateRows(text: (key: string) => string): string[][] {
  return [
    IMPORT_TEMPLATE_FIELDS.map((field) => text(`people.imports.template.header.${field}`)),
    IMPORT_TEMPLATE_FIELDS.map((field) =>
      BLANK_EXAMPLE.has(field) ? '' : text(`people.imports.template.example.${field}`),
    ),
  ]
}

/** Polish spreadsheet programs split a CSV on `;` (the `,` is their decimal separator); the reader detects either. */
const DELIMITER = ';'

function csvCell(value: string): string {
  return /[;"\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/**
 * The CSV text of the rows: a UTF-8 byte order mark (so a spreadsheet program reads the Polish letters), cells
 * separated by `;` and quoted only when they hold `;`, `"` or a line break, records ended by CRLF.
 */
export function importTemplateCsv(rows: readonly (readonly string[])[]): string {
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(DELIMITER)).join('\r\n')}\r\n`
}

/** True when the mapping puts no column into the group: the upload page then says children can go into groups. */
export function mappingLacksGroup(mapping: Partial<Record<ImportField, number>>): boolean {
  return mapping.group === undefined
}
