// The audit rows of an anonymised person (#1664, item 4; owner decision 2026-12-16, option A; people life-cycle spec
// V-L03). Open Mercato 0.11.0 `ActionLogService.stripForResources(scope, refs)` nulls `command_payload`, both
// snapshots, `changes_json`, `context_json` and `undo_token` of every action-log row of the tenant whose resource,
// parent or related id is one of the refs, and keeps the row itself (actor, time, command id, label). A row in the
// middle of an undo or a redo is skipped and reported as pending; the strip is tried again a few times, like the
// platform's own privacy handler (`audit_logs/lib/privacy.ts`).

/** The entity type the refs name (informational: the platform matches the record id only). */
export const PERSON_AUDIT_ENTITY = 'people:person'

export const AUDIT_STRIP_ATTEMPTS = 4
export const AUDIT_STRIP_DELAY_MS = 100

export type AuditStripRef = { entityType: string; recordId: string; organizationId: string }

export type AuditStripPass = { stripped: number; pending: number; pendingRefs: readonly AuditStripRef[] }

export type AuditStripOutcome = { stripped: number; pending: number }

/** One ref per distinct person id, in the club's organization (never `null`: only that club's rows). */
export function personAuditRefs(organizationId: string, personIds: readonly string[]): AuditStripRef[] {
  return [...new Set(personIds.filter((id) => id.length > 0))].map((recordId) => ({
    entityType: PERSON_AUDIT_ENTITY,
    recordId,
    organizationId,
  }))
}

/**
 * Runs `strip` until no row is pending or the attempts run out, each retry only for the refs still pending and after
 * a growing pause. Returns the rows stripped over all passes and the rows still pending after the last one.
 */
export async function stripWithRetry(
  strip: (refs: readonly AuditStripRef[]) => Promise<AuditStripPass>,
  refs: readonly AuditStripRef[],
  options: { attempts?: number; delayMs?: number; sleep: (ms: number) => Promise<void> },
): Promise<AuditStripOutcome> {
  const attempts = Math.max(1, options.attempts ?? AUDIT_STRIP_ATTEMPTS)
  const delayMs = options.delayMs ?? AUDIT_STRIP_DELAY_MS
  let remaining = refs
  let stripped = 0
  let pending = 0
  for (let attempt = 1; attempt <= attempts && remaining.length > 0; attempt += 1) {
    if (attempt > 1) await options.sleep(delayMs * (attempt - 1))
    const pass = await strip(remaining)
    stripped += pass.stripped
    pending = pass.pending
    if (pending === 0) break
    remaining = pass.pendingRefs.length > 0 ? pass.pendingRefs : remaining
  }
  return { stripped, pending }
}

export const ANONYMIZE_COMMAND_ID = 'people.persons.anonymize'

export type AuditEntryView = { commandId?: unknown; contextJson?: unknown }

/**
 * Whether the person's anonymisation already stripped their earlier rows: its entry records `auditRowsStripped`, no
 * row left pending and no failure. `people audit-strip --anonymized` skips such a person, because the platform strip
 * would also null that entry's own context (ids, counts, kept data), the erasure's evidence (S9.6).
 */
export function strippedOnAnonymize(entries: readonly AuditEntryView[]): boolean {
  return entries.some((entry) => {
    if (entry.commandId !== ANONYMIZE_COMMAND_ID) return false
    const context = entry.contextJson
    if (!context || typeof context !== 'object') return false
    const values = context as { auditRowsStripped?: unknown; auditRowsPending?: unknown; auditStripFailed?: unknown }
    return typeof values.auditRowsStripped === 'number' && values.auditRowsPending === 0 && !values.auditStripFailed
  })
}
