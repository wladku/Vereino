// The entries of an open event (open tournaments spec *API, Command, and Error Contracts*, BR-OE1…BR-OE8, DD-OE07,
// DD-OE08, REQ-OE03…REQ-OE10; #1112):
// - `open_events.entries.submit` (no session): the club comes from the one slug lookup of `clubCorePublicSite`
//   (D-024/D-026), the event from `activities.clubEventFacts` by slug within that club; a filled honeypot is refused
//   before anything is read; the category, the birth year and the fee tier claim are checked; the row is created
//   `unconfirmed` with a single-use confirmation link and its e-mail, enqueued in the same transaction. A repeated entry
//   (BR-OE3) answers the same and creates no row: an unconfirmed one gets a new confirmation link, a confirmed one a new
//   status link;
// - `open_events.entries.confirm` (no session): the link is redeemed within the slug's club only; the entry goes to `new`,
//   or to `waiting` in a full category (Q-OE05); a status link is issued and e-mailed; the organisers are told after
//   commit. After the deadline the entry is deleted and the answer is 410 `signup_closed_confirm` (BR-OE6);
// - `open_events.entries.withdraw` (no session, the status link): until the event starts (BR-OE8);
// - `open_events.entries.resend_confirmation` / `resend_link` (no session): new links for an address's entries in that
//   club; the routes answer 202 either way;
// - `open_events.entries.accept` / `wait` / `reject` / `withdraw_for_entrant` / `add` (organisers, BR-OE5): `wait` and
//   `reject` are undoable; accept locks the category and counts again (409 `category_full` unless `overLimit`);
// - `open_events.entries.cancel_for_event` (the club event was cancelled): open and accepted entries become `cancelled`
//   and their entrants are e-mailed;
// - `open_events.entries.expire_unconfirmed` / `daily` (club jobs, DD-OE13): R27, R28, freed places, dead links.
// Entry fees (phase 3, DD-OE09, BR-OE7, BR-OE8; #1113): `accept` and `add` create the fee's `payments` charge in their
// transaction; a withdrawal (until the deadline) and the event's cancellation cancel it, a paid one stays and the
// organisers are told; `open_events.entries.record_fee` records cash or a transfer through `recordSourcePayment` and
// `open_events.entries.cancel_fee` cancels by hand the fee of an entry withdrawn after the deadline.
// `submit`, `confirm`, `withdraw`, `add`, `accept`, `record_fee` and `cancel_fee` are not undoable (a wrong payment is
// reversed in `payments`); their logs drop the payload (`replayable: false`).
import { randomUUID } from 'node:crypto'
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { isUniqueViolation } from '@open-mercato/shared/lib/crud/errors'
import { z } from 'zod'
import {
  assertTransition,
  authorizeScoped,
  eraseAddressDeliveries,
  foundationErrors,
  scopeContract,
  trustedScopeOf,
} from '@/modules/foundation'
import { openEventsErrors } from '../api/errors'
import { OpenEvent, OpenEventCategory, OpenEventConfirmationLink, OpenEventEntry } from '../data/entities'
import {
  acceptEntrySchema,
  cancelFeeSchema,
  entryAddSchema,
  entryEmailSchema,
  entrySubmitSchema,
  entryTokenSchema,
  recordFeeSchema,
  rejectEntrySchema,
  waitEntrySchema,
  withdrawForEntrantSchema,
  type EntryFieldsInput,
} from '../data/validators'
import {
  EVENT_ENTRY_CAP,
  acceptNeedsOverLimit,
  birthYearFits,
  cleanName,
  confirmedState,
  eventEnded,
  eventRetentionCutoff,
  eventStarted,
  signupAllowedOnInstance,
  unconfirmedCutoff,
} from '../lib/entries'
import { acceptedFee, confirmedTierProblem, feeCancellable, feeRecordable, tierClaimProblem } from '../lib/fees'
import { organiserRole } from '../lib/organisers'
import { LIVE_STATES, entryTransitions, isDecidableState, isWithdrawableState, type EntryState } from '../lib/states'
import { syncClubEvent } from '../services/club-event-sync'
import {
  clubEventFact,
  clubMailFacts,
  clubSettings,
  clubToday,
  publicSite,
  type OpenEventsScope,
} from '../services/directory'
import {
  announceFreedPlaces,
  deleteEntries,
  endedOpenEvents,
  mailNames,
  noticeEntry,
  publicTarget,
  retireEventEntries,
  waitingNumberOf,
} from '../services/entries'
import {
  confirmationLinks,
  emailKey,
  entrantKey,
  entryLinks,
  reissueConfirmationLink,
  reissueStatusLink,
} from '../services/links'
import {
  cancelEntryCharge,
  chargeAcceptedEntry,
  closeEntryFee,
  entryChargeService,
  type ClosedFee,
} from '../services/fees'
import { enqueueEntrantMail, entrantLocale, publishDispatches } from '../services/mail'
import {
  ENTRANT_ROLE,
  assertVersion,
  decryptedEntry,
  emitAfterCommit,
  entryLog,
  entrySnapshot,
  inWriteTransaction,
  organisedEntry,
  scopeOf,
  takenByCategory,
  throwField,
  type EntryCommandResult,
  type EntrySnapshot,
} from './shared'

const slugSchema = z.string().min(1).max(120)

const submitSchema = z.object({ clubSlug: slugSchema, eventSlug: slugSchema, entry: z.unknown() }).strict()
const tokenInputSchema = entryTokenSchema.extend({ clubSlug: slugSchema }).strict()
const resendSchema = entryEmailSchema.extend({ clubSlug: slugSchema }).strict()

/** The club behind a slug, or a 410 like an unknown token (a token route never tells whether a club exists). */
async function clubScopeForToken(ctx: CommandRuntimeContext, clubSlug: string): Promise<OpenEventsScope> {
  const found = await publicSite(ctx.container).clubFrame(clubSlug)
  if (found.status !== 'ok') return foundationErrors.throw('token_link_expired')
  return { tenantId: found.value.tenantId, organizationId: found.value.organizationId }
}

/** The club behind a slug for a uniform-202 route; null for an unknown or unpublished club. */
async function clubScopeOrNull(ctx: CommandRuntimeContext, clubSlug: string): Promise<OpenEventsScope | null> {
  const found = await publicSite(ctx.container).clubFrame(clubSlug)
  return found.status === 'ok' ? { tenantId: found.value.tenantId, organizationId: found.value.organizationId } : null
}

/** BR-OE1/BR-OE2 against the category and the event's partner list; throws the first problem as a field error. */
async function checkEntryFields(
  input: EntryFieldsInput,
  categories: readonly OpenEventCategory[],
  openEvent: OpenEvent,
  now: Date,
): Promise<OpenEventCategory> {
  const category = categories.find((row) => row.id === input.categoryId)
  if (!category) return throwField('category_invalid', 'categoryId')
  if (category.kind !== input.kind) return throwField('entry_kind_mismatch', 'categoryId')
  if (input.kind === 'individual' && !birthYearFits(input.birthYear, category, now.getUTCFullYear())) {
    return throwField('birth_year_out_of_range', 'birthYear')
  }
  const problem = tierClaimProblem(
    input.kind,
    { tier: input.feeTierClaim, partnerClubId: input.partnerClubId ?? null },
    openEvent.partnerClubs.map((club) => club.id),
  )
  if (problem) return throwField(problem, problem === 'fee_tier_invalid' ? 'feeTierClaim' : 'partnerClubId')
  return category
}

