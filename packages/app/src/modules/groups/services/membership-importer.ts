// The `groups` side of the bulk import's group column (club spec REQ-036, DD-38, D-026; #65). `people` owns the contract
// (`people/services/membership-importer.ts`) and resolves it with `hasRegistration`; `groups` registers it in `di.ts`
// under the token `people` names, so the dependency stays `groups` → `people`. A name resolves to a live, active group
// of the club only when exactly one has it (`matchGroupNames`); a group is never created. A membership is written
// through the `groups.memberships.create` command nested in the import's transaction, so its scope check, overlap
// rule, audit entry and (deferred) events are the command's own.
//
// The undo of an import (#2102): `importUndoFacts` tells, per created person, whether a membership the import created
// was used since (the rule of `groups.memberships.delete`: one that has not started, or a started one `activities`
// reports as never used, may go) and whether the person has any other membership; `removeImportedMemberships` then
// removes the import's memberships through `groups.memberships.delete`, nested in the undo's transaction.
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { editedSinceCreated } from '@vereino/core'
import type {
  ImportMembershipOutcome,
  ImportUndoMembershipFacts,
  MembershipImporter,
} from '../../people/services/membership-importer'
import { groupsErrors } from '../api/errors'
import type { MembershipCommandResult } from '../commands/memberships'
import { emitGroupsSideEffects, lockGroup, membershipEvents } from '../commands/shared'
import { Group, GroupMembership } from '../data/entities'
import { firstOverlapping, matchGroupNames, mayRemoveMembership } from '../lib/groups-rules'
import { clubToday } from './club-clock'
import { findPersons } from './directory'
import { groupUsageContract } from './group-usage'

/** The token `people` reads (`GROUPS_MEMBERSHIP_IMPORTER` in `people/services/membership-importer.ts`). */
export const GROUPS_MEMBERSHIP_IMPORTER = 'groups.membershipImporter'

export const membershipImporter: MembershipImporter = {
  async resolveGroups(em, scope, names) {
    if (names.length === 0) return new Map()
    const groups = await em.find(
      Group,
      { tenantId: scope.tenantId, organizationId: scope.organizationId, deletedAt: null, isActive: true },
      { fields: ['id', 'name'] },
    )
    return matchGroupNames(names, groups)
  },

  async ensureParticipantMemberships(ctx, scope, items) {
    const em = ctx.transactionalEm
    if (!em) throw new Error('[internal] the membership import runs inside the caller transaction')
    const bus = ctx.container.resolve<CommandBus>('commandBus')
    const persons = await findPersons(ctx.container, scope, [...new Set(items.map((item) => item.personId))], em)
    const created: GroupMembership[] = []
    const outcomes = new Map<string, ImportMembershipOutcome>()
    for (const item of items) {
      if (!persons.has(item.personId)) {
        outcomes.set(item.key, { status: 'person_missing' })
        continue
      }
      // The group's row lock first, as every membership write takes it, so the check below cannot race a write.
      const group = await lockGroup(em, scope, item.groupId)
      if (!group) {
        outcomes.set(item.key, { status: 'group_not_found' })
        continue
      }
      // The command refuses an overlapping live membership of the same person, group and role (409); such a
      // membership already places the participant in the group, so it counts as done.
      const live = await em.find(
        GroupMembership,
        { ...scope, groupId: item.groupId, personId: item.personId, role: 'participant', deletedAt: null },
        { fields: ['id', 'validFrom', 'validTo'] },
      )
      const existing = firstOverlapping(
        { validFrom: item.validFrom, validTo: null },
        live.map((row) => ({ id: row.id, validFrom: row.validFrom, validTo: row.validTo ?? null })),
      )
      if (existing) {
        outcomes.set(item.key, { status: 'existed', membershipId: existing.id })
        continue
      }
      const { result } = await bus.execute<unknown, MembershipCommandResult>('groups.memberships.create', {
        input: { groupId: item.groupId, personId: item.personId, role: 'participant', validFrom: item.validFrom },
        ctx,
      })
      created.push(result.entity)
      outcomes.set(item.key, { status: 'created', membershipId: result.entity.id })
    }
    return {
      outcomes,
      async emitSideEffects() {
        for (const row of created) await emitGroupsSideEffects(ctx, row, 'created', membershipEvents)
      },
    }
  },

  async importUndoFacts(ctx, scope, input) {
    const em = ctx.transactionalEm
    if (!em) throw new Error('[internal] the import undo reads inside the caller transaction')
    const facts: ImportUndoMembershipFacts = { usedMemberships: [], personsWithOtherMemberships: [] }
    const imported = new Set(input.membershipIds)
    const where = [
      ...(input.personIds.length > 0 ? [{ personId: { $in: [...input.personIds] } }] : []),
      ...(imported.size > 0 ? [{ id: { $in: [...imported] } }] : []),
    ]
    if (where.length === 0) return facts
    // Removed rows too: the departure contributor counts every membership the person ever had as history.
    const rows = await em.find(GroupMembership, { ...scope, $or: where }, { orderBy: { id: 'asc' } })
    const created = new Set(input.personIds)
    const others = new Set<string>()
    const today = await clubToday(ctx.container, scope, undefined, em)
    const usage = groupUsageContract(ctx.container)
    for (const row of rows) {
      if (!imported.has(row.id)) {
        if (created.has(row.personId)) others.add(row.personId)
        continue
      }
      // A membership of the import removed since (the undo of its own entry) is gone already.
      if (row.deletedAt) continue
      if (editedSinceCreated(row)) {
        facts.usedMemberships.push({ membershipId: row.id, personId: row.personId })
        continue
      }
      let used: boolean | null = null
      if (row.validFrom <= today && usage) {
        try {
          used = await usage.membershipUsed(em, {
            ...scope,
            groupId: row.groupId,
            personId: row.personId,
            from: row.validFrom,
            to: row.validTo ?? null,
          })
        } catch {
          return groupsErrors.throw('group_usage_failed')
        }
      }
      if (!mayRemoveMembership(row, today, used)) {
        facts.usedMemberships.push({ membershipId: row.id, personId: row.personId })
      }
    }
    facts.personsWithOtherMemberships = [...others]
    return facts
  },

  async removeImportedMemberships(ctx, scope, membershipIds) {
    const em = ctx.transactionalEm
    if (!em) throw new Error('[internal] the import undo runs inside the caller transaction')
    const bus = ctx.container.resolve<CommandBus>('commandBus')
    const live =
      membershipIds.length > 0
        ? await em.find(
            GroupMembership,
            { ...scope, id: { $in: [...membershipIds] }, deletedAt: null },
            { orderBy: { id: 'asc' } },
          )
        : []
    const removed: GroupMembership[] = []
    for (const row of live) {
      const { result } = await bus.execute<unknown, MembershipCommandResult>('groups.memberships.delete', {
        input: { id: row.id, expectedUpdatedAt: row.updatedAt.toISOString() },
        ctx,
      })
      removed.push(result.entity)
    }
    return {
      removedIds: removed.map((row) => row.id),
      async emitSideEffects() {
        for (const row of removed) await emitGroupsSideEffects(ctx, row, 'deleted', membershipEvents)
      },
    }
  },
}
