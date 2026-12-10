// The club administrator's own export during the notice period (many clubs spec phase 4, REQ-M06, *UI and Interaction
// Contracts* banner row; E22-S06b, #676). Pure: the platform progress job is the export's only state (no table of its
// own), so this file names the job type, the queue, where the finished archive lives in the private storage partition,
// and turns the club's notice dates and its export jobs into what the banner and the routes answer.
import { offboardingState } from './club-offboarding'

/** The `progress_jobs.job_type` of an administrator's export. */
export const CLUB_EXPORT_JOB_TYPE = 'club_core.clubs.export'
/** The queue of the `club_core:club-export` worker. */
export const CLUB_EXPORT_QUEUE = 'club_core-club-export'
/** The attachments partition the archive is stored in: private, never served by a public URL. */
export const CLUB_EXPORT_PARTITION = 'privateAttachments'
/**
 * The storage identity marker in the partition (#1381): one random id per storage. A process reads it (writing it when
 * it is missing) to tell whether it sees the same files as the process that stored an archive: two services on
 * separate disks (Railway's app and worker) see two different ids, services sharing a volume or a bucket see one.
 */
export const CLUB_EXPORT_STORAGE_ID_PATH = 'club-exports/storage-id'
/** How many times a process whose storage differs from the requester's hands an export on before giving up. */
export const CLUB_EXPORT_HAND_ON_LIMIT = 20
/** The delay before a handed-on export is taken again. */
export const CLUB_EXPORT_HAND_ON_DELAY_MS = 2_000
/** The job's error code when no process sharing the requester's storage took the export. */
export const CLUB_EXPORT_NOT_SHARED_CODE = 'club_core.export.storage_not_shared'

/** `unreachable`: completed, but the archive is in a storage the reading process does not see (#1381). */
export type ClubExportStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled' | 'unreachable'

/** The part of a platform `ProgressJob` the export reads. */
export type ClubExportJobLike = {
  id: string
  status: string
  createdAt: Date
  finishedAt?: Date | null
  organizationId?: string | null
  resultSummary?: Record<string, unknown> | null
}

/** The latest export as the banner shows it. */
export type ClubExportView = {
  jobId: string
  status: ClubExportStatus
  requestedAt: string
  finishedAt: string | null
  /** The archive's size once the export completed. */
  bytes: number | null
}