/** The columns of a new entry from the checked fields (names cleaned, the keys computed). */
function entryColumns(scope: OpenEventsScope, input: EntryFieldsInput) {
  const team = input.kind === 'team'
  const key = team
    ? entrantKey(scope, { kind: 'team', email: input.email, teamName: input.teamName })
    : entrantKey(scope, {
        kind: 'individual',
        email: input.email,
        childFirstName: input.childFirstName,
        childLastName: input.childLastName,
        birthYear: input.birthYear,
      })
  return {
    kind: input.kind,
    categoryId: input.categoryId,
    teamName: team ? cleanName(input.teamName) : null,
    clubName: team ? cleanName(input.clubName) : null,
    playersCount: team ? input.playersCount : null,
    birthYear: team ? null : input.birthYear,
    childFirstName: team ? null : cleanName(input.childFirstName),
    childLastName: team ? null : cleanName(input.childLastName),
    childClubName: team ? null : input.childClubName ? cleanName(input.childClubName) : null,
    contactFirstName: cleanName(input.contactFirstName),
    contactLastName: cleanName(input.contactLastName),
    contactEmail: input.email.trim(),
    contactPhone: input.phone,
    note: input.note ?? null,
    feeTierClaim: input.feeTierClaim,
    partnerClubId: input.partnerClubId ?? null,
    entrantKey: key,
    emailKey: emailKey(scope, input.email),
  }
}

/** The partial unique index of the live entries of one entrant in one category (BR-OE3). */
const LIVE_ENTRY_INDEX = 'open_events_entries_org_category_entrant_live_unique'

/** Runs an organiser's write and turns a violated live-entry index (23505) into 409 `entry_state_conflict`. */
async function mappingLiveEntryConflict<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write()
  } catch (error: unknown) {
    if (isUniqueViolation(error, LIVE_ENTRY_INDEX)) return openEventsErrors.throw('entry_state_conflict')
    throw error
  }
}

/** *Abuse*: an event takes at most `EVENT_ENTRY_CAP` open entries. */
async function assertEntryCap(em: EntityManager, scope: OpenEventsScope, openEventId: string): Promise<void> {
  const count = await em.count(OpenEventEntry, {
    ...scope,
    openEventId,
    state: { $in: [...LIVE_STATES] },
    deletedAt: null,
  })
  if (count >= EVENT_ENTRY_CAP) await openEventsErrors.throw('event_entry_cap')
}

/**
 * The lapse refusal of a sessionless public intake (#1233, security report M-2): the optional service
 * `pilotRegisterPublicIntake` of `pilot_register`, registered only while its lapse switch is on, answers 403
 * `club_unavailable` for a club that is read-only or due for deletion, so no new person's data reaches it.
 */
async function assertClubTakesPublicData(
  ctx: CommandRuntimeContext,
  scope: { tenantId: string; organizationId: string },
): Promise<void> {
  if (!ctx.container.hasRegistration('pilotRegisterPublicIntake')) return
  await ctx.container
    .resolve<{ assertOpen(scope: { tenantId: string; organizationId: string }): Promise<void> }>(
      'pilotRegisterPublicIntake',
    )
    .assertOpen(scope)
}

// --- Submit (P-OE2) ---

export type SubmitResult = EntryCommandResult & { created: boolean }

const submitCommand: CommandHandler<Record<string, unknown>, SubmitResult> = {
  id: 'open_events.entries.submit',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const outer = submitSchema.parse(rawInput)
    const honeypot = (outer.entry as { website?: unknown } | null)?.website
    // The honeypot: a human never sees the field, so a value means a bot. Refused before any read.
    if (typeof honeypot === 'string' && honeypot.trim().length > 0) await openEventsErrors.throw('entry_refused')
    const input = entrySubmitSchema.parse(outer.entry)
    const now = new Date()
    const em = ctx.container.resolve<EntityManager>('em').fork()
    const target = await publicTarget(ctx.container, outer.clubSlug, outer.eventSlug, em, now)
    if (!target || target.state !== 'open') return openEventsErrors.throw('signup_closed')
    const { scope, openEvent } = target
    await assertClubTakesPublicData(ctx, scope)
    const category = await checkEntryFields(input, target.categories, openEvent, now)
    const columns = entryColumns(scope, input)
    const mail = await clubMailFacts(ctx.container, scope)
    const locale = entrantLocale(input.locale, mail.locale)
    const mailBase = { clubSlug: outer.clubSlug, eventName: target.fact.name, categoryName: category.name }
    const dispatchIds: Array<string | null> = []
    const attempt = () =>
      inWriteTransaction(ctx, 'open_events.entries.submit', async (tx) => {
        const existing = await tx.findOne(
          OpenEventEntry,
          {
            ...scope,
            categoryId: category.id,
            entrantKey: columns.entrantKey,
            state: { $in: [...LIVE_STATES] },
            deletedAt: null,
          },
          { lockMode: LockMode.PESSIMISTIC_WRITE },
        )
        if (existing) {
          // BR-OE3: the same answer as a new entry, and a new link for the existing one.
          const confirmation = existing.state === 'unconfirmed'
          const { rawToken, link } = confirmation
            ? await reissueConfirmationLink(ctx.container, tx, scope, existing.id)
            : await reissueStatusLink(ctx.container, tx, scope, existing.id)
          dispatchIds.push(
            await enqueueEntrantMail(ctx.container, tx, scope, {
              entryId: existing.id,
              template: confirmation ? 'confirm_email' : 'new_link',
              event: `${confirmation ? 'confirm' : 'new_link'}:${link.id}`,
              params: { entryId: existing.id, ...mailBase },
              email: input.email,
              locale,
              token: rawToken,
            }),
          )
          return { entity: existing, actingRole: ENTRANT_ROLE, before: entrySnapshot(existing), created: false }
        }
        await assertEntryCap(tx, scope, openEvent.id)
        const row = tx.create(OpenEventEntry, {
          id: randomUUID(),
          ...scope,
          openEventId: openEvent.id,
          ...columns,
          state: 'unconfirmed',
          source: 'form',
          locale,
          rulesAcceptedAt: now,
          privacyAcknowledgedAt: now,
          informationTextChangedAt: openEvent.updatedAt,
          createdAt: now,
          updatedAt: now,
        })
        tx.persist(row)
        await tx.flush()
        const { rawToken, link } = await confirmationLinks(ctx.container).issue(tx, { entryId: row.id }, scope)
        dispatchIds.push(
          await enqueueEntrantMail(ctx.container, tx, scope, {
            entryId: row.id,
            template: 'confirm_email',
            event: `confirm:${link.id}`,
            params: { entryId: row.id, ...mailBase },
            email: input.email,
            locale,
            token: rawToken,
          }),
        )
        return { entity: row, actingRole: ENTRANT_ROLE, before: null, created: true }
      })
    let result: SubmitResult
    try {
      result = await attempt()
    } catch (error: unknown) {
      // BR-OE3 under a race: the row lock above guards only an existing entry, so two identical submits can both miss
      // it and the second insert violates the live-entry index once the first commits. The transaction is gone; a
      // second one finds the first entry and takes the duplicate path (the same 202, a new link).
      if (!isUniqueViolation(error, LIVE_ENTRY_INDEX)) throw error
      dispatchIds.length = 0
      result = await attempt()
    }
    await publishDispatches(ctx.container, scope, dispatchIds)
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await entryLog({
      result,
      labelKey: 'open_events.audit.entries.submit',
      fallback: 'Sign up for an open event',
      context: { actor: 'entrant', created: result.created },
    })),
    // The input holds the entrant's data; the snapshot keeps ids, states and times only.
    replayable: false,
  }),
}

