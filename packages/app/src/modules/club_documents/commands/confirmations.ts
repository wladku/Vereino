// `club_documents.confirmations.confirm` (participation declarations spec *API* row confirm; REQ-PD03–PD05, REQ-PD02,
// DD-PD06; #1697): a guardian confirms the current version for one or several wards (1–10) in one action, an adult
// member for themself, channel `app`. Each subject gets one append-only row (version, number, hash, subject, confirmer,
// role, channel, times, locale); a repeat is idempotent (the existing row answers `created: false`). The document row is
// read `FOR SHARE` and the version is checked inside the transaction, so a confirm that read version 1 cannot commit
// after version 2 was published (409 `club_documents_version_changed`). A subject the document no longer covers is
// skipped and reported; a subject the caller may not confirm for refuses the whole request (403
// `club_documents_not_confirmer`). Not undoable: the log is append-only.
import { randomUUID } from 'node:crypto'
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { calendarDateInZone } from '@vereino/core'
import { authorizeScoped, scopeContract } from '@/modules/foundation'
import { clubDocumentsErrors } from '../api/errors'
import { ClubDocument, ClubDocumentConfirmation, ClubDocumentVersion } from '../data/entities'
import { confirmSchema, paperSchema } from '../data/validators'
import { confirmerRole } from '../lib/confirmers'
import { managesGroup, paperDateProblem, paperInstant, staffReach } from '../lib/staff'
import { isAsking, scopeCovers } from '../lib/status'
import { activeGuardians, clubClock, findPersons, participantMemberships } from '../services/directory'
import { holdsAnyFeature } from '../services/staff'
import {
  CONFIRMATION_RESOURCE_KIND,
  afterCommit,
  documentsLog,
  documentsScope,
  inWriteTransaction,
  type DocumentsCommandResult,
} from './shared'

const CHANNEL_APP = 'app'

async function existingRow(
  em: EntityManager,
  where: { tenantId: string; organizationId: string; versionId: string; subjectPersonId: string; byPersonId: string },
) {
  return em.findOne(ClubDocumentConfirmation, { ...where, channel: CHANNEL_APP })
}

