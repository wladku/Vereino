import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import {
  APP_ROOT,
  OPTIMISTIC_LOCK_HEADER,
  calendarDate,
  call,
  createClub,
  createPerson,
  uniqueSuffix,
} from '../_fixtures/club'
import {
  confirmDocument,
  confirmationPrint,
  confirmationRows,
  documentsClubFor,
  draftDocument,
  published,
} from '../_fixtures/club-documents'
import { documentOf, exportPerson, section } from '../_fixtures/data-export'
import { endGuardianship, guardianships } from '../_fixtures/people'
import { publish } from '../_fixtures/publication'

// TEST-PD10 (participation declarations spec REQ-PD12, Q-PD11; #1697): the person data export lists a ward's
// confirmations with the document title and version; a departure keeps them; the erasure of a ward deletes the rows
// whose subject is the ward; the erasure of a guardian keeps the rows the guardian gave for a ward, and the print shows
// "guardian (data deleted)"; a person created by mistake with a confirmation can still be deleted (`hasHistory` is
// false); the club export holds the module's tables and the club deletion leaves no row.
test.describe.configure({ timeout: 600_000 })

type Cli = { exitCode: number | null; output: Record<string, unknown> | null }

function clubCli(args: string[]): Cli {
  const run = spawnSync('yarn', ['mercato', 'club_core', ...args], {
    cwd: APP_ROOT,
    env: { ...process.env, VAULT_ADMIN_TOKEN: process.env.VEREINO_QA_VAULT_ADMIN_TOKEN ?? '' },
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 300_000,
  })
  const output = run.stdout
    .split(/\r?\n/)
    .filter((entry) => entry.trim().startsWith('{'))
    .map((entry) => {
      try {
        return JSON.parse(entry) as Record<string, unknown>
      } catch {
        return null
      }
    })
    .find((entry) => entry !== null && 'status' in entry)
  return { exitCode: run.status, output: output ?? null }
}

async function rowCount(sql: string, params: unknown[]): Promise<number> {
  return withClient(async (client) => Number((await client.query<{ count: string }>(sql, params)).rows[0]?.count ?? 0))
}

async function depart(request: Parameters<typeof call>[0], admin: string, personId: string) {
  const lastDay = calendarDate()
  const preview = await call<{ previewToken?: string }>(request, 'POST', '/api/people/departures/preview', admin, {
    data: { personIds: [personId], lastDay },
  })
  expect(preview.status, JSON.stringify(preview.body)).toBe(200)
  const departed = await call(request, 'POST', '/api/people/departures', admin, {
    data: { personIds: [personId], lastDay, previewToken: preview.body?.previewToken },
  })
  expect(departed.status, JSON.stringify(departed.body)).toBe(200)
}

async function anonymize(request: Parameters<typeof call>[0], admin: string, personId: string, lastName: string) {
  const recorded = await call<{ id?: string }>(request, 'POST', '/api/people/departure-requests', admin, {
    data: { subjectPersonId: personId, requesterKind: 'self', erasure: true, note: 'Pismo' },
  })
  expect(recorded.status, JSON.stringify(recorded.body)).toBe(201)
  const person = await call<{ updatedAt?: string }>(request, 'GET', `/api/people/persons/${personId}`, admin)
  const anonymized = await call(request, 'POST', `/api/people/persons/${personId}/anonymize`, admin, {
    data: { requestId: String(recorded.body?.id), confirmLastName: lastName },
    headers: { [OPTIMISTIC_LOCK_HEADER]: String(person.body?.updatedAt) },
  })
  expect(anonymized.status, JSON.stringify(anonymized.body)).toBe(200)
}