// --- Confirm (P-OE3) ---

export type ConfirmResult = EntryCommandResult & { waitingNumber: number | null }

const confirmCommand: CommandHandler<Record<string, unknown>, ConfirmResult> = {
  id: 'open_events.entries.confirm',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const input = tokenInputSchema.parse(rawInput)
    const scope = await clubScopeForToken(ctx, input.clubSlug)
    await assertClubTakesPublicData(ctx, scope)
    const mail = await clubMailFacts(ctx.container, scope)
    const now = new Date()
    const dispatchIds: Array<string | null> = []
    const outcome = await inWriteTransaction(ctx, 'open_events.entries.confirm', async (em) => {
      // DD-OE07: the lookup runs within the slug's club only; another club's token answers like an unknown one.
      const redeemed = await confirmationLinks(ctx.container).redeem(em, input.token, { scope })
      if (!redeemed) return foundationErrors.throw('token_link_expired')
      const row = await em.findOne(
        OpenEventEntry,
        { id: redeemed.link.entryId, ...scope, deletedAt: null },
        { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
      )
      if (!row) return foundationErrors.throw('token_link_expired')
      if (row.state !== 'unconfirmed') return foundationErrors.throw('token_link_used')
      const openEvent = await em.findOne(OpenEvent, { id: row.openEventId, ...scope, deletedAt: null })
      const fact = openEvent ? await clubEventFact(ctx.container, scope, openEvent.clubEventId, em) : null
      const category = await em.findOne(
        OpenEventCategory,
        { id: row.categoryId, ...scope, deletedAt: null },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      )
      const closed =
        !openEvent ||
        !fact ||
        !category ||
        !openEvent.signupEnabled ||
        // An instance where sign-up was switched off after the entry was sent confirms nothing (as at submit time).
        !signupAllowedOnInstance(process.env) ||
        !fact.isPublic ||
        fact.status === 'cancelled' ||
        Boolean(openEvent.cancelledAt) ||
        !openEvent.signupClosesAt ||
        now >= openEvent.signupClosesAt
      if (closed) {
        // BR-OE6: a confirmation after the deadline (or of a closed event) deletes the entry.
        await deleteEntries(em, scope, [row.id])
        return { closed: true as const }
      }
      const before = entrySnapshot(row)
      const taken = (await takenByCategory(em, scope, [category.id])).get(category.id) ?? 0
      const next = confirmedState(category.places ?? null, taken)
      await assertTransition(entryTransitions, row.state, next)
      row.state = next
      row.confirmedAt = now
      row.waitingSince = next === 'waiting' ? now : null
      row.updatedAt = now
      await em.flush()
      const waitingNumber = await waitingNumberOf(em, scope, row)
      const contact = await decryptedEntry(em, scope, row.id)
      const { rawToken } = await reissueStatusLink(ctx.container, em, scope, row.id)
      if (contact?.contactEmail) {
        dispatchIds.push(
          await enqueueEntrantMail(ctx.container, em, scope, {
            entryId: row.id,
            template: 'received',
            event: 'received',
            params: {
              entryId: row.id,
              clubSlug: input.clubSlug,
              eventName: fact.name,
              categoryName: category.name,
              waitingNumber,
            },
            email: contact.contactEmail,
            locale: entrantLocale(row.locale, mail.locale),
            token: rawToken,
          }),
        )
      }
      return {
        closed: false as const,
        value: { entity: row, actingRole: ENTRANT_ROLE, before, waitingNumber } satisfies ConfirmResult,
      }
    })
    if (outcome.closed) return openEventsErrors.throw('signup_closed_confirm')
    const result = outcome.value
    await publishDispatches(ctx.container, scope, dispatchIds)
    await emitAfterCommit('open_events.entry.confirmed', scope, { id: result.entity.id, state: result.entity.state })
    try {
      await noticeEntry(ctx.container, scope, {
        entryId: result.entity.id,
        openEventId: result.entity.openEventId,
        categoryId: result.entity.categoryId,
        kind: 'new',
      })
    } catch {
      // The notice is a convenience; the organiser's list shows the entry anyway.
    }
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await entryLog({
      result,
      labelKey: 'open_events.audit.entries.confirm',
      fallback: 'Confirm an entry',
      context: { actor: 'entrant' },
    })),
    replayable: false,
  }),
}

// --- Withdraw (P-OE4) and withdraw for the entrant (M-OE3) ---

/**
 * Closes an entry as withdrawn, closes its fee (the charge is cancelled until the deadline, BR-OE8) and enqueues the
 * entrant's e-mail; `heldPlace` when it held a place (a freed place).
 */
async function closeWithdrawn(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: OpenEventsScope,
  row: OpenEventEntry,
  input: { clubSlug: string | null; byOrganiser: boolean; now: Date },
  dispatchIds: Array<string | null>,
): Promise<{ heldPlace: boolean; fee: ClosedFee }> {
  const heldPlace = row.state === 'accepted'
  await assertTransition(entryTransitions, row.state, 'withdrawn')
  const openEvent = await em.findOne(OpenEvent, { id: row.openEventId, ...scope })
  row.state = 'withdrawn'
  row.waitingSince = null
  row.closedAt = input.now
  row.updatedAt = input.now
  if (input.byOrganiser) {
    row.decidedAt = input.now
    row.decidedByUserId = ctx.auth?.sub ?? null
  }
  const fee = await closeEntryFee(ctx, em, row, {
    reason: 'withdrawn',
    signupClosesAt: openEvent?.signupClosesAt ?? null,
    now: input.now,
  })
  await em.flush()
  await em.nativeDelete(OpenEventConfirmationLink, { ...scope, entryId: row.id })
  const contact = await decryptedEntry(em, scope, row.id)
  const category = await em.findOne(OpenEventCategory, { id: row.categoryId, ...scope })
  const mail = await clubMailFacts(ctx.container, scope)
  const clubSlug = input.clubSlug ?? mail.publicSlug
  if (contact?.contactEmail && openEvent && category && clubSlug) {
    const names = await mailNames(ctx.container, scope, openEvent, category, em)
    dispatchIds.push(
      await enqueueEntrantMail(ctx.container, em, scope, {
        entryId: row.id,
        template: 'withdrawn',
        event: 'withdrawn',
        params: { entryId: row.id, clubSlug, ...names, byOrganiser: input.byOrganiser },
        email: contact.contactEmail,
        locale: entrantLocale(row.locale, mail.locale),
      }),
    )
  }
  return { heldPlace, fee }
}

