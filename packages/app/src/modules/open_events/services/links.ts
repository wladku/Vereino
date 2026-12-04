// The personal links and the keyed hashes of an entry (open tournaments spec DD-OE07, BR-OE3, *Data Models*; foundation
// P-10; #1112):
// - `open_events.confirmationLinks`: the single-use one-hour confirmation link on `open_events_confirmation_links`;
// - `open_events.entryLinks`: the entrant's status link on `open_events_entry_links` (until expiry; deleted with the
//   entry).
// Every lookup passes the club's scope from the slug (`LookupOptions.scope`), so a token of another club answers like an
// unknown one and no lookup runs outside a club (no new system-scope lookup). The raw token exists only in the e-mail
// and the dispatch delivery's encrypted secret.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { hashForLookup } from '@open-mercato/shared/lib/encryption/aes'
import { createTokenLinkService, type TokenLinkService } from '@/modules/foundation'
import { OpenEventConfirmationLink, OpenEventEntryLink } from '../data/entities'
import {
  CONFIRMATION_TTL_MS,
  STATUS_LINK_TTL_MS,
  entrantKeySource,
  normalizeEmail,
  type EntrantKeyInput,
} from '../lib/entries'
import type { OpenEventsScope } from './directory'

export const OPEN_EVENTS_CONFIRMATION_LINKS = 'open_events.confirmationLinks' as const
export const OPEN_EVENTS_ENTRY_LINKS = 'open_events.entryLinks' as const

export type ConfirmationLinkService = TokenLinkService<OpenEventConfirmationLink>
export type EntryLinkService = TokenLinkService<OpenEventEntryLink>

export function createConfirmationLinks(): ConfirmationLinkService {
  return createTokenLinkService<'single', OpenEventConfirmationLink>(OpenEventConfirmationLink, {
    use: 'single',
    ttlMs: CONFIRMATION_TTL_MS,
    dedicatedTable: true,
  })
}

export function createEntryLinks(): EntryLinkService {
  return createTokenLinkService<'until_expiry', OpenEventEntryLink>(OpenEventEntryLink, {
    use: 'until_expiry',
    ttlMs: STATUS_LINK_TTL_MS,
    dedicatedTable: true,
  })
}

export function confirmationLinks(container: AwilixContainer): ConfirmationLinkService {
  return container.resolve<ConfirmationLinkService>(OPEN_EVENTS_CONFIRMATION_LINKS)
}

export function entryLinks(container: AwilixContainer): EntryLinkService {
  return container.resolve<EntryLinkService>(OPEN_EVENTS_ENTRY_LINKS)
}

/** Deletes the entry's confirmation links and issues a new one ("send again", BR-OE3). */
export async function reissueConfirmationLink(
  container: AwilixContainer,
  em: EntityManager,
  scope: OpenEventsScope,
  entryId: string,
) {
  await em.nativeDelete(OpenEventConfirmationLink, { ...scope, entryId })
  return confirmationLinks(container).issue(em, { entryId }, scope)
}

/** Deletes the entry's status links and issues a new one (confirmation, "send me a new link"). */
export async function reissueStatusLink(
  container: AwilixContainer,
  em: EntityManager,
  scope: OpenEventsScope,
  entryId: string,
) {
  await em.nativeDelete(OpenEventEntryLink, { ...scope, entryId })
  return entryLinks(container).issue(em, { entryId }, scope)
}

/** Deletes every link of the entries among `entryIds` (an entry deleted, R27, R28, the CLI's erasure). */
export async function deleteLinksOf(
  em: EntityManager,
  scope: OpenEventsScope,
  entryIds: readonly string[],
): Promise<void> {
  if (entryIds.length === 0) return
  await em.nativeDelete(OpenEventConfirmationLink, { ...scope, entryId: { $in: [...entryIds] } })
  await em.nativeDelete(OpenEventEntryLink, { ...scope, entryId: { $in: [...entryIds] } })
}

/** BR-OE3: the keyed identity hash of an entry (the club's tenant in the context, never a plain digest). */
export function entrantKey(scope: OpenEventsScope, input: EntrantKeyInput): string {
  return hashForLookup(entrantKeySource(input), `open_events:entrant_key:${scope.tenantId}`)
}

/** The keyed hash of the entrant's address (the operator's data subject lookup, the resend routes). */
export function emailKey(scope: OpenEventsScope, email: string): string {
  return hashForLookup(normalizeEmail(email), `open_events:email_key:${scope.tenantId}`)
}