test('TEST-PD10 confirmations in the export, departure, erasure and club deletion', async ({ request }) => {
  const club = await createClub(request, 'test-pd10-erasure')
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-pd10-'))
  let deleted = false
  try {
    const docs = await documentsClubFor(request, club)
    const { admin } = docs
    const id = await draftDocument(request, admin, { scopeKind: 'section', sectionId: docs.section })
    const { versionId } = await published(request, admin, id)
    const g1 = await confirmDocument(request, docs.g1.token, id, versionId, [docs.c1, docs.c2])
    expect(g1.status, JSON.stringify(g1.body)).toBe(201)
    const g2 = await confirmDocument(request, docs.g2.token, id, versionId, [docs.c3])
    expect(g2.status, JSON.stringify(g2.body)).toBe(201)

    // The export of C1 lists the confirmation with the title and version.
    const exported = documentOf(await exportPerson(request, admin, docs.c1))
    expect(section(exported, 'club_documents_confirmations').rows).toEqual([
      expect.objectContaining({
        documentId: id,
        documentTitle: 'Regulamin sekcji Pływanie',
        versionNumber: 1,
        byRole: 'guardian',
        channel: 'app',
      }),
    ])

    // A person created by mistake who has a confirmation can still be deleted.
    const mistaken = await createPerson(request, admin, {
      firstName: 'Błąd',
      lastName: 'Wpisu',
      birthDate: '1990-01-01',
    })
    await withClient((client) =>
      client.query(
        `insert into club_documents_confirmations (tenant_id, organization_id, created_at, document_id, version_id, version_number, body_sha256, subject_person_id, by_person_id, recorded_by_person_id, by_role, channel, confirmed_at, recorded_at, locale)
         select tenant_id, organization_id, now(), document_id, id, number, body_sha256, $2, $2, $2, 'self', 'app', now(), now(), 'pl'
           from club_documents_versions where id = $1`,
        [versionId, mistaken],
      ),
    )
    const mistakenPerson = await call<{ updatedAt?: string }>(request, 'GET', `/api/people/persons/${mistaken}`, admin)
    const removed = await call(request, 'DELETE', `/api/people/persons/${mistaken}`, admin, {
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(mistakenPerson.body?.updatedAt) },
    })
    expect(removed.status, JSON.stringify(removed.body)).toBe(204)

    // C3 leaves: the confirmation stays. Then C3 is erased: it goes.
    for (const link of (await guardianships(request, admin, `wardPersonId=${docs.c3}`)).items) {
      const ended = await endGuardianship(request, admin, link.id, link.updatedAt, calendarDate(-1))
      expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    }
    await depart(request, admin, docs.c3)
    expect(
      await rowCount('select count(*) from club_documents_confirmations where subject_person_id = $1', [docs.c3]),
    ).toBe(1)
    await anonymize(request, admin, docs.c3, 'Mazur')
    expect(
      await rowCount('select count(*) from club_documents_confirmations where subject_person_id = $1', [docs.c3]),
    ).toBe(0)

    // G3 (the second guardian of C1, who has G1 too) confirms for C1 and is erased: the row G3 gave stays, and the print
    // shows the guardian as deleted.
    const g3 = await confirmDocument(request, docs.g3.token, id, versionId, [docs.c1])
    expect(g3.status, JSON.stringify(g3.body)).toBe(201)
    for (const link of (await guardianships(request, admin, `wardPersonId=${docs.c1}`)).items) {
      if (link.guardianPersonId !== docs.g3.personId) continue
      const ended = await endGuardianship(request, admin, link.id, link.updatedAt, calendarDate(-1))
      expect(ended.status, JSON.stringify(ended.body)).toBe(200)
    }
    const closed = await call(request, 'DELETE', `/api/people/persons/${docs.g3.personId}/account`, admin)
    expect(closed.status, JSON.stringify(closed.body)).toBeLessThan(300)
    await depart(request, admin, docs.g3.personId)
    await anonymize(request, admin, docs.g3.personId, 'Kowalski')
    const kept = (await confirmationRows(id)).filter((row) => row.by_person_id === docs.g3.personId)
    expect(kept.map((row) => row.subject_person_id)).toEqual([docs.c1])
    const print = await confirmationPrint(request, admin, kept[0].id)
    expect(print.status, JSON.stringify(print.body)).toBe(200)
    expect(print.body?.confirmer).toEqual({ name: null, erased: true })

    // The club export holds the tables; the deletion leaves no row.
    const slug = `pd10-${uniqueSuffix()}`
    await publish(request, admin, slug, [])
    expect(clubCli(['offboard-club', '--slug', slug]).exitCode).toBe(0)
    const archive = path.join(work, `${slug}.zip`)
    const exportedClub = clubCli(['export-club', '--slug', slug, '--out', archive])
    expect(exportedClub.exitCode, JSON.stringify(exportedClub.output)).toBe(0)
    const zip = await JSZip.loadAsync(fs.readFileSync(archive))
    const entry = zip.file('data/club_documents.json')
    if (!entry) throw new Error('[test] the archive has no data/club_documents.json')
    const tables = JSON.parse(await entry.async('string')) as Record<string, unknown[]>
    expect(tables.club_documents_documents).toHaveLength(1)
    expect(tables.club_documents_versions).toHaveLength(1)
    // C1 and C2 by G1, C1 by the erased G3, and the row of the person deleted by mistake (a soft delete keeps it).
    expect(tables.club_documents_confirmations).toHaveLength(4)
    await withClient((client) =>
      client.query(
        `update club_core_club_settings set offboarding_delete_after = now() - interval '1 minute' where tenant_id = $1`,
        [club.tenant.tenantId],
      ),
    )
    const gone = clubCli(['delete-club', '--slug', slug, '--confirm', slug])
    expect(gone.exitCode, JSON.stringify(gone.output)).toBe(0)
    deleted = true
    for (const table of ['club_documents_documents', 'club_documents_versions', 'club_documents_confirmations']) {
      expect(await rowCount(`select count(*) from ${table} where tenant_id = $1`, [club.tenant.tenantId]), table).toBe(
        0,
      )
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
    if (!deleted) await club.cleanup()
  }
})
