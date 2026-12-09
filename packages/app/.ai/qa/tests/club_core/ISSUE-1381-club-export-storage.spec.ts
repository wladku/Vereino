import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { expect, test, type APIRequestContext } from '@playwright/test'
import JSZip from 'jszip'
import { getAuthToken } from '../_fixtures/auth'
import { APP_ROOT, call, createClub, type Club } from '../_fixtures/club'
import { signInBrowser } from '../_fixtures/club-structure'
import { putSettings } from '../_fixtures/publication'
import { uiText } from '../_fixtures/ui-text'

// ISSUE-1381: the club administrator's export (#676) must be downloadable from the process that serves the app even
// when the export job is taken by a worker process with its own disk (Railway's app and worker services share no
// filesystem). A separate `queue worker` process with another `ATTACHMENTS_STORAGE_ROOT` competes for the export
// queue: whenever it takes the job it hands it on (its storage marker differs from the requester's), so the archive is
// always stored where the app reads it and downloaded through `GET /api/club_core/offboarding/export`. When the
// archive is in a storage the app does not see (simulated by changing the app's storage marker), the banner says so
// and offers no download, the route answers 404 `export_unreachable` and the banner's download shows the error
// instead of saving it as a file. The ready banner shows a small archive's size in KB.
test.describe.configure({ timeout: 600_000 })

const OFFBOARDING = '/api/club_core/offboarding'
const EXPORT = '/api/club_core/offboarding/export'
const QUEUE = 'club_core-club-export'

type OffboardingView = { export: { jobId: string; status: string; bytes: number | null } | null }

function clubCli(args: string[]): number | null {
  return spawnSync('yarn', ['mercato', 'club_core', ...args], {
    cwd: APP_ROOT,
    env: process.env,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 300_000,
  }).status
}

/** The app's private partition root, as the platform's local storage driver resolves it. */
function appPrivateRoot(): string {
  const override = process.env.ATTACHMENTS_PARTITION_PRIVATE_ATTACHMENTS_ROOT?.trim()
  if (override) return path.resolve(override)
  const root = process.env.ATTACHMENTS_STORAGE_ROOT?.trim() || path.join(APP_ROOT, 'storage', 'attachments')
  return path.join(root, 'privateAttachments')
}

/** A worker process for the export queue only, on its own disk (`root`); its output is collected. */
function startForeignWorker(root: string): { child: ChildProcess; output: () => string } {
  let output = ''
  const child = spawn('yarn', ['mercato', 'queue', 'worker', QUEUE], {
    cwd: APP_ROOT,
    env: {
      ...process.env,
      ATTACHMENTS_STORAGE_ROOT: root,
      ATTACHMENTS_PARTITION_PRIVATE_ATTACHMENTS_ROOT: '',
      AUTO_SPAWN_WORKERS: 'false',
      OM_AUTO_SPAWN_WORKERS: 'false',
    },
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  })
  child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')))
  child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString('utf8')))
  return { child, output: () => output }
}

function stopWorker(child: ChildProcess): void {
  if (child.exitCode !== null || child.pid === undefined) return
  try {
    if (process.platform === 'win32') child.kill()
    else process.kill(-child.pid, 'SIGTERM')
  } catch {
    // already gone
  }
}

async function offboarding(request: APIRequestContext, token: string): Promise<OffboardingView> {
  const result = await call<OffboardingView>(request, 'GET', OFFBOARDING, token)
  expect(result.status, JSON.stringify(result.body)).toBe(200)
  return result.body as OffboardingView
}

async function exportAndWait(request: APIRequestContext, token: string): Promise<string> {
  const started = await call<{ jobId: string }>(request, 'POST', EXPORT, token, { data: {} })
  expect(started.status, JSON.stringify(started.body)).toBe(202)
  const jobId = String(started.body?.jobId)
  await expect
    .poll(async () => (await offboarding(request, token)).export, { timeout: 240_000, intervals: [1_000, 2_000] })
    .toMatchObject({ jobId, status: 'completed' })
  return jobId
}

async function expectClubArchive(bytes: Buffer, club: Club): Promise<void> {
  const zip = await JSZip.loadAsync(bytes)
  const manifest = JSON.parse(await (zip.file('manifest.json') as JSZip.JSZipObject).async('string')) as {
    format: string
    club: { organizationId: string }
  }
  expect(manifest.format).toBe('vereino-club-export')
  expect(manifest.club.organizationId).toBe(club.tenant.organizationId)
}

function filesUnder(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })
}

