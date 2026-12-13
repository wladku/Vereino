import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import { isEncryptedPayloadShape } from '@open-mercato/shared/lib/encryption/aes'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { APP_ROOT, createClub } from '../_fixtures/club'
import { getRental } from '../_fixtures/facilities'
import { encryptionKeys } from '../_fixtures/key-store'
import { uniqueAddress } from '../_fixtures/messaging'
import { publicPitch } from '../_fixtures/public-places'
import { firstTuesday, postSeries, readSeries, seriesBody, tuesdays } from '../_fixtures/rental-series'

// #1523: on staging, `encryption-keys verify` found plain values in `facilities_rentals` (4 rows) and
// `facilities_rental_series` (1 row) of a club whose maps were complete. The values had been written while the club's
// maps lacked the season-rental fields (#1243, #1244), and the maps were completed by something other than the sync
// (the platform's `entities seed-encryption`, or its map seeding of a new organization), which adds fields without
// encrypting what they hold. `sync-maps` encrypted only the fields it added itself, so it found nothing to do and the
// plain values stayed. The club here plays that state: a season series whose stored values are put back in plain text
// under complete maps. A plain `sync-maps` still finds nothing (the gap), the pre-deploy step's own sync command
// (`scripts/vereino-predeploy.sh`, `--reencrypt` since #1523) encrypts every plain value, `verify` finds none, the
// staff still read the series and its dates, and a second pre-deploy run finds nothing left.
test.describe.configure({ timeout: 600_000 })

const RENTAL = 'facilities:rental'
const SERIES = 'facilities:rental_series'
const RENTAL_COLUMNS = [
  'renter_display_name',
  'contact_name',
  'contact_phone',
  'contact_email',
  'purpose',
  'notes',
  'billing_name',
  'billing_address',
  'billing_tax_id',
]
const SERIES_COLUMNS = [
  'renter_display_name',
  'contact_name',
  'contact_phone',
  'contact_email',
  'notes',
  'billing_name',
  'billing_address',
  'billing_tax_id',
]

/** The `sync-maps` arguments of the pre-deploy step, aimed at one tenant instead of `--all`. */
function predeploySyncArgs(tenantId: string): string[] {
  const script = fs.readFileSync(path.join(APP_ROOT, '..', '..', 'scripts', 'vereino-predeploy.sh'), 'utf8')
  const line = script.split('\n').find((entry) => entry.startsWith('yarn mercato foundation encryption-keys sync-maps'))
  expect(line, 'the pre-deploy step runs sync-maps').toBeTruthy()
  const args = String(line).trim().split(/\s+/).slice(4)
  expect(args).toContain('--all')
  return args.flatMap((arg) => (arg === '--all' ? ['--tenant', tenantId] : [arg]))
}

/** `table.column` of every stored value of the organization that is no ciphertext. */
async function plainColumns(table: string, columns: string[], organizationId: string): Promise<string[]> {
  return withClient(async (client) => {
    const { rows } = await client.query(
      `select id, ${columns.join(', ')} from ${table} where organization_id = $1 order by id`,
      [organizationId],
    )
    return rows.flatMap((row) =>
      columns
        .filter((column) => row[column] !== null && row[column] !== '' && !isEncryptedPayloadShape(row[column]))
        .map((column) => `${String(row.id)}.${column}`),
    )
  })
}

type Tally = { rows: number; plaintext: number; fails: number }

function verifyCounts(tenantId: string): Record<string, Tally> {
  const verify = encryptionKeys(['verify', '--tenant', tenantId])
  expect(verify.exitCode, `${JSON.stringify(verify.output)} ${verify.stderr.slice(-2000)}`).toBe(0)
  return (verify.output?.tenants as Array<{ entities: Record<string, Tally> }>)[0].entities
}