const withdrawCommand: CommandHandler<Record<string, unknown>, EntryCommandResult & { freedPlace: boolean }> = {
  id: 'open_events.entries.withdraw',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const input = tokenInputSchema.parse(rawInput)
    const scope = await clubScopeForToken(ctx, input.clubSlug)
    const now = new Date()
    const dispatchIds: Array<string | null> = []
    let fee: ClosedFee = { afterCommit: null, paidKept: false }
    const result = await inWriteTransaction(ctx, 'open_events.entries.withdraw', async (em) => {
      const found = await entryLinks(ctx.container).redeem(em, input.token, { scope })
      if (!found) return foundationErrors.throw('token_link_expired')
      const row = await em.findOne(
        OpenEventEntry,
        { id: found.link.entryId, ...scope, deletedAt: null },
        { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true },
      )
      if (!row || row.state === 'unconfirmed') return foundationErrors.throw('token_link_expired')
      if (!isWithdrawableState(row.state)) return openEventsErrors.throw('entry_state_conflict')
      const openEvent = await em.findOne(OpenEvent, { id: row.openEventId, ...scope })
      if (eventStarted(openEvent?.eventStartsAt ?? null, now)) return openEventsErrors.throw('event_started')
      const before = entrySnapshot(row)
      const closed = await closeWithdrawn(
        ctx,
        em,
        scope,
        row,
        { clubSlug: input.clubSlug, byOrganiser: false, now },
        dispatchIds,
      )
      fee = closed.fee
      return { entity: row, actingRole: ENTRANT_ROLE, before, freedPlace: closed.heldPlace }
    })
    await fee.afterCommit?.()
    await publishDispatches(ctx.container, scope, dispatchIds)
    await afterWithdrawn(ctx, scope, result.entity, result.freedPlace, true, fee.paidKept)
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await entryLog({
      result,
      labelKey: 'open_events.audit.entries.withdraw',
      fallback: 'Withdraw an entry',
      context: { actor: 'entrant' },
    })),
    replayable: false,
  }),
}

/** After a withdrawal commits: the event, the organisers' notice (the entrant's own) and a freed place. */
async function afterWithdrawn(
  ctx: CommandRuntimeContext,
  scope: OpenEventsScope,
  row: OpenEventEntry,
  freedPlace: boolean,
  byEntrant: boolean,
  paidKept: boolean,
): Promise<void> {
  await emitAfterCommit('open_events.entry.withdrawn', scope, { id: row.id })
  try {
    if (paidKept) await noticePaidAfterCancel(ctx, scope, [row])
    if (byEntrant) {
      await noticeEntry(ctx.container, scope, {
        entryId: row.id,
        openEventId: row.openEventId,
        categoryId: row.categoryId,
        kind: 'withdrawn',
      })
    }
    if (freedPlace) await announceFreedPlaces(ctx.container, scope, [row.categoryId])
  } catch {
    // A failed notice is retried by the daily job (freed places); the list shows the entry anyway.
  }
}

const withdrawForEntrantCommand: CommandHandler<
  Record<string, unknown>,
  EntryCommandResult & { freedPlace: boolean }
> = {
  id: 'open_events.entries.withdraw_for_entrant',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const input = withdrawForEntrantSchema.parse(rawInput)
    const now = new Date()
    const dispatchIds: Array<string | null> = []
    let fee: ClosedFee = { afterCommit: null, paidKept: false }
    const result = await inWriteTransaction(ctx, 'open_events.entries.withdraw_for_entrant', async (em) => {
      const found = await organisedEntry(ctx, em, input.id)
      await assertVersion(found.entry, input.updatedAt)
      if (!isWithdrawableState(found.entry.state)) return openEventsErrors.throw('entry_state_conflict')
      const before = entrySnapshot(found.entry)
      const closed = await closeWithdrawn(
        ctx,
        em,
        found.scope,
        found.entry,
        { clubSlug: null, byOrganiser: true, now },
        dispatchIds,
      )
      fee = closed.fee
      return { entity: found.entry, actingRole: found.actingRole, before, freedPlace: closed.heldPlace }
    })
    const scope = scopeOf(result.entity)
    await fee.afterCommit?.()
    await publishDispatches(ctx.container, scope, dispatchIds)
    await afterWithdrawn(ctx, scope, result.entity, result.freedPlace, false, fee.paidKept)
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await entryLog({
      result,
      labelKey: 'open_events.audit.entries.withdrawForEntrant',
      fallback: 'Withdraw an entry for the entrant',
    })),
    replayable: false,
  }),
}

// --- New links by e-mail (P-OE2 "Send again", P-OE4 "Send me a new link") ---

export type ResendResult = { sent: number }

function resendCommand(kind: 'confirmation' | 'link'): CommandHandler<Record<string, unknown>, ResendResult> {
  return {
    id: kind === 'confirmation' ? 'open_events.entries.resend_confirmation' : 'open_events.entries.resend_link',
    isUndoable: false,
    async execute(rawInput, ctx) {
      const input = resendSchema.parse(rawInput)
      const scope = await clubScopeOrNull(ctx, input.clubSlug)
      if (!scope) return { sent: 0 }
      const mail = await clubMailFacts(ctx.container, scope)
      const states: EntryState[] = kind === 'confirmation' ? ['unconfirmed'] : ['new', 'waiting', 'accepted']
      const dispatchIds: Array<string | null> = []
      const sent = await inWriteTransaction(ctx, `open_events.entries.resend_${kind}`, async (em) => {
        const rows = await em.find(
          OpenEventEntry,
          { ...scope, emailKey: emailKey(scope, input.email), state: { $in: states }, deletedAt: null },
          { orderBy: { createdAt: 'asc' }, limit: 10 },
        )
        for (const row of rows) {
          const openEvent = await em.findOne(OpenEvent, { id: row.openEventId, ...scope })
          const category = await em.findOne(OpenEventCategory, { id: row.categoryId, ...scope })
          if (!openEvent || !category) continue
          const names = await mailNames(ctx.container, scope, openEvent, category, em)
          const reissued =
            kind === 'confirmation'
              ? await reissueConfirmationLink(ctx.container, em, scope, row.id)
              : await reissueStatusLink(ctx.container, em, scope, row.id)
          dispatchIds.push(
            await enqueueEntrantMail(ctx.container, em, scope, {
              entryId: row.id,
              template: kind === 'confirmation' ? 'confirm_email' : 'new_link',
              event: `${kind === 'confirmation' ? 'confirm' : 'new_link'}:${reissued.link.id}`,
              params: { entryId: row.id, clubSlug: input.clubSlug, ...names },
              email: input.email.trim(),
              locale: entrantLocale(row.locale, mail.locale),
              token: reissued.rawToken,
            }),
          )
        }
        return rows.length
      })
      await publishDispatches(ctx.container, scope, dispatchIds)
      return { sent }
    },
  }
}

// --- Decisions (M-OE3, B-OE1) ---

/** Enqueues a decision e-mail of an organised entry (the club's public slug builds the links). */
async function enqueueDecisionMail(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  found: { entry: OpenEventEntry; scope: OpenEventsScope; category: OpenEventCategory; fact: { name: string } },
  template: 'accepted' | 'waiting' | 'rejected',
  event: string,
  extra: Record<string, unknown>,
): Promise<string | null> {
  const mail = await clubMailFacts(ctx.container, found.scope)
  const contact = await decryptedEntry(em, found.scope, found.entry.id)
  if (!contact?.contactEmail || !mail.publicSlug) return null
  return enqueueEntrantMail(ctx.container, em, found.scope, {
    entryId: found.entry.id,
    template,
    event,
    params: {
      entryId: found.entry.id,
      clubSlug: mail.publicSlug,
      eventName: found.fact.name,
      categoryName: found.category.name,
      ...extra,
    },
    email: contact.contactEmail,
    locale: entrantLocale(found.entry.locale, mail.locale),
  })
}

export type AcceptResult = EntryCommandResult & { overLimit: boolean }

