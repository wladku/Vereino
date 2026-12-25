// "All clubs" (guardian account spec phase 3, J-GA04, BR-GA9, DD-GA08; #1141): the combined things to do and agenda of
// the caller's own account. The account comes only from the session user's own row (DD-GA03); for each club of it the
// modules' optional contributors `account_links.allClubs.<module>` run once, in that club's trusted scope, as that
// club's own user, in a request container of their own — so a club's part is computed with that club's grants and
// features, read as they are now (a guardian who lost the role in a club sees nothing of it there), and nothing cached
// for one club reaches another. A club whose contributor fails is answered as `unavailable`; the other clubs still answer. So is a club
// restricted by its lapsed pilot when the club's own user holds no `club_admin` there (#1262): nothing of it is read. Answers carry
// each club's display data and the caller's own items only; `account_id` never leaves.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { DEFAULT_VOCABULARY, type ClubAccent, type VocabularyId } from '@vereino/core'
import { messageVocabulary } from '@/modules/foundation'
import type { ClubScope } from '../data/queries'
import {
  ALL_CLUBS_MODULES,
  actionOf,
  allClubsContributorToken,
  calendarEntryOf,
  checkedList,
  holdsCurrentGrant,
  mergeAgenda,
  type AllClubsAction,
  type AllClubsCalendarEntry,
  type AllClubsWindow,
} from '../lib/all-clubs'
import type { MembershipRow } from '../lib/rules'
import { clubReadRefused } from './club-access'
import { clubsOfAccount, type AccountClub } from './links'

const logger = createLogger('account_links').child({ component: 'all-clubs' })

/**
 * What a contributor gets for one club: a command context of that club's own user in that club's scope (no request,
 * no other club's ids), and a feature check of that user in that club. The contributor re-checks the features its
 * own routes require (`holds`) and answers nothing without them.
 */
export type AllClubsSubject = {
  ctx: CommandRuntimeContext & { auth: { sub: string; tenantId: string; orgId: string } }
  scope: ClubScope
  userId: string
  now: Date
  holds(features: readonly string[]): Promise<boolean>
}

/**
 * The optional DI contributor of a module (`account_links.allClubs.<module>`, DD-GA08), registered in the module's
 * `di.ts`; `account_links` reads it with `hasRegistration` and never imports the module. Each answer is checked
 * against the shapes of `lib/all-clubs.ts`: anything else is dropped.
 */
export type AllClubsContributor = {
  actions?(subject: AllClubsSubject): Promise<readonly AllClubsAction[]>
  calendar?(subject: AllClubsSubject, window: AllClubsWindow): Promise<readonly AllClubsCalendarEntry[]>
}

/** The club fields every answer carries. */
export type AllClubsClub = {
  membershipId: string
  name: string
  shortName: string
  accent: ClubAccent | null
  current: boolean
  state: 'ok' | 'unavailable'
  /**
   * The club's words for people (section vocabulary spec REQ-SV10, #1683), resolved in that club's own scope; the base
   * words (`sport`) for an unavailable club, of which nothing is read.
   */
  vocabulary: VocabularyId
}

function scopeOf(row: { tenantId: string; organizationId: string }): ClubScope {
  return { tenantId: row.tenantId, organizationId: row.organizationId }
}

/** The subject of one club: its own user in its own scope, in a request container of its own. */
async function subjectOf(row: MembershipRow, now: Date): Promise<AllClubsSubject> {
  const container = await createRequestContainer()
  const scope = scopeOf(row)
  const ctx: AllClubsSubject['ctx'] = {
    container,
    auth: { sub: row.userId, tenantId: row.tenantId, orgId: row.organizationId, roles: [] },
    organizationScope: null,
    selectedOrganizationId: row.organizationId,
    organizationIds: [row.organizationId],
  }
  return {
    ctx,
    scope,
    userId: row.userId,
    now,
    // The current grants of this club's user, never a cached answer (BR-GA9, `holdsCurrentGrant`).
    holds: (features) =>
      holdsCurrentGrant(
        container.resolve<RbacService>('rbacService'),
        container.resolve<EntityManager>('em').fork(),
        row.userId,
        features,
        scope,
      ),
  }
}

function contributorsOf(container: AwilixContainer): AllClubsContributor[] {
  return ALL_CLUBS_MODULES.map(allClubsContributorToken)
    .filter((token) => container.hasRegistration(token))
    .map((token) => container.resolve<AllClubsContributor>(token))
}

