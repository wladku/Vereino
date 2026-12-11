import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { APP_ROOT, birthDateTurning, calendarDate, createClub, createPerson, type Club } from '../_fixtures/club'
import { create as createStructure } from '../_fixtures/club-structure'
import { addMembership, createGroup } from '../_fixtures/groups'

// #1410: an optional module that is not in `DEPARTURE_CONTRIBUTOR_MODULES` takes part in a person's departure by
// registering `people.departure.<module>`. The probe process (`_fixtures/departure-contributor-probe`) registers such a
// contributor (`qa_departure_probe`) and calls the real preview and confirm routes: the probe's item shows in the
// preview after the listed contributors' items (the group membership of `groups`, unchanged), the confirm runs its
// `apply` and then its `afterCommit` with the change it reported, and the listed contributor still ends the membership.
test.describe.configure({ timeout: 420_000 })

const PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'departure-contributor-probe', 'probe.mjs')

type Item = { module: string; kind: string; recordId: string; action: string; until: string | null }
type ProbeResult = {
  preview: { status: number; body: { blocked?: boolean; persons?: Array<{ id: string; ends: Item[] }> } | null }
  depart: { status: number; body: { ended?: number; code?: string | null } | null } | null
  calls: Array<{ name: string; personIds?: string[]; lastDay?: string; undo?: boolean; scoped?: boolean }>
}

function runProbe(input: { token: string; personIds: string[]; lastDay: string }): ProbeResult {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [PROBE, JSON.stringify(input)], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the departure probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return JSON.parse(last) as ProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

async function membershipEnd(club: Club, membershipId: string): Promise<string | null> {
  return withClient(async (client) => {
    const rows = await client.query<{ valid_to: string | null }>(
      `select to_char(valid_to, 'YYYY-MM-DD') as valid_to from groups_memberships where tenant_id = $1 and id = $2`,
      [club.tenant.tenantId, membershipId],
    )
    return rows.rows[0]?.valid_to ?? null
  })
}

test.describe('ISSUE-1410: a departure contributor of an optional module', () => {
  let club: Club

  test.beforeAll(async ({ request }) => {
    test.setTimeout(240_000)
    club = await createClub(request, 'issue-1410')
  })

  test.afterAll(async () => {
    await club.cleanup()
  })

  test('takes part in the preview, the departure and the after-commit step after the listed contributors', async ({
    request,
  }) => {
    const admin = club.adminToken
    const section = await createStructure(request, admin, 'sections', { name: 'Akademia' })
    const group = await createGroup(request, admin, { sectionId: section, name: 'Orliki', kind: 'team' })
    const personId = await createPerson(request, admin, {
      firstName: 'Ola',
      lastName: 'Odchodząca',
      birthDate: birthDateTurning(30),
    })
    const membershipId = await addMembership(request, admin, {
      groupId: group,
      personId,
      role: 'participant',
      validFrom: calendarDate(-30),
    })
    const lastDay = calendarDate(7)

    const result = runProbe({ token: admin, personIds: [personId], lastDay })

    expect(result.preview.status, JSON.stringify(result.preview.body)).toBe(200)
    expect(result.preview.body?.blocked).toBe(false)
    const ends = result.preview.body?.persons?.find((person) => person.id === personId)?.ends ?? []
    const membership = ends.findIndex((item) => item.module === 'groups' && item.recordId === membershipId)
    const probe = ends.findIndex((item) => item.module === 'qa_departure_probe')
    expect(membership, JSON.stringify(ends)).toBeGreaterThanOrEqual(0)
    expect(probe, JSON.stringify(ends)).toBeGreaterThan(membership)
    expect(ends[probe]).toMatchObject({ kind: 'probe_record', action: 'end', until: lastDay })

    expect(result.depart?.status, JSON.stringify(result.depart?.body)).toBe(200)
    expect(result.calls.map((entry) => entry.name)).toEqual(
      expect.arrayContaining(['preview', 'apply', 'afterCommit:1']),
    )
    const names = result.calls.map((entry) => entry.name)
    expect(names.indexOf('apply')).toBeLessThan(names.indexOf('afterCommit:1'))
    expect(result.calls.find((entry) => entry.name === 'apply')).toMatchObject({ personIds: [personId], lastDay })
    expect(result.calls.find((entry) => entry.name === 'afterCommit:1')).toMatchObject({ undo: false, scoped: true })

    // The listed contributor is unchanged: `groups` ended the membership on the last day.
    expect(await membershipEnd(club, membershipId)).toBe(lastDay)
  })
})
