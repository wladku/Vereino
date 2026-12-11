import { expect, test } from '@playwright/test'
import { decryptWithAesGcm, isEncryptedPayloadShape } from '@open-mercato/shared/lib/encryption/aes'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays, weekdayOf } from '../_fixtures/activities'
import { createNotice, readNotice, storedNote } from '../_fixtures/absence-notices'
import { familyFor, weeklySeries } from '../_fixtures/attendance'
import { calendarDate, createClub } from '../_fixtures/club'
import { HAS_VAULT, encryptionKeys, storedKey } from '../_fixtures/key-store'

// #1433: a map a module declares after a club was created never reached that club, so the club wrote the new columns
// in plain text. The club here plays an older club: its `activities:absence_notice` map is gone and its
// `activities:substitution_entry` map lacks the `reason` field. A guardian's note is then stored readable (the bug).
// `foundation encryption-keys sync-maps` (the pre-deploy step) shows the gap in a dry run without writing, then adds the
// map and the field and encrypts the note already stored; the guardian still reads the note, `verify` finds no plain
// text, and a second run finds nothing to add — every declared map is in the club.
test.describe.configure({ timeout: 600_000 })

const NOTICE = 'activities:absence_notice'
const SUBSTITUTION = 'activities:substitution_entry'

async function liveMaps(tenantId: string): Promise<Map<string, string[]>> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ entity_id: string; fields_json: Array<{ field: string }> }>(
      `select entity_id, fields_json from encryption_maps
        where tenant_id = $1 and deleted_at is null and is_active = true and entity_id = any($2)`,
      [tenantId, [NOTICE, SUBSTITUTION]],
    )
    return new Map(rows.map((row) => [row.entity_id, row.fields_json.map((rule) => rule.field).sort()]))
  })
}

test('ISSUE-1433 sync-maps gives an existing club the maps declared after it was created and encrypts its stored values', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1433')
  const tenantId = club.tenant.tenantId
  try {
    // The club as one created before the notice map existed and before `reason` was declared.
    await withClient(async (client) => {
      await client.query(
        `update encryption_maps set deleted_at = now() where tenant_id = $1 and entity_id = $2 and deleted_at is null`,
        [tenantId, NOTICE],
      )
      await client.query(
        `update encryption_maps set fields_json = '[]'::jsonb where tenant_id = $1 and entity_id = $2 and deleted_at is null`,
        [tenantId, SUBSTITUTION],
      )
    })
    expect((await liveMaps(tenantId)).get(NOTICE)).toBeUndefined()

    const family = await familyFor(request, club)
    const today = calendarDate()
    await weeklySeries(request, club, family.academyCoordinator.token, {
      groupId: family.zaki,
      placeId: family.pitch,
      name: 'Trening 1433',
      type: 'training',
      weekday: weekdayOf(addDays(today, 2)),
      start: '17:00',
      end: '18:30',
    })
    const note = 'Angina, lekarz zalecił tydzień w domu'
    const created = await createNotice(request, family.guardian.token, {
      personId: family.elder.personId,
      kind: 'range',
      startsOn: addDays(today, 1),
      endsOn: addDays(today, 8),
      category: 'illness',
      note,
    })
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const id = String(created.body?.id)
    // The bug: without the map the note is stored as typed.
    expect(await storedNote(tenantId, id)).toBe(note)

    const dryRun = encryptionKeys(['sync-maps', '--tenant', tenantId, '--dry-run'])
    expect(dryRun.exitCode, `${JSON.stringify(dryRun.output)} ${dryRun.stderr.slice(-2000)}`).toBe(0)
    // The club keeps maps in two scopes (tenant-wide and its organization): the sync completes each.
    type TenantRow = { result: string; mapsAdded: Array<{ entityId: string }>; fieldsAdded: string[] }
    const planned = (dryRun.output?.tenants as TenantRow[] | undefined) ?? []
    expect(dryRun.output).toMatchObject({
      status: 'ok',
      dryRun: true,
      unchanged: 0,
      tenants: [{ tenantId, result: 'would sync', rowsEncrypted: { [NOTICE]: 1 } }],
    })
    expect(new Set(planned[0].mapsAdded.map((map) => map.entityId))).toEqual(new Set([NOTICE]))
    expect(new Set(planned[0].fieldsAdded)).toEqual(new Set([`${SUBSTITUTION}.reason`]))
    expect(await storedNote(tenantId, id)).toBe(note)
    expect((await liveMaps(tenantId)).get(NOTICE)).toBeUndefined()

    const sync = encryptionKeys(['sync-maps', '--tenant', tenantId])
    expect(sync.exitCode, `${JSON.stringify(sync.output)} ${sync.stderr.slice(-2000)}`).toBe(0)
    expect(sync.output).toMatchObject({
      status: 'ok',
      dryRun: false,
      tenants: [{ tenantId, result: 'synced', rowsEncrypted: { [NOTICE]: 1 } }],
    })
    const maps = await liveMaps(tenantId)
    expect(maps.get(NOTICE)).toEqual(['close_reason', 'note'])
    expect(maps.get(SUBSTITUTION)).toEqual(['reason'])

    const sealed = String(await storedNote(tenantId, id))
    expect(sealed).not.toContain(note)
    expect(isEncryptedPayloadShape(sealed)).toBe(true)
    if (HAS_VAULT) expect(decryptWithAesGcm(sealed, String(await storedKey(tenantId)))).toBe(note)
    const read = await readNotice(request, family.guardian.token, id)
    expect(read.status, JSON.stringify(read.body)).toBe(200)
    expect(read.body).toMatchObject({ note, hasNote: true })

    const verify = encryptionKeys(['verify', '--tenant', tenantId])
    expect(verify.exitCode, JSON.stringify(verify.output)).toBe(0)
    const entities = (verify.output?.tenants as Array<{ entities: Record<string, Record<string, number>> }>)[0].entities
    expect(entities[NOTICE]).toMatchObject({ rows: 1, plaintext: 0, fails: 0 })

    // Idempotent: the club now holds every declared map with every declared field.
    const again = encryptionKeys(['sync-maps', '--tenant', tenantId])
    expect(again.exitCode, JSON.stringify(again.output)).toBe(0)
    expect(again.output).toMatchObject({ status: 'ok', unchanged: 1, tenants: [] })

    const usage = encryptionKeys(['sync-maps', '--all', '--reencrypt', '--club'])
    expect(usage.exitCode).not.toBe(0)
    expect(usage.stderr).toContain('Usage: mercato foundation encryption-keys')
  } finally {
    await club.cleanup()
  }
})
