// The audit rows of an anonymised person (#1664, item 4; owner decisions of 2026-12-16 and 2026-12-23, option A; people
// life-cycle spec V-L03). `people.persons.anonymize` strips them after its commit (`stripPersonAuditRows`), and the
// shell-only `people audit-strip --anonymized [--apply]` does it once for the people anonymised before (#1664): it walks
// the clubs through the club list service (`clubCoreClubList`, shell caller) and, in each club's own scope, reads the
// ids of its anonymised people and strips (or, without `--apply`, counts) their rows through the platform
// `actionLogService` — never a statement of its own over the encrypted columns (lesson
// `action-log-columns-encrypted-at-rest`). The rows themselves stay: actor, time, command id and label. The strip also
// nulls the context of the person's own anonymisation entry, so a person whose anonymisation already stripped the rows
// (`strippedOnAnonymize`, read through the audit API) is skipped; for the people anonymised before #1664 that entry's
// context (ids, counts, kept data) goes with the rest — the effect of option A the owner runs this for.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ClubCoreClubList } from '../../club_core/services/club-list'
import { Person } from '../data/entities'
import {
  personAuditRefs,
  strippedOnAnonymize,
  stripWithRetry,
  type AuditStripOutcome,
  type AuditStripPass,
  type AuditEntryView,
  type AuditStripRef,
} from '../lib/audit-strip'

type ClubScope = { tenantId: string; organizationId: string }

/** The part of the platform `ActionLogService` (Open Mercato 0.11.0) the strip uses. */
type ActionLogStripper = {
  list(query: Record<string, unknown>): Promise<{ items: AuditEntryView[] }>
  countStrippableForResources(scope: ClubScope, refs: readonly AuditStripRef[]): Promise<number>
  stripForResources(scope: ClubScope, refs: readonly AuditStripRef[]): Promise<AuditStripPass>
}

const ACTION_LOG_SERVICE = 'actionLogService'
const CLUB_CORE_CLUB_LIST = 'clubCoreClubList'

function stripperOf(container: AwilixContainer): ActionLogStripper {
  // `audit_logs` is an enabled module (AGENTS.md); without it no action-log row exists to strip, so this fails closed.
  if (!container.hasRegistration(ACTION_LOG_SERVICE)) throw new Error('[internal] actionLogService not registered')
  return container.resolve<ActionLogStripper>(ACTION_LOG_SERVICE)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Strips every action-log row of the club naming one of the people (resource, parent or related id). */
export async function stripPersonAuditRows(
  container: AwilixContainer,
  scope: ClubScope,
  personIds: readonly string[],
): Promise<AuditStripOutcome> {
  const stripper = stripperOf(container)
  return stripWithRetry(
    (refs) => stripper.stripForResources(scope, refs),
    personAuditRefs(scope.organizationId, personIds),
    { sleep },
  )
}

const ENTRY_PAGE_SIZE = 200
const ENTRY_PAGES = 10

/** The person's own entries (`people.person`), decrypted by the audit API. */
async function personEntries(
  stripper: ActionLogStripper,
  scope: ClubScope,
  personId: string,
): Promise<AuditEntryView[]> {
  const entries: AuditEntryView[] = []
  for (let page = 1; page <= ENTRY_PAGES; page += 1) {
    const { items } = await stripper.list({
      ...scope,
      resourceKind: 'people.person',
      resourceId: personId,
      page,
      pageSize: ENTRY_PAGE_SIZE,
    })
    entries.push(...items)
    if (items.length < ENTRY_PAGE_SIZE) break
  }
  return entries
}

export type AuditStripReport = {
  mode: 'dry-run' | 'apply'
  clubs: number
  /** Anonymised people found in those clubs, whose anonymisation did not strip their rows yet. */
  people: number
  /** Anonymised people skipped: their anonymisation already stripped their rows. */
  skipped: number
  /** Their rows that still held data before the run. */
  rows: number
  /** Rows this run stripped (0 in a dry run). */
  stripped: number
  /** Rows skipped because an undo or a redo was running on them; a second run takes them. */
  pending: number
}

/** `people audit-strip --anonymized [--apply]`: the anonymised people of every live club, one club at a time. */
export async function auditStripAnonymized(container: AwilixContainer, apply: boolean): Promise<AuditStripReport> {
  const stripper = stripperOf(container)
  const clubs = await container.resolve<ClubCoreClubList>(CLUB_CORE_CLUB_LIST).listClubs({ kind: 'shell' })
  const report: AuditStripReport = {
    mode: apply ? 'apply' : 'dry-run',
    clubs: clubs.length,
    people: 0,
    skipped: 0,
    rows: 0,
    stripped: 0,
    pending: 0,
  }
  const em = container.resolve<EntityManager>('em').fork()
  for (const club of clubs) {
    const scope = { tenantId: club.tenantId, organizationId: club.organizationId }
    const people = await em.find(Person, { ...scope, anonymizedAt: { $ne: null } }, { fields: ['id'] })
    const personIds: string[] = []
    for (const person of people) {
      if (strippedOnAnonymize(await personEntries(stripper, scope, person.id))) report.skipped += 1
      else personIds.push(person.id)
    }
    if (personIds.length === 0) continue
    report.people += personIds.length
    report.rows += await stripper.countStrippableForResources(scope, personAuditRefs(scope.organizationId, personIds))
    if (!apply) continue
    const outcome = await stripPersonAuditRows(container, scope, personIds)
    report.stripped += outcome.stripped
    report.pending += outcome.pending
  }
  return report
}