export type OffboardingView = {
  noticeAt: string | null
  deleteAfter: string | null
  /** True while a notice is recorded: the administrator may start an export (and download a finished one). */
  exportAvailable: boolean
  export: ClubExportView | null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STATUSES: readonly string[] = ['pending', 'running', 'completed', 'failed', 'cancelled']
const ACTIVE: readonly string[] = ['pending', 'running']

/** The archive's path in the private partition: one file per job, under the club's organization. */
export function clubExportStoragePath(organizationId: string, jobId: string): string {
  if (!UUID.test(organizationId) || !UUID.test(jobId)) throw new Error('[internal] club export path needs two uuids')
  return `club-exports/org_${organizationId.toLowerCase()}/${jobId.toLowerCase()}.zip`
}

/** Where a job's archive is (or would be) stored; null for a job without a club organization. */
export function storagePathOf(job: Pick<ClubExportJobLike, 'id' | 'organizationId'>): string | null {
  return job.organizationId && UUID.test(job.organizationId) && UUID.test(job.id)
    ? clubExportStoragePath(job.organizationId, job.id)
    : null
}

/** The download's file name: the club's slug (or `club`) and the day of the export, e.g. `orlik-export-2026-12-01.zip`. */
export function clubExportFileName(slug: string | null | undefined, finishedAt: Date): string {
  const safe = (slug ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '')
  return `${safe || 'club'}-export-${finishedAt.toISOString().slice(0, 10)}.zip`
}

export function isActiveExport(job: Pick<ClubExportJobLike, 'status'>): boolean {
  return ACTIVE.includes(job.status)
}

function statusOf(value: string): ClubExportStatus {
  return STATUSES.includes(value) ? (value as ClubExportStatus) : 'failed'
}

/** The storage marker's id from its file content, or null for anything but one uuid. */
export function parseStorageId(text: string): string | null {
  const value = text.trim().toLowerCase()
  return UUID.test(value) ? value : null
}

/** The storage id the export recorded when it stored the archive; null for an export made before #1381. */
export function archiveStorageId(job: Pick<ClubExportJobLike, 'resultSummary'>): string | null {
  const value = job.resultSummary?.storageId
  return typeof value === 'string' ? parseStorageId(value) : null
}

/**
 * Whether a process whose storage marker is `storageId` can read the job's archive. Unknown on either side (an older
 * export, a storage whose marker could not be read) counts as reachable: the read itself then decides.
 */
export function isArchiveReachable(job: Pick<ClubExportJobLike, 'resultSummary'>, storageId: string | null): boolean {
  const stored = archiveStorageId(job)
  return stored === null || storageId === null || stored === storageId
}

export function exportView(job: ClubExportJobLike, storageId: string | null = null): ClubExportView {
  const bytes = job.resultSummary?.bytes
  const status = statusOf(job.status)
  return {
    jobId: job.id,
    status: status === 'completed' && !isArchiveReachable(job, storageId) ? 'unreachable' : status,
    requestedAt: job.createdAt.toISOString(),
    finishedAt: job.finishedAt ? job.finishedAt.toISOString() : null,
    bytes: typeof bytes === 'number' ? bytes : null,
  }
}

/** Newest first, by creation time. */
function newestFirst(jobs: readonly ClubExportJobLike[]): ClubExportJobLike[] {
  return [...jobs].sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
}

/** What `GET /api/club_core/offboarding` answers for the club's notice dates and its export jobs. */
export function offboardingView(
  club: { noticeAt: Date | null | undefined; deleteAfter: Date | null | undefined },
  jobs: readonly ClubExportJobLike[],
  now: Date,
  storageId: string | null = null,
): OffboardingView {
  const state = offboardingState(club.deleteAfter, now)
  const latest = newestFirst(jobs).at(0)
  return {
    noticeAt: club.noticeAt ? club.noticeAt.toISOString() : null,
    deleteAfter: club.deleteAfter ? club.deleteAfter.toISOString() : null,
    exportAvailable: state.state !== 'active',
    export: latest ? exportView(latest, storageId) : null,
  }
}

export type ClubExportDownload =
  | { kind: 'running' }
  | { kind: 'none' }
  | { kind: 'unreachable' }
  | { kind: 'ready'; job: ClubExportJobLike; storagePath: string }

/**
 * Which archive the download serves: none while an export runs (`export_running`), otherwise the newest completed
 * export with a stored archive, or nothing; `unreachable` when that archive is in a storage the reading process (its
 * marker `storageId`) does not see.
 */
export function clubExportDownload(
  jobs: readonly ClubExportJobLike[],
  storageId: string | null = null,
): ClubExportDownload {
  const sorted = newestFirst(jobs)
  if (sorted.some(isActiveExport)) return { kind: 'running' }
  for (const job of sorted) {
    const storagePath = job.status === 'completed' ? storagePathOf(job) : null
    if (!storagePath) continue
    return isArchiveReachable(job, storageId) ? { kind: 'ready', job, storagePath } : { kind: 'unreachable' }
  }
  return { kind: 'none' }
}

/** What the queue payload says about where the export must run: the requester's storage and the hand-ons so far. */
export type ClubExportPlacementInput = { storageId?: string | null; attempt?: number | null }
export type ClubExportPlacement = 'run' | 'hand_on' | 'give_up'

/**
 * Whether a process whose storage marker is `ownStorageId` runs the export (#1381): yes when the payload names no
 * storage (an export queued before #1381) or the same one; otherwise it hands the job on to the queue, where a process
 * sharing the requester's storage may take it, until `CLUB_EXPORT_HAND_ON_LIMIT` hand-ons, then gives up.
 */
export function clubExportPlacement(payload: ClubExportPlacementInput, ownStorageId: string): ClubExportPlacement {
  const wanted = typeof payload.storageId === 'string' ? parseStorageId(payload.storageId) : null
  if (wanted === null || wanted === ownStorageId) return 'run'
  return (payload.attempt ?? 0) < CLUB_EXPORT_HAND_ON_LIMIT ? 'hand_on' : 'give_up'
}

/** The archive size the banner shows: whole kilobytes below one megabyte (at least 1 KB for a non-empty file), else megabytes with one decimal. */
export function exportSize(bytes: number | null): { amount: number; unit: 'KB' | 'MB' } {
  const value = bytes !== null && Number.isFinite(bytes) && bytes > 0 ? bytes : 0
  if (value < 1024 * 1024) return { amount: Math.ceil(value / 1024), unit: 'KB' }
  return { amount: Math.round((value / (1024 * 1024)) * 10) / 10, unit: 'MB' }
}

/** The archives a new export replaces: every stored archive except the one of `keepJobId`. */
export function supersededArchives(jobs: readonly ClubExportJobLike[], keepJobId: string): string[] {
  return jobs.flatMap((job) => {
    const storagePath = job.id === keepJobId ? null : storagePathOf(job)
    return storagePath ? [storagePath] : []
  })
}
