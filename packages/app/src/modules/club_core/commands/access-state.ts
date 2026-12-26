// `club_core.access_state.set` (club access state spec *API, Command, and Error Contracts*, REQ-AS01, REQ-AS03,
// DD-AS04; Q-AS02 approved by the owner on #1529, 2026-12-13): the one public way to set or clear a club's access
// state. Only a writer's club job reaches it (a `system_job` grant for the club, `jobCommandContext`), never a club
// user — not even the club administrator. In one transaction it upserts the club's row (or soft-deletes it for `state:
// null`), lets `lib/access-state.ts` decide which sent-notice timestamps the new state clears, and — unless the writer
// passes `notify: false` — decides the club notices due on the club's "today" (`lib/access-notices.ts`): an end
// reminder only while the instance may act, a restriction notice only while restrictions are active (DD-AS05). It
// enqueues them, records their timestamps and publishes them after the commit. The state write itself is never gated.
// One audit entry in the club's tenant when something changed or a notice went out; not undoable.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import { authorizeScoped } from '@/modules/foundation'
import { ClubAccessState } from '../data/entities'
import { accessStateSetSchema } from '../data/validators'
import { dueAccessNotices, noticeStampField, type AccessNoticeKind } from '../lib/access-notices'
import {
  clubTodayIn,
  instanceMayAct,
  nextAccessState,
  restrictionCauseOf,
  restrictionsActive,
  type AccessStateInput,
  type StoredAccessState,
} from '../lib/access-state'
import { enqueueAccessNotice, publishAccessNotices, type AccessNoticeOutcome } from '../services/access-notices'
import { storedStateOf } from '../services/access-state'
import type { ClubCoreSettingsService } from '../services/settings'
import { inWriteTransaction } from './shared'

/** The audit resource kind of a club's access state. */
export const ACCESS_STATE_RESOURCE_KIND = 'club_core.access_state'

export type SetAccessStateResult = {
  tenantId: string
  organizationId: string
  stateId: string | null
  source: string
  state: AccessStateInput | null
  /** False when the stored state already equalled the input. */
  changed: boolean
  notices: AccessNoticeOutcome[]
  actingRole: ActingRole
}

function assign(row: ClubAccessState, source: string, next: StoredAccessState, now: Date): void {
  row.source = source
  row.status = next.status
  row.termEndsOn = next.termEndsOn
  row.firstPaidMonth = next.firstPaidMonth
  row.priceGuaranteedUntil = next.priceGuaranteedUntil
  row.contactEmail = next.contactEmail
  row.restrictionStage = next.restriction?.stage ?? null
  row.restrictionCause = next.restriction ? restrictionCauseOf(next.restriction) : null
  row.restrictionStartedOn = next.restriction?.startedOn ?? null
  row.readOnlyFrom = next.restriction?.readOnlyFrom ?? null
  row.deletionDate = next.restriction?.deletionDate ?? null
  row.ending30SentAt = next.ending30SentAt
  row.ending7SentAt = next.ending7SentAt
  row.graceNoticeSentAt = next.graceNoticeSentAt
  row.readOnlyNoticeSentAt = next.readOnlyNoticeSentAt
  row.deletion30SentAt = next.deletion30SentAt
  row.deletion7SentAt = next.deletion7SentAt
  row.updatedAt = now
}

const setAccessStateCommand: CommandHandler<Record<string, unknown>, SetAccessStateResult> = {
  id: 'club_core.access_state.set',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const result = await inWriteTransaction(ctx, 'club_core.access_state.set', async (em: EntityManager) => {
      const authorized = await authorizeScoped(
        {
          input: accessStateSetSchema,
          resourceKind: ACCESS_STATE_RESOURCE_KIND,
          allowedKinds: ['system_job'],
          resolveTarget: (_parsed, _entity, scope) => ({ id: scope.organizationId, ...scope }),
          lock: 'none',
          scopeSource: { job: true },
        },
        rawInput,
        ctx,
        em,
      )
      const club = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
      const input = authorized.parsed
      const now = new Date()
      let row = await em.findOne(
        ClubAccessState,
        { ...club, deletedAt: null },
        { lockMode: LockMode.PESSIMISTIC_WRITE },
      )
      const plan = nextAccessState(row ? storedStateOf(row) : null, input.state)
      const notices: AccessNoticeOutcome[] = []
      if (!plan.next) {
        if (row) {
          row.deletedAt = now
          row.updatedAt = now
        }
      } else {
        if (!row) {
          row = em.create(ClubAccessState, { ...club, source: input.source, status: plan.next.status })
          em.persist(row)
        }
        if (plan.changed) assign(row, input.source, plan.next, now)
        if (input.notify !== false) {
          const settings = await ctx.container.resolve<ClubCoreSettingsService>('clubCoreSettings').get(club, em)
          const today = clubTodayIn(now, settings.values.timezone)
          const due: AccessNoticeKind[] = dueAccessNotices(plan.next, today, {
            mayAct: instanceMayAct(process.env),
            restrictionsActive: restrictionsActive(process.env),
          })
          for (const kind of due) {
            // Flushed first so the dispatch source names a stored row.
            await em.flush()
            notices.push(
              await enqueueAccessNotice(ctx.container, em, {
                stateId: row.id,
                club,
                locale: settings.values.defaultLocale,
                today,
                kind,
                state: plan.next,
              }),
            )
            row[noticeStampField(kind)] = now
            row.updatedAt = now
          }
        }
      }
      await em.flush()
      return {
        ...club,
        stateId: row?.id ?? null,
        source: input.source,
        state: input.state,
        changed: plan.changed,
        notices,
        actingRole: authorized.actingRole,
      }
    })
    await publishAccessNotices(
      ctx.container,
      { tenantId: result.tenantId, organizationId: result.organizationId },
      result.notices.flatMap((notice) => notice.dispatchIds),
    )
    return result
  },
  async buildLog({ result }) {
    if (!result.stateId || (!result.changed && result.notices.length === 0)) return null
    const { translate } = await resolveTranslations()
    return {
      actionLabel: translate('club_core.audit.accessState.set', 'Set the club access state'),
      resourceKind: ACCESS_STATE_RESOURCE_KIND,
      resourceId: result.stateId,
      tenantId: result.tenantId,
      organizationId: result.organizationId,
      context: {
        actingRole: result.actingRole,
        source: result.source,
        changed: result.changed,
        state: result.state,
        notices: result.notices.map((notice) => ({ kind: notice.kind, recipients: notice.recipients })),
      },
      // No redo input: the raw input holds a contact e-mail address (#1664).
      replayable: false,
    }
  },
}

registerCommand(setAccessStateCommand)