test('ISSUE-1381 the export taken by a worker on another disk is still downloaded through the app', async ({
  page,
  request,
}) => {
  const club = await createClub(request, 'i1381')
  const foreignRoot = test.info().outputPath('foreign-storage')
  fs.mkdirSync(foreignRoot, { recursive: true })
  const marker = path.join(appPrivateRoot(), 'club-exports', 'storage-id')
  let savedMarker: string | null = null
  const worker = startForeignWorker(foreignRoot)
  try {
    const slug = `i1381-${club.tenant.tenantId.slice(0, 8)}`
    const named = await putSettings(request, club.adminToken, { publicSlug: slug })
    expect(named.status, JSON.stringify(named.body)).toBe(200)
    expect(clubCli(['offboard-club', '--slug', slug, '--notice-days', '30'])).toBe(0)

    // The foreign worker is up and polling the export queue before the first export is requested.
    await expect
      .poll(() => (worker.child.exitCode === null ? worker.output() : `exited: ${worker.output()}`), {
        timeout: 180_000,
        intervals: [1_000],
      })
      .toMatch(/Starting/)
    expect(worker.child.exitCode, worker.output()).toBeNull()

    // Three exports while the foreign worker competes for the queue: each ends in the app's storage.
    for (let round = 0; round < 3; round += 1) {
      await exportAndWait(request, club.adminToken)
      const download = (await call(request, 'GET', EXPORT, club.adminToken)).response
      expect(download.status()).toBe(200)
      expect(download.headers()['content-type']).toContain('application/zip')
      await expectClubArchive(await download.body(), club)
    }
    const foreignArchives = filesUnder(path.join(foreignRoot, 'privateAttachments', 'club-exports')).filter((name) =>
      name.endsWith('.zip'),
    )
    expect(foreignArchives, 'the foreign worker never stores an archive').toEqual([])
    // The foreign worker writes its own storage marker the first time it takes a job, and then hands the job on.
    const foreignMarker = path.join(foreignRoot, 'privateAttachments', 'club-exports', 'storage-id')
    const tookJob = fs.existsSync(foreignMarker)
    if (tookJob) expect(fs.readFileSync(foreignMarker, 'utf8')).not.toBe(fs.readFileSync(marker, 'utf8'))
    test.info().annotations.push({
      type: 'foreign worker',
      description: tookJob ? 'took an export and handed it on' : 'took no export in this run',
    })

    // The ready banner names a small archive's size in KB, and its download saves the archive.
    const view = await offboarding(request, club.adminToken)
    expect(view.export?.bytes ?? 0).toBeLessThan(1024 * 1024)
    const password = await signInBrowser(page, request, club, club.adminUserId, club.tenant.email)
    // The browser sign-in ended the administrator's API tokens: a fresh one for the calls below.
    const adminToken = await getAuthToken(request, club.tenant.email, password)
    await page.goto('/backend')
    await page.context().addCookies([{ name: 'locale', value: 'en', url: new URL(page.url()).origin }])
    await page.goto('/backend')
    const status = page.getByTestId('club-core-offboarding-banner-status')
    await expect(status).toContainText(uiText('club_core.offboarding.banner.sizeKb'), { timeout: 30_000 })
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('club-core-offboarding-download').click(),
    ])
    await expectClubArchive(fs.readFileSync(await file.path()), club)

    // A download that fails shows the route's error and saves nothing (here: the stored archive was removed).
    const archive = path.join(
      appPrivateRoot(),
      'club-exports',
      `org_${club.tenant.organizationId.toLowerCase()}`,
      `${String(view.export?.jobId).toLowerCase()}.zip`,
    )
    expect(fs.existsSync(archive), archive).toBe(true)
    fs.rmSync(archive)
    let downloads = 0
    page.on('download', () => (downloads += 1))
    await page.getByTestId('club-core-offboarding-download').click()
    await expect(page.getByText(uiText('club_core.errors.export_not_found')).first()).toBeVisible({ timeout: 15_000 })
    expect(downloads).toBe(0)

    // The archive in a storage the app does not see: the banner says so and offers no download; the route refuses.
    savedMarker = fs.readFileSync(marker, 'utf8')
    fs.writeFileSync(marker, randomUUID())
    await page.reload()
    await expect(status).toContainText(uiText('club_core.offboarding.banner.unreachable'), { timeout: 30_000 })
    await expect(page.getByTestId('club-core-offboarding-download')).toHaveCount(0)
    const refused = await call<{ code?: string }>(request, 'GET', EXPORT, adminToken)
    expect(refused.status, JSON.stringify(refused.body)).toBe(404)
    expect(refused.body?.code).toBe('export_unreachable')
    expect((await offboarding(request, adminToken)).export?.status).toBe('unreachable')

    // A new export runs in the storage the app now sees and is downloadable again.
    await exportAndWait(request, adminToken)
    const again = (await call(request, 'GET', EXPORT, adminToken)).response
    expect(again.status()).toBe(200)
    await expectClubArchive(await again.body(), club)
  } finally {
    stopWorker(worker.child)
    console.log(
      `[ISSUE-1381] foreign worker hand-ons: ${String(worker.output().split('Club export handed on').length - 1)}`,
    )
    if (savedMarker !== null) fs.writeFileSync(marker, savedMarker)
    await club.cleanup()
  }
})