function clubOf(
  club: AccountClub,
  state: AllClubsClub['state'],
  vocabulary: VocabularyId = DEFAULT_VOCABULARY,
): AllClubsClub {
  return {
    membershipId: club.row.id,
    name: club.display.name,
    shortName: club.display.shortName,
    accent: club.display.accent,
    current: club.current,
    state,
    vocabulary,
  }
}

/** Runs `read` for one club; a throw marks the club unavailable (BR-GA9) and is logged without personal data. */
async function perClub<T>(club: AccountClub, label: string, read: () => Promise<T>): Promise<T | null> {
  try {
    return await read()
  } catch (error: unknown) {
    logger.warn('A club of a linked account could not be read', {
      label,
      tenantId: club.row.tenantId,
      err: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Reads one club as its own subject; null (unavailable) when the read throws or the pilot register refuses the club's
 * user while the club is lapsed (#1262) — then no contributor runs.
 */
async function readClub<T>(
  club: AccountClub,
  label: string,
  now: Date,
  read: (subject: AllClubsSubject) => Promise<T>,
): Promise<{ value: T; vocabulary: VocabularyId } | null> {
  return perClub(club, label, async () => {
    const subject = await subjectOf(club.row, now)
    if (await clubReadRefused(subject.ctx.container, subject.scope, subject.userId)) return null
    const [value, vocabulary] = await Promise.all([
      read(subject),
      // Each club's part in that club's words, read in that club's own container and scope (REQ-SV10).
      messageVocabulary(subject.ctx.container, subject.scope, { club: true }),
    ])
    return { value, vocabulary: vocabulary ?? DEFAULT_VOCABULARY }
  })
}

export type AllClubsActionsAnswer = { clubs: Array<AllClubsClub & { items: AllClubsAction[] }> }

/** `GET /api/account_links/all/actions`: what needs action in each club of the caller's own account. */
export async function allClubsActions(
  container: AwilixContainer,
  scope: ClubScope,
  userId: string,
  now: Date = new Date(),
): Promise<AllClubsActionsAnswer> {
  const clubs = await clubsOfAccount(container, scope, userId)
  const answers = await Promise.all(
    clubs.map(async (club) => {
      const read = await readClub(club, 'actions', now, async (subject) => {
        const lists = await Promise.all(
          contributorsOf(subject.ctx.container).map(async (contributor) =>
            contributor.actions ? checkedList(await contributor.actions(subject), actionOf) : [],
          ),
        )
        return lists.flat()
      })
      return read === null
        ? { ...clubOf(club, 'unavailable'), items: [] }
        : { ...clubOf(club, 'ok', read.vocabulary), items: read.value }
    }),
  )
  return { clubs: answers }
}

export type AllClubsCalendarItem = AllClubsCalendarEntry & { membershipId: string; clubShortName: string }

export type AllClubsCalendarAnswer = {
  from: string
  to: string
  clubs: AllClubsClub[]
  items: AllClubsCalendarItem[]
}

/** `GET /api/account_links/all/calendar`: the sessions of the caller and their wards in every club of the account. */
export async function allClubsCalendar(
  container: AwilixContainer,
  scope: ClubScope,
  userId: string,
  window: AllClubsWindow,
  now: Date = new Date(),
): Promise<AllClubsCalendarAnswer> {
  const clubs = await clubsOfAccount(container, scope, userId)
  const answers = await Promise.all(
    clubs.map(async (club) => {
      const read = await readClub(club, 'calendar', now, async (subject) => {
        const lists = await Promise.all(
          contributorsOf(subject.ctx.container).map(async (contributor) =>
            contributor.calendar ? checkedList(await contributor.calendar(subject, window), calendarEntryOf) : [],
          ),
        )
        return lists.flat()
      })
      const items = (read?.value ?? []).map((entry) => ({
        ...entry,
        membershipId: club.row.id,
        clubShortName: club.display.shortName,
      }))
      return { club: read === null ? clubOf(club, 'unavailable') : clubOf(club, 'ok', read.vocabulary), items }
    }),
  )
  return {
    from: window.from,
    to: window.to,
    clubs: answers.map((answer) => answer.club),
    items: mergeAgenda(answers.flatMap((answer) => answer.items)),
  }
}