const acceptCommand: CommandHandler<Record<string, unknown>, AcceptResult> = {
  id: 'open_events.entries.accept',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const input = acceptEntrySchema.parse(rawInput)
    const now = new Date()
    const dispatchIds: Array<string | null> = []
    const afterCommits: Array<() => Promise<void>> = []
    // Read before the transaction opens (#549): the club's language and time zone for the fee's charge.
    const trusted = trustedScopeOf(ctx)
    const mail = trusted ? await clubMailFacts(ctx.container, trusted) : null
    const result = await inWriteTransaction(ctx, 'open_events.entries.accept', async (em) => {
      const found = await organisedEntry(ctx, em, input.id)
      await assertVersion(found.entry, input.updatedAt)
      if (!isDecidableState(found.entry.state)) return openEventsErrors.throw('entry_state_conflict')
      if (found.openEvent.cancelledAt) return openEventsErrors.throw('event_cancelled')
      // DD-OE08: the category row lock serialises accepts of one category; the places are counted again inside it.
      await em.findOne(
        OpenEventCategory,
        { id: found.category.id, ...found.scope },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      )
      const taken = (await takenByCategory(em, found.scope, [found.category.id])).get(found.category.id) ?? 0
      const places = found.category.places ?? null
      if (acceptNeedsOverLimit(places, taken, input.overLimit === true)) {
        return openEventsErrors.throw('category_full')
      }
      // DD-OE10: the organiser confirms or changes the claimed tier; the charge uses the confirmed one (BR-OE7).
      const tier = input.feeTier ?? found.entry.feeTierClaim
      if (confirmedTierProblem(found.entry.kind, tier)) return throwField('fee_tier_invalid', 'feeTier')
      const before = entrySnapshot(found.entry)
      await assertTransition(entryTransitions, found.entry.state, 'accepted')
      found.entry.state = 'accepted'
      found.entry.waitingSince = null
      found.entry.decidedAt = now
      found.entry.decidedByUserId = ctx.auth?.sub ?? null
      found.entry.updatedAt = now
      const fee = acceptedFee(found.category, tier)
      // The payer label is built from the decrypted contact, never from the stored (encrypted) columns.
      const decrypted = await decryptedEntry(em, found.scope, found.entry.id)
      if (!decrypted) return openEventsErrors.throw('entry_not_found')
      const afterCharge = await chargeAcceptedEntry(ctx, em, {
        row: found.entry,
        decrypted,
        tier,
        amount: fee.amount,
        facts: {
          locale: mail?.locale ?? 'pl',
          timeZone: mail?.timeZone ?? 'Europe/Warsaw',
          eventName: found.fact.name,
          categoryName: found.category.name,
          eventStartsAt: found.openEvent.eventStartsAt ?? null,
        },
        now,
      })
      if (afterCharge) afterCommits.push(afterCharge)
      await em.flush()
      const openEvent = await decryptedOpenEvent(em, found.scope, found.openEvent.id)
      dispatchIds.push(
        await enqueueDecisionMail(ctx, em, found, 'accepted', 'accepted', {
          contactName: openEvent?.contactName ?? null,
          contactEmail: openEvent?.contactEmail ?? null,
          contactPhone: openEvent?.contactPhone ?? null,
          fee: fee.amount > 0 ? { amount: fee.amount, currency: found.category.currency, tier } : null,
        }),
      )
      return {
        entity: found.entry,
        actingRole: found.actingRole,
        before,
        overLimit: places !== null && taken >= places,
      }
    })
    const scope = scopeOf(result.entity)
    for (const afterCommit of afterCommits) await afterCommit()
    await publishDispatches(ctx.container, scope, dispatchIds)
    await emitAfterCommit('open_events.entry.decided', scope, { id: result.entity.id, decision: 'accepted' })
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await entryLog({
      result,
      labelKey: 'open_events.audit.entries.accept',
      fallback: 'Accept an entry',
      context: { overLimit: result.overLimit, feeTier: result.entity.feeTier ?? null },
    })),
    replayable: false,
  }),
}

/** The open event with its contact decrypted (the `accepted` e-mail names the organiser's contact). */
async function decryptedOpenEvent(em: EntityManager, scope: OpenEventsScope, id: string): Promise<OpenEvent | null> {
  const { findOneWithDecryption } = await import('@open-mercato/shared/lib/encryption/find')
  return findOneWithDecryption(em.fork(), OpenEvent, { id, ...scope }, {}, scope)
}

/** Re-authorizes an undo on today's grants inside the replay transaction and returns the row. */
async function authorizeEntryReplay(ctx: CommandRuntimeContext, id: string | null | undefined) {
  const em = ctx.transactionalEm
  if (!em || !id) throw new Error('[internal] entry replay needs the replay transaction and the entry id')
  return { em, found: await organisedEntry(ctx, em, id) }
}

/** Undo of a decision: the previous state and decision columns come back; e-mails already sent stay sent. */
async function restoreDecided(em: EntityManager, row: OpenEventEntry, before: EntrySnapshot): Promise<void> {
  const date = (value: string | null) => (value ? new Date(value) : null)
  row.state = before.state as EntryState
  row.waitingSince = date(before.waitingSince)
  row.decidedAt = date(before.decidedAt)
  row.decidedByUserId = before.decidedByUserId
  row.closedAt = date(before.closedAt)
  row.decisionReason = null
  row.updatedAt = new Date()
  await em.flush()
}

const waitCommand: CommandHandler<Record<string, unknown>, EntryCommandResult & { waitingNumber: number | null }> = {
  id: 'open_events.entries.wait',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const input = waitEntrySchema.parse(rawInput)
    const now = new Date()
    const dispatchIds: Array<string | null> = []
    const result = await inWriteTransaction(ctx, 'open_events.entries.wait', async (em) => {
      const found = await organisedEntry(ctx, em, input.id)
      await assertVersion(found.entry, input.updatedAt)
      if (found.entry.state !== 'new') return openEventsErrors.throw('entry_state_conflict')
      const before = entrySnapshot(found.entry)
      await assertTransition(entryTransitions, found.entry.state, 'waiting')
      found.entry.state = 'waiting'
      found.entry.waitingSince = now
      found.entry.decidedAt = now
      found.entry.decidedByUserId = ctx.auth?.sub ?? null
      found.entry.updatedAt = now
      await em.flush()
      const waitingNumber = await waitingNumberOf(em, found.scope, found.entry)
      if (waitingNumber !== null) {
        dispatchIds.push(
          await enqueueDecisionMail(ctx, em, found, 'waiting', `waiting:${String(now.getTime())}`, { waitingNumber }),
        )
      }
      return { entity: found.entry, actingRole: found.actingRole, before, waitingNumber }
    })
    const scope = scopeOf(result.entity)
    await publishDispatches(ctx.container, scope, dispatchIds)
    await emitAfterCommit('open_events.entry.decided', scope, { id: result.entity.id, decision: 'waiting' })
    return result
  },
  buildLog: ({ result }) =>
    entryLog({ result, labelKey: 'open_events.audit.entries.wait', fallback: 'Put an entry on the waiting list' }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeEntryReplay(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as EntrySnapshot | null | undefined
    const { em, found } = await authorizeEntryReplay(ctx, logEntry.resourceId)
    if (found.entry.state !== 'waiting' || !before?.state) return
    await restoreDecided(em, found.entry, before)
  },
}