test('ISSUE-1523 the pre-deploy sync encrypts plain values of season rentals under complete maps', async ({
  request,
}) => {
  const club = await createClub(request, 'issue-1523')
  const tenantId = club.tenant.tenantId
  const organizationId = club.tenant.organizationId
  try {
    const admin = club.adminToken
    const setup = await publicPitch(request, club, `issue-1523-${organizationId.slice(0, 8)}`)
    const billing = {
      billingName: 'Firma Sezonowa sp. z o.o.',
      billingAddress: 'ul. Sportowa 2, 00-002 Warszawa',
      billingTaxId: '1234563218',
      needsInvoice: true,
    }
    const contactEmail = uniqueAddress('renter-1523')
    const created = await postSeries(
      request,
      admin,
      seriesBody(tuesdays(setup.pitch, firstTuesday(22), 4), {
        contactEmail,
        purpose: 'Trening drużyny',
        notes: 'Klucz u portiera',
        ...billing,
      }),
    )
    expect(created.status, JSON.stringify(created.body)).toBe(201)
    const seriesId = String(created.body?.id)
    const rentalIds = (created.body?.rentalIds ?? []).map(String).sort()
    expect(rentalIds).toHaveLength(4)
    // Written today, every value is sealed.
    expect(await plainColumns('facilities_rentals', RENTAL_COLUMNS, organizationId)).toEqual([])
    expect(await plainColumns('facilities_rental_series', SERIES_COLUMNS, organizationId)).toEqual([])

    // The staging state: the series and two of its dates hold their values in plain text, the maps are complete.
    const plainRentals = rentalIds.slice(0, 2)
    await withClient(async (client) => {
      await client.query(
        `update facilities_rental_series
            set renter_display_name = 'FC Example Amateurs', contact_name = 'Jan Kontakt', contact_email = $2,
                billing_name = $3, billing_address = $4, billing_tax_id = $5
          where id = $1`,
        [seriesId, contactEmail, billing.billingName, billing.billingAddress, billing.billingTaxId],
      )
      await client.query(
        `update facilities_rentals
            set contact_phone = '600 000 001', purpose = 'Trening drużyny', billing_name = $2, billing_tax_id = $3
          where id = any($1)`,
        [plainRentals, billing.billingName, billing.billingTaxId],
      )
    })
    const before = verifyCounts(tenantId)
    // The club holds more rentals than the series' dates (`publicPitch` books its own), all sealed.
    expect(before[RENTAL]).toMatchObject({ plaintext: 2, fails: 0 })
    expect(before[SERIES]).toMatchObject({ rows: 1, plaintext: 1, fails: 0 })

    // The gap: the maps are complete, so a plain sync has nothing to add and encrypts nothing.
    const plain = encryptionKeys(['sync-maps', '--tenant', tenantId])
    expect(plain.exitCode, `${JSON.stringify(plain.output)} ${plain.stderr.slice(-2000)}`).toBe(0)
    expect(plain.output).toMatchObject({ status: 'ok', unchanged: 1, tenants: [] })

    // The pre-deploy step's sync shows the repair in a dry run, then encrypts every plain value.
    const args = predeploySyncArgs(tenantId)
    const dryRun = encryptionKeys([...args, '--dry-run'])
    expect(dryRun.exitCode, `${JSON.stringify(dryRun.output)} ${dryRun.stderr.slice(-2000)}`).toBe(0)
    expect(dryRun.output).toMatchObject({
      status: 'ok',
      tenants: [{ tenantId, result: 'would sync', rowsEncrypted: { [RENTAL]: 2, [SERIES]: 1 } }],
    })
    expect(await plainColumns('facilities_rentals', RENTAL_COLUMNS, organizationId)).toHaveLength(8)

    const sync = encryptionKeys(args)
    expect(sync.exitCode, `${JSON.stringify(sync.output)} ${sync.stderr.slice(-2000)}`).toBe(0)
    expect(sync.output).toMatchObject({
      status: 'ok',
      tenants: [
        { tenantId, result: 'synced', mapsAdded: [], fieldsAdded: [], rowsEncrypted: { [RENTAL]: 2, [SERIES]: 1 } },
      ],
    })
    expect(await plainColumns('facilities_rentals', RENTAL_COLUMNS, organizationId)).toEqual([])
    expect(await plainColumns('facilities_rental_series', SERIES_COLUMNS, organizationId)).toEqual([])
    const after = verifyCounts(tenantId)
    expect(after[RENTAL]).toMatchObject({ rows: before[RENTAL].rows, plaintext: 0, fails: 0 })
    expect(after[SERIES]).toMatchObject({ rows: 1, plaintext: 0, fails: 0 })

    // The staff read the same values as before.
    const series = await readSeries(request, admin, seriesId)
    expect(series.status, JSON.stringify(series.body)).toBe(200)
    expect(series.body).toMatchObject({ ...billing, renterDisplayName: 'FC Example Amateurs', contactEmail })
    for (const id of plainRentals) {
      expect(await getRental(request, admin, id)).toMatchObject({
        purpose: 'Trening drużyny',
        contactPhone: '600 000 001',
        billingName: billing.billingName,
        billingTaxId: billing.billingTaxId,
      })
    }

    // Every deploy runs it again: nothing is left to do, and ciphertext is never sealed twice.
    const again = encryptionKeys(args)
    expect(again.exitCode, JSON.stringify(again.output)).toBe(0)
    expect(again.output).toMatchObject({ status: 'ok', unchanged: 1, tenants: [] })
  } finally {
    await club.cleanup()
  }
})