const confirmCommand: CommandHandler<Record<string, unknown>, DocumentsCommandResult> = {
  id: 'club_documents.confirmations.confirm',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const phase = async (em: EntityManager): Promise<DocumentsCommandResult> => {
      const grants = await scopeContract.resolve(ctx, { em })
      const callerId = grants.find((grant) => grant.kind === 'self')?.ids?.[0] ?? null
      // An account linked to no person (an administrator may be one) confirms for nobody.
      if (!callerId) return clubDocumentsErrors.throw('club_documents_not_confirmer')
      const { parsed, tenantId, organizationId } = await authorizeScoped(
        {
          input: confirmSchema,
          resourceKind: CONFIRMATION_RESOURCE_KIND,
          allowedKinds: ['self'],
          lock: 'none',
          resolveTarget: (input, _entity, scope) => ({ id: input.id, ...scope, personId: callerId }),
        },
        rawInput,
        ctx,
        em,
      )
      const scope = { tenantId, organizationId }
      const document = await em.findOne(
        ClubDocument,
        { id: parsed.id, ...scope, deletedAt: null, status: { $ne: 'draft' } },
        { lockMode: LockMode.PESSIMISTIC_READ },
      )
      if (!document) return clubDocumentsErrors.throw('club_documents_not_found')
      if (document.currentVersionId !== parsed.versionId) {
        return clubDocumentsErrors.throw('club_documents_version_changed', {
          currentVersionId: document.currentVersionId ?? null,
        })
      }
      const now = new Date()
      const { today } = await clubClock(ctx.container, scope, now, em)
      if (!isAsking({ status: document.status, validUntil: document.validUntil ?? null }, today)) {
        return clubDocumentsErrors.throw('club_documents_wrong_status')
      }
      const version = await em.findOne(ClubDocumentVersion, { id: parsed.versionId, ...scope, documentId: document.id })
      if (!version) return clubDocumentsErrors.throw('club_documents_version_changed')
      const subjectIds = [...new Set(parsed.subjectPersonIds)]
      const persons = await findPersons(ctx.container, scope, subjectIds, em)
      const guardians = await activeGuardians(ctx.container, scope, subjectIds, today, em)
      const memberships = await participantMemberships(ctx.container, scope, subjectIds, today, em)
      const roles = new Map<string, 'guardian' | 'self'>()
      for (const personId of subjectIds) {
        const person = persons.get(personId)
        const role = person
          ? confirmerRole(callerId, { personId, birthDate: person.birthDate }, guardians.get(personId) ?? [], today)
          : null
        // An unknown, other-club or foreign person reads as "not yours": the caller learns nothing about them.
        if (!role) return clubDocumentsErrors.throw('club_documents_not_confirmer')
        roles.set(personId, role)
      }
      const { locale } = await resolveTranslations()
      const confirmations: NonNullable<DocumentsCommandResult['confirmations']> = []
      const skipped: NonNullable<DocumentsCommandResult['skipped']> = []
      const created: ClubDocumentConfirmation[] = []
      for (const personId of subjectIds) {
        if (!scopeCovers(document, memberships.get(personId) ?? [])) {
          skipped.push({ subjectPersonId: personId, reason: 'not_in_scope' })
          continue
        }
        const key = { ...scope, versionId: version.id, subjectPersonId: personId, byPersonId: callerId }
        const existing = await existingRow(em, key)
        if (existing) {
          confirmations.push({ subjectPersonId: personId, confirmationId: existing.id, created: false })
          continue
        }
        // The id is set here, not by the column default at flush: the answer names it before the flush.
        const row = em.create(ClubDocumentConfirmation, {
          id: randomUUID(),
          ...scope,
          documentId: document.id,
          versionId: version.id,
          versionNumber: version.number,
          bodySha256: version.bodySha256,
          subjectPersonId: personId,
          byPersonId: callerId,
          recordedByPersonId: callerId,
          byRole: roles.get(personId) ?? null,
          guardianshipId: null,
          channel: CHANNEL_APP,
          confirmedAt: now,
          recordedAt: now,
          locale: locale.slice(0, 8),
        })
        em.persist(row)
        created.push(row)
        confirmations.push({ subjectPersonId: personId, confirmationId: row.id, created: true })
      }
      await em.flush()
      const actingRole = [...roles.values()].includes('guardian') ? ('guardian' as const) : ('self' as const)
      return {
        kind: 'confirmation' as const,
        id: document.id,
        status: 'recorded',
        updatedAt: now.toISOString(),
        scope,
        actingRole,
        before: null,
        after: {
          documentId: document.id,
          versionId: version.id,
          versionNumber: version.number,
          confirmationIds: created.map((row) => row.id),
          subjectPersonIds: created.map((row) => row.subjectPersonId),
          channel: CHANNEL_APP,
        },
        events: created.map((row) => ({
          id: 'club_documents.confirmation.recorded' as const,
          payload: { id: row.id, documentId: document.id, versionId: version.id, subjectPersonId: row.subjectPersonId },
        })),
        confirmations,
        skipped,
      }
    }
    // A parallel identical confirm met the unique index: a second run finds the row and answers it as existing.
    const label = 'club_documents.confirmations.confirm'
    const done = await inWriteTransaction(ctx, label, phase, () => inWriteTransaction(ctx, label, phase))
    await afterCommit(done)
    return done
  },
  buildLog: ({ result }) =>
    documentsLog(result, 'club_documents.audit.confirmations.confirm', 'Confirm a club document'),
}

const CHANNEL_PAPER = 'paper'

/**
 * `club_documents.confirmations.record_paper` (participation declarations spec *API* row confirm with `channel =
 * paper`, J-PD04, REQ-PD09, DD-PD09; phase 2, #1698): the club administrator, or the section coordinator for the
 * participants of their sections' groups, records that a signed paper was received — for a version of the document, with
 * the date on the paper (not after today, not before the version was published) and optionally the confirmer the paper
 * names (one of the subject's confirmers today), plus an optional note (encrypted). `recorded_by_person_id` is the staff
 * member. Route feature `club_documents.confirm` plus `club_documents.remind` or `.manage` (checked here). A subject
 * outside the document's scope or the caller's reach is skipped and reported as `not_in_scope`. Idempotent per
 * (version, subject, named confirmer, channel). Not undoable: the log is append-only, and the row shows who recorded it.
 */