const rejectCommand: CommandHandler<Record<string, unknown>, EntryCommandResult> = {
  id: 'open_events.entries.reject',
  isUndoable: true,
  atomicReplay: true,
  async execute(rawInput, ctx) {
    const input = rejectEntrySchema.parse(rawInput)
    const now = new Date()
    const dispatchIds: Array<string | null> = []
    const result = await inWriteTransaction(ctx, 'open_events.entries.reject', async (em) => {
      const found = await organisedEntry(ctx, em, input.id)
      await assertVersion(found.entry, input.updatedAt)
      if (!isDecidableState(found.entry.state)) return openEventsErrors.throw('entry_state_conflict')
      const before = entrySnapshot(found.entry)
      await assertTransition(entryTransitions, found.entry.state, 'rejected')
      found.entry.state = 'rejected'
      found.entry.waitingSince = null
      found.entry.decisionReason = input.reason
      found.entry.decidedAt = now
      found.entry.decidedByUserId = ctx.auth?.sub ?? null
      found.entry.closedAt = now
      found.entry.updatedAt = now
      await em.flush()
      dispatchIds.push(
        await enqueueDecisionMail(ctx, em, found, 'rejected', `rejected:${String(now.getTime())}`, {
          reason: input.reason,
        }),
      )
      return { entity: found.entry, actingRole: found.actingRole, before }
    })
    const scope = scopeOf(result.entity)
    await publishDispatches(ctx.container, scope, dispatchIds)
    await emitAfterCommit('open_events.entry.decided', scope, { id: result.entity.id, decision: 'rejected' })
    return result
  },
  buildLog: ({ result }) =>
    entryLog({ result, labelKey: 'open_events.audit.entries.reject', fallback: 'Reject an entry' }),
  async authorizeReplay({ ctx, logEntry }) {
    await authorizeEntryReplay(ctx, logEntry.resourceId)
  },
  async undo({ ctx, logEntry }) {
    const before = logEntry.snapshotBefore as EntrySnapshot | null | undefined
    const { em, found } = await authorizeEntryReplay(ctx, logEntry.resourceId)
    if (found.entry.state !== 'rejected' || !before?.state) return
    await restoreDecided(em, found.entry, before)
  },
}

// --- Entry fees (M-OE3, DD-OE09, BR-OE8; #1113) ---

export type RecordFeeResult = EntryCommandResult & { paymentId: string; amount: number; method: 'cash' | 'transfer' }

/**
 * `open_events.entries.record_fee`: "Paid in cash" / "Paid by transfer". The whole due fee is recorded as one payment
 * through `payments.chargeService.recordSourcePayment` in this transaction; cash is held by the organiser who took it
 * until their next cash handover (D-042). 409 `fee_not_due` without a due fee on a charge.
 */
const recordFeeCommand: CommandHandler<Record<string, unknown>, RecordFeeResult> = {
  id: 'open_events.entries.record_fee',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const input = recordFeeSchema.parse(rawInput)
    const now = new Date()
    // The club's today, read before the transaction opens (#549): a payment is never dated in the future.
    const trusted = trustedScopeOf(ctx)
    const today = trusted ? clubToday(await clubSettings(ctx.container, trusted), now) : input.paidOn
    let afterCommit: (() => Promise<void>) | null = null
    const result = await inWriteTransaction(ctx, 'open_events.entries.record_fee', async (em) => {
      const found = await organisedEntry(ctx, em, input.id)
      await assertVersion(found.entry, input.updatedAt)
      const charges = entryChargeService(ctx.container)
      if (!charges || !feeRecordable({ feeState: found.entry.feeState, chargeId: found.entry.chargeId ?? null })) {
        return openEventsErrors.throw('fee_not_due')
      }
      const before = entrySnapshot(found.entry)
      const paid = await charges.recordSourcePayment(
        em,
        {
          sourceType: 'event_entry',
          sourceId: found.entry.id,
          method: input.method,
          paidOn: input.paidOn,
          today,
          recordedByUserId: ctx.auth?.sub ?? null,
          recordedByPersonId: found.selfPersonId,
        },
        ctx,
      )
      afterCommit = paid.afterCommit
      found.entry.feeState = 'paid'
      found.entry.feePaidAt = now
      found.entry.updatedAt = now
      await em.flush()
      return {
        entity: found.entry,
        actingRole: found.actingRole,
        before,
        paymentId: paid.paymentId,
        amount: paid.amount,
        method: input.method,
      }
    })
    await (afterCommit as (() => Promise<void>) | null)?.()
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await entryLog({
      result,
      labelKey: 'open_events.audit.entries.recordFee',
      fallback: 'Record an entry fee',
      context: { method: result.method, amount: result.amount, paymentId: result.paymentId },
    })),
    replayable: false,
  }),
}

/**
 * `open_events.entries.cancel_fee` (BR-OE8): the organiser cancels the due fee of an entry withdrawn after the
 * deadline, by the club's own rule. 409 `fee_not_due` for any other entry or when money was recorded on the charge.
 */
const cancelFeeCommand: CommandHandler<Record<string, unknown>, EntryCommandResult> = {
  id: 'open_events.entries.cancel_fee',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const input = cancelFeeSchema.parse(rawInput)
    const now = new Date()
    let afterCommit: (() => Promise<void>) | null = null
    const result = await inWriteTransaction(ctx, 'open_events.entries.cancel_fee', async (em) => {
      const found = await organisedEntry(ctx, em, input.id)
      await assertVersion(found.entry, input.updatedAt)
      const charges = entryChargeService(ctx.container)
      const entry = found.entry
      if (
        !charges ||
        !feeCancellable({ state: entry.state, feeState: entry.feeState, chargeId: entry.chargeId ?? null })
      ) {
        return openEventsErrors.throw('fee_not_due')
      }
      const before = entrySnapshot(entry)
      const closed = await cancelEntryCharge(ctx, em, entry, charges)
      if (entry.feeState !== 'cancelled') return openEventsErrors.throw('fee_not_due')
      afterCommit = closed.afterCommit
      entry.updatedAt = now
      await em.flush()
      return { entity: entry, actingRole: found.actingRole, before }
    })
    await (afterCommit as (() => Promise<void>) | null)?.()
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await entryLog({ result, labelKey: 'open_events.audit.entries.cancelFee', fallback: 'Cancel an entry fee' })),
    replayable: false,
  }),
}

/** After entries closed: the charges' `payments` events, then one notice per paid fee kept (DD-OE09). */
async function afterClosedFees(ctx: CommandRuntimeContext, scope: OpenEventsScope, fees: ClosedFees): Promise<void> {
  for (const afterCommit of fees.afterCommits) await afterCommit()
  try {
    await noticePaidAfterCancel(ctx, scope, fees.paidKept)
  } catch {
    // The notice is a convenience; the entries page lists the paid fees of closed entries anyway.
  }
}

/** Tells the organisers of each closed entry whose fee was paid (`open_events.paid_fee_after_cancel`). */
async function noticePaidAfterCancel(
  ctx: CommandRuntimeContext,
  scope: OpenEventsScope,
  rows: readonly OpenEventEntry[],
): Promise<void> {
  for (const row of rows) {
    await noticeEntry(ctx.container, scope, {
      entryId: row.id,
      openEventId: row.openEventId,
      categoryId: row.categoryId,
      kind: 'paid_after_cancel',
    })
  }
}

// --- Added by hand (REQ-OE09, Q-OE13) ---

