// The entrant's data subject request (open tournaments spec *Users* → Instance operator, *API* → `entrant-data` CLI,
// REQ-OE16; #1112): an entrant has no person record, so the operator finds the entries by the keyed hash of the address
// (`email_key`) inside one club given on the command line. Read only; the erasure is the command
// `open_events.entries.erase_entrant`. Entry fees stay as `payments` charges under R1 (accounting, Art. 17(3)(b));
// each entry names its charge, and `entrantCharges` lists them for the operator.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { OpenEventEntry } from '../data/entities'
import type { OpenEventsScope } from './directory'
import { emailKey } from './links'

export type EntrantEntryView = {
  id: string
  openEventId: string
  categoryId: string
  kind: string
  state: string
  source: string
  teamName: string | null
  clubName: string | null
  playersCount: number | null
  childFirstName: string | null
  childLastName: string | null
  birthYear: number | null
  childClubName: string | null
  contactFirstName: string
  contactLastName: string
  email: string
  phone: string
  note: string | null
  decisionReason: string | null
  feeTierClaim: string
  feeTier: string | null
  feeAmount: number | null
  feeState: string
  chargeId: string | null
  createdAt: string
  confirmedAt: string | null
  decidedAt: string | null
  closedAt: string | null
}

/** The address's entries in the club, decrypted, oldest first. */
export async function entrantEntries(
  container: AwilixContainer,
  scope: OpenEventsScope,
  email: string,
): Promise<EntrantEntryView[]> {
  const em = container.resolve<EntityManager>('em').fork()
  const rows = await findWithDecryption(
    em,
    OpenEventEntry,
    { ...scope, emailKey: emailKey(scope, email), deletedAt: null },
    { orderBy: { createdAt: 'asc', id: 'asc' } },
    scope,
  )
  const iso = (value: Date | null | undefined) => (value ? value.toISOString() : null)
  return rows.map((row) => ({
    id: row.id,
    openEventId: row.openEventId,
    categoryId: row.categoryId,
    kind: row.kind,
    state: row.state,
    source: row.source,
    teamName: row.teamName ?? null,
    clubName: row.clubName ?? null,
    playersCount: row.playersCount ?? null,
    childFirstName: row.childFirstName ?? null,
    childLastName: row.childLastName ?? null,
    birthYear: row.birthYear ?? null,
    childClubName: row.childClubName ?? null,
    contactFirstName: row.contactFirstName,
    contactLastName: row.contactLastName,
    email: row.contactEmail,
    phone: row.contactPhone,
    note: row.note ?? null,
    decisionReason: row.decisionReason ?? null,
    feeTierClaim: row.feeTierClaim,
    feeTier: row.feeTier ?? null,
    feeAmount: row.feeAmount ?? null,
    feeState: row.feeState,
    chargeId: row.chargeId ?? null,
    createdAt: row.createdAt.toISOString(),
    confirmedAt: iso(row.confirmedAt),
    decidedAt: iso(row.decidedAt),
    closedAt: iso(row.closedAt),
  }))
}

export type EntrantCharge = { entryId: string; chargeId: string; amount: number | null; feeState: string }

/** The `payments` charges of the entries (R1): they stay after an erasure, with their encrypted payer label. */
export function entrantCharges(entries: readonly EntrantEntryView[]): EntrantCharge[] {
  return entries.flatMap((entry) =>
    entry.chargeId
      ? [{ entryId: entry.id, chargeId: entry.chargeId, amount: entry.feeAmount, feeState: entry.feeState }]
      : [],
  )
}
