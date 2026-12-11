// #1433: the plan of the encryption map sync of existing tenants (what to add, never what to remove).
import { describe, expect, it } from '@jest/globals'
import {
  addedFieldsByEntity,
  declaredTenantMaps,
  fieldsJson,
  isEmptyPlan,
  planMapSync,
  propertyCandidates,
  storedFieldRules,
  type DeclaredMap,
  type StoredMap,
} from '../encryption-map-sync'

const ORG = '0b6f2f4e-2d1c-4c3a-9d7e-1a2b3c4d5e6f'

const declared: DeclaredMap[] = [
  { entityId: 'activities:absence_notice', fields: [{ field: 'note' }, { field: 'close_reason' }] },
  { entityId: 'people:person', fields: [{ field: 'email', hashField: 'email_hash' }, { field: 'phone' }] },
]

function stored(entityId: string, fields: unknown, extra: Partial<StoredMap> = {}): StoredMap {
  return { id: `${entityId}-id`, entityId, organizationId: ORG, fields, isActive: true, ...extra }
}

describe('storedFieldRules', () => {
  it('reads an array or its JSON text and keeps the rules with a field', () => {
    expect(
      storedFieldRules([{ field: ' note ' }, { field: 'email', hashField: 'email_hash' }, { field: '' }, null, 'x']),
    ).toEqual([{ field: 'note' }, { field: 'email', hashField: 'email_hash' }])
    expect(storedFieldRules('[{"field":"note","hashField":""}]')).toEqual([{ field: 'note' }])
    expect(storedFieldRules('not json')).toEqual([])
    expect(storedFieldRules({ field: 'note' })).toEqual([])
    expect(storedFieldRules(null)).toEqual([])
  })
})

describe('declaredTenantMaps', () => {
  it('leaves out system maps and empty maps, merges one entity and sorts', () => {
    expect(
      declaredTenantMaps([
        { entityId: 'people:person', fields: [{ field: 'phone' }] },
        { entityId: 'auth:user', fields: [{ field: 'email' }], keyScope: 'system' },
        { entityId: 'empty:map', fields: [] },
        { entityId: 'activities:absence_notice', fields: [{ field: 'note' }] },
        { entityId: 'people:person', fields: [{ field: 'phone', hashField: 'x' }, { field: 'email' }] },
      ]),
    ).toEqual([
      { entityId: 'activities:absence_notice', fields: [{ field: 'note' }] },
      { entityId: 'people:person', fields: [{ field: 'phone' }, { field: 'email' }] },
    ])
  })
})

describe('planMapSync', () => {
  it('adds a missing map in every scope the tenant keeps maps in', () => {
    const plan = planMapSync(declared, [
      stored('people:person', [{ field: 'email', hashField: 'email_hash' }, { field: 'phone' }]),
      stored('people:person', [{ field: 'email' }, { field: 'phone' }], { id: 'tenant-wide', organizationId: null }),
    ])
    expect(plan.inserts).toEqual([
      { entityId: 'activities:absence_notice', organizationId: null, fields: declared[0].fields },
      { entityId: 'activities:absence_notice', organizationId: ORG, fields: declared[0].fields },
    ])
    expect(plan.appends).toEqual([])
    expect(plan.inactive).toEqual([])
    expect(isEmptyPlan(plan)).toBe(false)
  })

  it('appends only the missing fields to a live map and never removes one', () => {
    const plan = planMapSync(declared, [
      stored('activities:absence_notice', [{ field: 'note' }, { field: 'custom' }]),
      stored('people:person', '[{"field":"email","hashField":"email_hash"},{"field":"phone"}]'),
    ])
    expect(plan.inserts).toEqual([])
    expect(plan.appends).toEqual([
      {
        id: 'activities:absence_notice-id',
        entityId: 'activities:absence_notice',
        organizationId: ORG,
        fields: [{ field: 'close_reason' }],
      },
    ])
  })

  it('reads the fields of every row of a scope and appends to the live one', () => {
    const plan = planMapSync(declared, [
      stored('activities:absence_notice', [{ field: 'note' }], { id: 'off', isActive: false }),
      stored('activities:absence_notice', [], { id: 'live' }),
      stored('people:person', [{ field: 'email' }, { field: 'phone' }]),
    ])
    expect(plan.appends).toEqual([
      { id: 'live', entityId: 'activities:absence_notice', organizationId: ORG, fields: [{ field: 'close_reason' }] },
    ])
  })

  it('leaves a switched-off map as it is', () => {
    const plan = planMapSync(declared, [
      stored('activities:absence_notice', [{ field: 'note' }], { isActive: false }),
      stored('people:person', [{ field: 'email' }, { field: 'phone' }]),
    ])
    expect(isEmptyPlan(plan)).toBe(true)
    expect(plan.inactive).toEqual(['activities:absence_notice'])
  })

  it('adds nothing to a tenant without a live map of its own', () => {
    expect(planMapSync(declared, [])).toEqual({ inserts: [], appends: [], inactive: [] })
    expect(planMapSync(declared, [stored('people:person', [], { isActive: false })])).toEqual({
      inserts: [],
      appends: [],
      inactive: [],
    })
  })
})

describe('addedFieldsByEntity', () => {
  it('collects the added fields per entity once', () => {
    const added = addedFieldsByEntity({
      inserts: [
        { entityId: 'a:b', organizationId: null, fields: [{ field: 'x' }] },
        { entityId: 'a:b', organizationId: ORG, fields: [{ field: 'x' }, { field: 'y', hashField: 'y_hash' }] },
      ],
      appends: [{ id: '1', entityId: 'c:d', organizationId: ORG, fields: [{ field: 'z' }] }],
      inactive: [],
    })
    expect([...added]).toEqual([
      ['a:b', [{ field: 'x' }, { field: 'y', hashField: 'y_hash' }]],
      ['c:d', [{ field: 'z' }]],
    ])
  })
})

describe('fieldsJson and propertyCandidates', () => {
  it('writes rules as the platform does', () => {
    expect(
      fieldsJson([{ field: 'note' }, { field: 'email', hashField: 'email_hash' }, { field: 'x', hashField: null }]),
    ).toBe('[{"field":"note"},{"field":"email","hashField":"email_hash"},{"field":"x"}]')
  })

  it('names the snake_case and camelCase property of a field', () => {
    expect(propertyCandidates('close_reason')).toEqual(['close_reason', 'closeReason'])
    expect(propertyCandidates('note')).toEqual(['note'])
  })
})