const addCommand: CommandHandler<Record<string, unknown>, EntryCommandResult & { duplicate: boolean }> = {
  id: 'open_events.entries.add',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const input = entryAddSchema.parse(rawInput)
    const now = new Date()
    const trusted = trustedScopeOf(ctx)
    const mail = trusted ? await clubMailFacts(ctx.container, trusted) : null
    let afterCharge: (() => Promise<void>) | null = null
    // A concurrent identical entry passes the check below and loses at the live-entry index: the same 409.
    const result = await mappingLiveEntryConflict(() =>
      inWriteTransaction(ctx, 'open_events.entries.add', async (em) => {
        const scope = trusted
        if (!scope || !mail) return openEventsErrors.throw('open_event_not_found')
        const fact = await clubEventFact(ctx.container, scope, input.clubEventId, em)
        const openEvent = fact
          ? await em.findOne(
              OpenEvent,
              { ...scope, clubEventId: fact.id, deletedAt: null },
              { lockMode: LockMode.PESSIMISTIC_WRITE },
            )
          : null
        if (!fact || !openEvent) return openEventsErrors.throw('open_event_not_found')
        const grants = await scopeContract.resolve(ctx, { em })
        const actingRole = organiserRole(grants, fact, openEvent.organizerPersonIds)
        if (!actingRole) return openEventsErrors.throw('open_event_not_found')
        if (openEvent.cancelledAt || fact.status === 'cancelled') return openEventsErrors.throw('event_cancelled')
        if (eventEnded(openEvent.eventEndsAt ?? null, now)) return openEventsErrors.throw('event_ended')
        const categories = await em.find(OpenEventCategory, { ...scope, openEventId: openEvent.id, deletedAt: null })
        const category = await checkEntryFields(input.entry, categories, openEvent, now)
        const columns = entryColumns(scope, input.entry)
        const existing = await em.findOne(OpenEventEntry, {
          ...scope,
          categoryId: category.id,
          entrantKey: columns.entrantKey,
          state: { $in: [...LIVE_STATES] },
          deletedAt: null,
        })
        if (existing) return openEventsErrors.throw('entry_state_conflict')
        await assertEntryCap(em, scope, openEvent.id)
        const row = em.create(OpenEventEntry, {
          id: randomUUID(),
          ...scope,
          openEventId: openEvent.id,
          ...columns,
          state: 'accepted',
          source: 'organiser',
          locale: entrantLocale(input.locale, mail.locale),
          // The entrant agreed by phone (REQ-OE09): recorded as the acknowledgement times.
          rulesAcceptedAt: now,
          privacyAcknowledgedAt: now,
          informationTextChangedAt: openEvent.updatedAt,
          confirmedAt: now,
          decidedAt: now,
          decidedByUserId: ctx.auth?.sub ?? null,
          createdAt: now,
          updatedAt: now,
        })
        em.persist(row)
        // BR-OE7: an entry added by hand is accepted at once, so its fee (the claimed tier) is charged now.
        afterCharge = await chargeAcceptedEntry(ctx, em, {
          row,
          // The typed-in columns, before any flush encrypts them.
          decrypted: { ...columns },
          tier: row.feeTierClaim,
          amount: acceptedFee(category, row.feeTierClaim).amount,
          facts: {
            locale: mail.locale,
            timeZone: mail.timeZone,
            eventName: fact.name,
            categoryName: category.name,
            eventStartsAt: openEvent.eventStartsAt ?? null,
          },
          now,
        })
        await em.flush()
        return { entity: row, actingRole, before: null, duplicate: false }
      }),
    )
    await (afterCharge as (() => Promise<void>) | null)?.()
    return result
  },
  buildLog: async ({ result }) => ({
    ...(await entryLog({
      result,
      labelKey: 'open_events.audit.entries.add',
      fallback: 'Add an entry by hand',
      context: { source: 'organiser' },
    })),
    replayable: false,
  }),
}

// --- The club event was cancelled (REQ-OE10, J-OE07) ---

const cancelForEventSchema = z.object({ clubEventId: z.uuid() }).strict()

export type CancelForEventResult = { cancelled: number }

async function authorizeSystem<TSchema extends z.ZodType>(
  input: TSchema,
  rawInput: unknown,
  ctx: CommandRuntimeContext,
  em: EntityManager,
) {
  const authorized = await authorizeScoped(
    {
      input,
      resourceKind: 'open_events.organization',
      allowedKinds: ['system_job'],
      resolveTarget: (_parsed, _entity, trusted) => ({ id: trusted.organizationId, ...trusted }),
      lock: 'none',
      scopeSource: { job: true },
    },
    rawInput,
    ctx,
    em,
  )
  return {
    scope: { tenantId: authorized.tenantId, organizationId: authorized.organizationId },
    parsed: authorized.parsed,
  }
}

/** What closing entries left to do after commit: the charges' events and the paid fees to tell the organisers of. */
type ClosedFees = { afterCommits: Array<() => Promise<void>>; paidKept: OpenEventEntry[] }

/**
 * Cancels the open and accepted entries of an open event, cancels their unpaid fees (a paid one stays, DD-OE09) and
 * enqueues their e-mails; returns the ids.
 */
async function cancelEntriesOf(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: OpenEventsScope,
  openEvent: OpenEvent,
  at: Date,
  dispatchIds: Array<string | null>,
  fees: ClosedFees,
): Promise<string[]> {
  const rows = await em.find(
    OpenEventEntry,
    { ...scope, openEventId: openEvent.id, state: { $in: ['new', 'waiting', 'accepted'] }, deletedAt: null },
    { lockMode: LockMode.PESSIMISTIC_WRITE, orderBy: { createdAt: 'asc', id: 'asc' } },
  )
  if (rows.length === 0) return []
  for (const row of rows) {
    await assertTransition(entryTransitions, row.state, 'cancelled')
    row.state = 'cancelled'
    row.waitingSince = null
    row.closedAt = at
    row.updatedAt = at
    const fee = await closeEntryFee(ctx, em, row, { reason: 'event_cancelled', signupClosesAt: null, now: at })
    if (fee.afterCommit) fees.afterCommits.push(fee.afterCommit)
    if (fee.paidKept) fees.paidKept.push(row)
  }
  await em.flush()
  const mail = await clubMailFacts(ctx.container, scope)
  const categories = await em.find(OpenEventCategory, { ...scope, openEventId: openEvent.id })
  const fact = await clubEventFact(ctx.container, scope, openEvent.clubEventId, em)
  if (!mail.publicSlug) return rows.map((row) => row.id)
  for (const row of rows) {
    const contact = await decryptedEntry(em, scope, row.id)
    const category = categories.find((entry) => entry.id === row.categoryId)
    if (!contact?.contactEmail || !category) continue
    dispatchIds.push(
      await enqueueEntrantMail(ctx.container, em, scope, {
        entryId: row.id,
        template: 'event_cancelled',
        event: 'event_cancelled',
        params: {
          entryId: row.id,
          clubSlug: mail.publicSlug,
          eventName: fact?.name ?? '—',
          categoryName: category.name,
        },
        email: contact.contactEmail,
        locale: entrantLocale(row.locale, mail.locale),
      }),
    )
  }
  return rows.map((row) => row.id)
}

const cancelForEventCommand: CommandHandler<Record<string, unknown>, CancelForEventResult> = {
  id: 'open_events.entries.cancel_for_event',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const dispatchIds: Array<string | null> = []
    const fees: ClosedFees = { afterCommits: [], paidKept: [] }
    const now = new Date()
    const { scope, ids } = await inWriteTransaction(ctx, 'open_events.entries.cancel_for_event', async (em) => {
      const { scope, parsed } = await authorizeSystem(cancelForEventSchema, rawInput, ctx, em)
      const openEvent = await em.findOne(OpenEvent, { ...scope, clubEventId: parsed.clubEventId, deletedAt: null })
      if (!openEvent?.cancelledAt) return { scope, ids: [] as string[] }
      return { scope, ids: await cancelEntriesOf(ctx, em, scope, openEvent, now, dispatchIds, fees) }
    })
    await afterClosedFees(ctx, scope, fees)
    await publishDispatches(ctx.container, scope, dispatchIds)
    for (const id of ids) await emitAfterCommit('open_events.entry.cancelled', scope, { id })
    return { cancelled: ids.length }
  },
}

