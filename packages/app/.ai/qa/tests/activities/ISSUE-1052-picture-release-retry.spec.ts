import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { call, mercato, OPTIMISTIC_LOCK_HEADER, type Club } from '../_fixtures/club'
import { pictureId, pictureOf, picturePath, pictureScene } from '../_fixtures/pictures'

// Issue #1052 (event photos spec DD-I12, retention rule R25): a deleted picture's bytes are released after the commit,
// and a release that fails leaves the file stored under a picture row that is gone. The daily
// `activities:release-picture-files` job (`activities release-picture-files`) releases such files again until it
// succeeds. Here the release fails for real: a stray second assignment on the stored file makes `releaseScoped` refuse
// (409). After the staff delete the row is gone and the file stays; a run within the hour's grace leaves it, a run while
// the cause remains finds it and fails again, and once the stray assignment is gone the next run releases it. A live
// picture's file is never touched, and a further run finds nothing.
test.describe.configure({ timeout: 360_000 })

const STRAY = { type: 'test:issue-1052', id: 'stray-reference' }

type ReleaseRun = { now: string; found: number; released: number }

function releaseRun(club: Club, now?: Date): ReleaseRun {
  return mercato([
    'activities',
    'release-picture-files',
    '--tenant',
    club.tenant.tenantId,
    '--org',
    club.tenant.organizationId,
    ...(now ? ['--now', now.toISOString()] : []),
  ]) as ReleaseRun
}

async function attachmentOf(club: Club, pictureIdValue: string): Promise<string> {
  return withClient(async (client) => {
    const { rows } = await client.query<{ attachment_id: string }>(
      `select attachment_id from activities_club_event_files where tenant_id = $1 and id = $2`,
      [club.tenant.tenantId, pictureIdValue],
    )
    if (rows.length !== 1) throw new Error(`[test] picture ${pictureIdValue} has no row`)
    return rows[0].attachment_id
  })
}

async function attachmentExists(attachmentId: string): Promise<boolean> {
  return withClient(async (client) => {
    const { rows } = await client.query(`select 1 from attachments where id = $1`, [attachmentId])
    return rows.length === 1
  })
}

/** Adds (or removes) a stray assignment on the stored file, so `releaseScoped` refuses it (409) while it is there. */
async function setStrayAssignment(attachmentId: string, present: boolean): Promise<void> {
  await withClient(async (client) => {
    await client.query(
      present
        ? `update attachments set storage_metadata = jsonb_set(coalesce(storage_metadata, '{}'::jsonb), '{assignments}',
             coalesce(storage_metadata->'assignments', '[]'::jsonb) || jsonb_build_array($2::jsonb)) where id = $1`
        : `update attachments set storage_metadata = jsonb_set(storage_metadata, '{assignments}',
             coalesce((select jsonb_agg(entry) from jsonb_array_elements(storage_metadata->'assignments') entry
                        where entry <> $2::jsonb), '[]'::jsonb)) where id = $1`,
      [attachmentId, JSON.stringify(STRAY)],
    )
  })
}

test('ISSUE-1052 a failed release of a deleted picture is retried by the daily job until the file is released', async ({
  request,
}) => {
  const { club, eventId, coordinator } = await pictureScene(request, 'issue-1052')
  try {
    const kept = await pictureId(request, coordinator, eventId, { description: 'Zostaje' })
    const deleted = await pictureId(request, coordinator, eventId, { description: 'Do usunięcia' })
    const keptFile = await attachmentOf(club, kept)
    const deletedFile = await attachmentOf(club, deleted)
    await setStrayAssignment(deletedFile, true)

    // The staff delete commits; the release after the commit is refused, so the file stays without its picture.
    const removed = await call(request, 'DELETE', picturePath(eventId, deleted), coordinator, {
      headers: { [OPTIMISTIC_LOCK_HEADER]: (await pictureOf(request, coordinator, eventId, deleted)).updatedAt },
    })
    expect(removed.status, JSON.stringify(removed.body)).toBe(200)
    expect(await attachmentExists(deletedFile)).toBe(true)

    // Within the hour's grace nothing is touched.
    expect(releaseRun(club)).toMatchObject({ found: 0, released: 0 })

    // Later, while the cause remains: found, the release fails again, the file stays for the next run.
    const later = new Date(Date.now() + 2 * 60 * 60 * 1000)
    expect(releaseRun(club, later)).toMatchObject({ found: 1, released: 0 })
    expect(await attachmentExists(deletedFile)).toBe(true)

    // The cause is gone: the next run releases the file; the live picture keeps its file.
    await setStrayAssignment(deletedFile, false)
    expect(releaseRun(club, later)).toMatchObject({ found: 1, released: 1 })
    expect(await attachmentExists(deletedFile)).toBe(false)
    expect(await attachmentExists(keptFile)).toBe(true)
    expect(releaseRun(club, later)).toMatchObject({ found: 0, released: 0 })
  } finally {
    await club.cleanup()
  }
})
