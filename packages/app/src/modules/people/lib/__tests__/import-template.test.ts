import { describe, expect, it } from '@jest/globals'
import en from '../../i18n/en.json'
import pl from '../../i18n/pl.json'
import { readCsv } from '@vereino/core'
import { checkMapping, suggestMapping } from '../import-mapping'
import { normalizeImportRow, planImport } from '../import-rules'
import {
  IMPORT_TEMPLATE_FIELDS,
  IMPORT_TEMPLATE_FILE_NAME,
  importTemplateCsv,
  importTemplateRows,
  mappingLacksGroup,
} from '../import-template'

const CATALOGS: Record<string, Partial<Record<string, string>>> = { en, pl }

function catalogText(catalog: Partial<Record<string, string>>) {
  return (key: string): string => {
    const value = catalog[key]
    if (value === undefined) throw new Error(`missing catalog key ${key}`)
    return value
  }
}

describe('importTemplateCsv', () => {
  it('writes a byte order mark, `;` cells and CRLF records', () => {
    expect(
      importTemplateCsv([
        ['a', 'b'],
        ['c', ''],
      ]),
    ).toBe('\uFEFFa;b\r\nc;\r\n')
  })

  it('quotes only the cells that hold a delimiter, a quote or a line break', () => {
    expect(importTemplateCsv([['x;y', 'say "hi"', 'one\ntwo', 'two\rlines', 'plain, comma']])).toBe(
      '\uFEFF"x;y";"say ""hi""";"one\ntwo";"two\rlines";plain, comma\r\n',
    )
  })
})

describe('mappingLacksGroup', () => {
  it('is true only while no column is mapped to the group', () => {
    expect(mappingLacksGroup({ 'participant.firstName': 0 })).toBe(true)
    expect(mappingLacksGroup({ group: 0 })).toBe(false)
  })
})

describe('the template file', () => {
  it('has a CSV file name', () => {
    expect(IMPORT_TEMPLATE_FILE_NAME).toMatch(/\.csv$/)
  })

  it.each(Object.keys(CATALOGS))(
    'in %s maps every column, the group included, and imports its example as a new child with a group',
    (locale) => {
      const rows = importTemplateRows(catalogText(CATALOGS[locale]))
      expect(rows[0]).toHaveLength(IMPORT_TEMPLATE_FIELDS.length)
      expect(rows[1][IMPORT_TEMPLATE_FIELDS.indexOf('participant.pesel')]).toBe('')

      const read = readCsv(importTemplateCsv(rows))
      if (!read.ok) throw new Error(read.problem)
      expect(read.sheet.header).toEqual(rows[0])
      expect(read.sheet.rows).toHaveLength(1)

      const mapping = suggestMapping(read.sheet.header)
      expect(mapping).toEqual(Object.fromEntries(IMPORT_TEMPLATE_FIELDS.map((field, index) => [field, index])))
      expect(checkMapping(mapping, read.sheet.header.length)).toEqual({ ok: true })
      expect(mappingLacksGroup(mapping)).toBe(false)

      const options = { header: read.sheet.header, mapping, date1904: false, today: '2026-12-20' as const }
      const row = normalizeImportRow(read.sheet.rows[0], options)
      expect(row.error).toBeNull()
      expect(row.group).toBe(rows[1][IMPORT_TEMPLATE_FIELDS.indexOf('group')])
      expect(row.persons.guardian1?.email).toBe(rows[1][IMPORT_TEMPLATE_FIELDS.indexOf('guardian1.email')])
      expect(row.persons.guardian2?.email).toBe(rows[1][IMPORT_TEMPLATE_FIELDS.indexOf('guardian2.email')])

      const [plan] = planImport([row], { byIdentity: new Map(), persons: new Map() }, new Map(), options)
      expect(plan.classification).toBe('new')
      expect(plan.group).toBe(row.group)
      expect(plan.persons).toHaveLength(3)
    },
  )

  it.each(Object.keys(CATALOGS))(
    'in %s imports a row whose second guardian columns are empty as a child with one guardian, without an error',
    (locale) => {
      const rows = importTemplateRows(catalogText(CATALOGS[locale]))
      const example = rows[1].map((cell, index) => (IMPORT_TEMPLATE_FIELDS[index].startsWith('guardian2.') ? '' : cell))
      const read = readCsv(importTemplateCsv([rows[0], example]))
      if (!read.ok) throw new Error(read.problem)

      const mapping = suggestMapping(read.sheet.header)
      const options = { header: read.sheet.header, mapping, date1904: false, today: '2026-12-20' as const }
      const row = normalizeImportRow(read.sheet.rows[0], options)
      expect(row.error).toBeNull()
      expect(row.persons.guardian1).toBeDefined()
      expect(row.persons.guardian2).toBeUndefined()

      const [plan] = planImport([row], { byIdentity: new Map(), persons: new Map() }, new Map(), options)
      expect(plan.classification).toBe('new')
      expect(plan.persons).toHaveLength(2)
    },
  )
})