const recordPaperCommand: CommandHandler<Record<string, unknown>, DocumentsCommandResult> = {
  id: 'club_documents.confirmations.record_paper',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const scope = await documentsScope(ctx)
    const parsedInput = paperSchema.safeParse(rawInput)
    if (!parsedInput.success) {
      return clubDocumentsErrors.throw('club_documents_invalid', { issues: parsedInput.error.issues })
    }
    const parsed = parsedInput.data
    if (!(await holdsAnyFeature(ctx, scope, ['club_documents.remind', 'club_documents.manage']))) {
      return clubDocumentsErrors.throw('club_documents_not_confirmer')
    }
    const phase = async (em: EntityManager): Promise<DocumentsCommandResult> => {
      const grants = await scopeContract.resolve(ctx, { em })
      const reach = staffReach(grants)
      const recorderId = grants.find((grant) => grant.kind === 'self')?.ids?.[0] ?? null
      // Staff who are no person of the club, and anyone below the coordinator, record nothing.
      if (!recorderId || (!reach.clubWide && reach.coordinatorSectionIds.size === 0)) {
        return clubDocumentsErrors.throw('club_documents_not_confirmer')
      }
      const document = await em.findOne(
        ClubDocument,
        { id: parsed.id, ...scope, deletedAt: null, status: 'published' },
        { lockMode: LockMode.PESSIMISTIC_READ },
      )
      if (!document) return clubDocumentsErrors.throw('club_documents_not_found')
      const version = await em.findOne(ClubDocumentVersion, { id: parsed.versionId, ...scope, documentId: document.id })
      if (!version) return clubDocumentsErrors.throw('club_documents_version_not_found')
      const now = new Date()
      const { today, timeZone } = await clubClock(ctx.container, scope, now, em)
      const publishedOn = calendarDateInZone(version.publishedAt, timeZone)
      const dateProblem = paperDateProblem(parsed.confirmedOn, publishedOn, today)
      if (dateProblem) {
        return clubDocumentsErrors.throw('club_documents_invalid', { field: 'confirmedOn', problem: dateProblem })
      }
      const subjectIds = [...new Set(parsed.subjectPersonIds)]
      const persons = await findPersons(ctx.container, scope, subjectIds, em)
      const guardians = await activeGuardians(ctx.container, scope, subjectIds, today, em)
      const memberships = await participantMemberships(ctx.container, scope, subjectIds, today, em)
      const byPersonId = parsed.byPersonId ?? null
      const confirmations: NonNullable<DocumentsCommandResult['confirmations']> = []
      const skipped: NonNullable<DocumentsCommandResult['skipped']> = []
      const created: ClubDocumentConfirmation[] = []
      const { locale } = await resolveTranslations()
      for (const personId of subjectIds) {
        const rows = memberships.get(personId) ?? []
        const reached = rows.filter((row) => managesGroup(reach, { id: row.groupId, sectionId: row.sectionId }))
        const person = persons.get(personId)
        if (!person || reached.length === 0 || !scopeCovers(document, reached)) {
          skipped.push({ subjectPersonId: personId, reason: 'not_in_scope' })
          continue
        }
        const role = byPersonId
          ? confirmerRole(byPersonId, { personId, birthDate: person.birthDate }, guardians.get(personId) ?? [], today)
          : null
        // The paper names someone who may not confirm for this subject: refuse the whole request at the field.
        if (byPersonId && !role) return clubDocumentsErrors.throw('club_documents_invalid', { field: 'byPersonId' })
        const existing = await em.findOne(ClubDocumentConfirmation, {
          ...scope,
          versionId: version.id,
          subjectPersonId: personId,
          byPersonId,
          channel: CHANNEL_PAPER,
        })
        if (existing) {
          confirmations.push({ subjectPersonId: personId, confirmationId: existing.id, created: false })
          continue
        }
        const row = em.create(ClubDocumentConfirmation, {
          id: randomUUID(),
          ...scope,
          documentId: document.id,
          versionId: version.id,
          versionNumber: version.number,
          bodySha256: version.bodySha256,
          subjectPersonId: personId,
          byPersonId,
          recordedByPersonId: recorderId,
          byRole: role,
          guardianshipId: null,
          channel: CHANNEL_PAPER,
          confirmedAt: paperInstant(parsed.confirmedOn),
          recordedAt: now,
          locale: locale.slice(0, 8),
          note: parsed.note ? parsed.note : null,
        })
        em.persist(row)
        created.push(row)
        confirmations.push({ subjectPersonId: personId, confirmationId: row.id, created: true })
      }
      await em.flush()
      return {
        kind: 'confirmation' as const,
        id: document.id,
        status: 'recorded',
        updatedAt: now.toISOString(),
        scope,
        actingRole: reach.clubWide ? 'club_admin' : 'coordinator',
        before: null,
        // Ids only: the note is personal free text and stays out of the audit log.
        after: {
          documentId: document.id,
          versionId: version.id,
          versionNumber: version.number,
          confirmationIds: created.map((row) => row.id),
          subjectPersonIds: created.map((row) => row.subjectPersonId),
          byPersonId,
          channel: CHANNEL_PAPER,
        },
        events: created.map((row) => ({
          id: 'club_documents.confirmation.recorded' as const,
          payload: { id: row.id, documentId: document.id, versionId: version.id, subjectPersonId: row.subjectPersonId },
        })),
        confirmations,
        skipped,
      }
    }
    const label = 'club_documents.confirmations.record_paper'
    const done = await inWriteTransaction(ctx, label, phase, () => inWriteTransaction(ctx, label, phase))
    await afterCommit(done)
    return done
  },
  buildLog: ({ result }) =>
    documentsLog(result, 'club_documents.audit.confirmations.paper', 'Record a paper confirmation'),
}

registerCommand(confirmCommand)
registerCommand(recordPaperCommand)