// --- Retention jobs (DD-OE13, R27, R28) ---

const jobSchema = z.object({ now: z.iso.datetime({ offset: true }).optional() }).strict()

export type RetentionJobResult = {
  now: string
  counts: {
    deleted: number
    retired: number
    linksPurged: number
    cancelled: number
    placesFreed: number
  }
}

/** R27: unconfirmed entries sent at or before 24 hours ago are deleted with their links. */
async function deleteUnconfirmed(em: EntityManager, scope: OpenEventsScope, at: Date): Promise<number> {
  const rows = await em.find(
    OpenEventEntry,
    { ...scope, state: 'unconfirmed', createdAt: { $lte: unconfirmedCutoff(at) } },
    { fields: ['id'], limit: 1000 },
  )
  return deleteEntries(
    em,
    scope,
    rows.map((row) => row.id),
  )
}

const expireUnconfirmedCommand: CommandHandler<Record<string, unknown>, RetentionJobResult> = {
  id: 'open_events.entries.expire_unconfirmed',
  isUndoable: false,
  async execute(rawInput, ctx) {
    return inWriteTransaction(ctx, 'open_events.entries.expire_unconfirmed', async (em) => {
      const { scope, parsed } = await authorizeSystem(jobSchema, rawInput, ctx, em)
      const at = parsed.now ? new Date(parsed.now) : new Date()
      const deleted = await deleteUnconfirmed(em, scope, at)
      return {
        now: at.toISOString(),
        counts: { deleted, retired: 0, linksPurged: 0, cancelled: 0, placesFreed: 0 },
      }
    })
  },
}

const dailyCommand: CommandHandler<Record<string, unknown>, RetentionJobResult> = {
  id: 'open_events.entries.daily',
  isUndoable: false,
  async execute(rawInput, ctx) {
    // DD-OE03: the facts of every open event are read again first, so a missed club event change costs at most a day.
    const trusted = trustedScopeOf(ctx)
    if (trusted) {
      const em = ctx.container.resolve<EntityManager>('em').fork()
      const rows = await em.find(OpenEvent, { ...trusted, deletedAt: null }, { fields: ['id', 'clubEventId'] })
      for (const row of rows) await syncClubEvent(ctx.container, trusted, row.clubEventId)
    }
    const dispatchIds: Array<string | null> = []
    const cancelledIds: string[] = []
    const fees: ClosedFees = { afterCommits: [], paidKept: [] }
    const result = await inWriteTransaction(ctx, 'open_events.entries.daily', async (em) => {
      const { scope, parsed } = await authorizeSystem(jobSchema, rawInput, ctx, em)
      const at = parsed.now ? new Date(parsed.now) : new Date()
      const deleted = await deleteUnconfirmed(em, scope, at)
      // A cancellation the subscriber missed: the entries of a cancelled event are closed and e-mailed now.
      const cancelledEvents = await em.find(OpenEvent, { ...scope, deletedAt: null, cancelledAt: { $ne: null } })
      for (const openEvent of cancelledEvents) {
        cancelledIds.push(...(await cancelEntriesOf(ctx, em, scope, openEvent, at, dispatchIds, fees)))
      }
      let retired = 0
      for (const openEvent of await endedOpenEvents(em, scope, eventRetentionCutoff(at))) {
        retired += await retireEventEntries(em, scope, openEvent.id, at)
      }
      const linksPurged =
        (await confirmationLinks(ctx.container).purgeDead(em, scope, at)) +
        (await entryLinks(ctx.container).purgeDead(em, scope, at))
      return {
        scope,
        value: {
          now: at.toISOString(),
          counts: { deleted, retired, linksPurged, cancelled: cancelledIds.length, placesFreed: 0 },
        },
      }
    })
    const { scope, value } = result
    await afterClosedFees(ctx, scope, fees)
    await publishDispatches(ctx.container, scope, dispatchIds)
    for (const id of cancelledIds) await emitAfterCommit('open_events.entry.cancelled', scope, { id })
    try {
      value.counts.placesFreed = (await announceFreedPlaces(ctx.container, scope)).length
    } catch {
      // A failed notice is retried by the next day's run; the waiting list shows the places anyway.
    }
    return value
  },
}

// --- The entrant's erasure (`entrant-data --erase`, REQ-OE16) ---

const eraseSchema = z.object({ email: z.string().trim().min(3).max(254) }).strict()

export type EraseEntrantResult = OpenEventsScope & {
  deleted: number
  deliveries: number
  freedCategories: string[]
  /** The `payments` charges of the erased entries, kept under R1 with their encrypted payer label. */
  chargesKept: string[]
}

/**
 * `open_events.entries.erase_entrant` (operator only, job context): every entry of the address in the club is deleted
 * with its links at once (not 30 days after the event), and the deliveries sent to the address lose it
 * (`eraseAddressDeliveries`, the enrolment helper). Entry fees stay as `payments` charges under R1 (`chargesKept`).
 */
const eraseEntrantCommand: CommandHandler<Record<string, unknown>, EraseEntrantResult> = {
  id: 'open_events.entries.erase_entrant',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'open_events.entries.erase_entrant', async (em) => {
      const { scope, parsed } = await authorizeSystem(eraseSchema, rawInput, ctx, em)
      const rows = await em.find(
        OpenEventEntry,
        { ...scope, emailKey: emailKey(scope, parsed.email) },
        { fields: ['id', 'state', 'categoryId', 'chargeId'] },
      )
      // R1: the fee charges stay in `payments` (accounting, Art. 17(3)(b)); the operator is told which.
      const chargesKept = rows.flatMap((row) => (row.chargeId ? [row.chargeId] : []))
      const freed = [...new Set(rows.filter((row) => row.state === 'accepted').map((row) => row.categoryId))]
      const deleted = await deleteEntries(
        em,
        scope,
        rows.map((row) => row.id),
      )
      const deliveries = await eraseAddressDeliveries(em, scope, parsed.email)
      return { scope, value: { ...scope, deleted, deliveries, freedCategories: freed, chargesKept } }
    })
    try {
      if (result.value.freedCategories.length > 0) {
        await announceFreedPlaces(ctx.container, result.scope, result.value.freedCategories)
      }
    } catch {
      // The daily job announces the place anyway.
    }
    return result.value
  },
  buildLog: ({ result }) => ({
    actionLabel: 'Erase an entrant by e-mail',
    resourceKind: 'open_events.organization',
    resourceId: result.organizationId,
    tenantId: result.tenantId,
    organizationId: result.organizationId,
    context: { actingRole: 'system', deleted: result.deleted, deliveries: result.deliveries },
    replayable: false,
  }),
}

registerCommand(submitCommand)
registerCommand(confirmCommand)
registerCommand(withdrawCommand)
registerCommand(withdrawForEntrantCommand)
registerCommand(resendCommand('confirmation'))
registerCommand(resendCommand('link'))
registerCommand(acceptCommand)
registerCommand(waitCommand)
registerCommand(rejectCommand)
registerCommand(addCommand)
registerCommand(recordFeeCommand)
registerCommand(cancelFeeCommand)
registerCommand(cancelForEventCommand)
registerCommand(expireUnconfirmedCommand)
registerCommand(dailyCommand)
registerCommand(eraseEntrantCommand)
