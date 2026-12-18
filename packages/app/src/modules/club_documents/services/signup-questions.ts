// The question contributor `enrolment.questions.club_documents` (participation declarations spec REQ-PD11, J-PD08,
// *Reuse and Ownership Map* → Sign-up, phase 3; DD-J17 of the sign-up form spec; #1699). `enrolment` calls it in the
// scope its slug lookup (the form) or the application (afterwards) already narrowed to; it makes no lookup of its own:
// - `questions`: one required yes/no per published, still asking club- or section-wide document of the form's section
//   (`lib/signup.ts`), keyed by the current version, labelled in the form's language with the version's title and
//   number, linked to the version's public text (`/p/[club]/documents/[versionId]`) and to be agreed to (only "yes"
//   answers it);
// - `store` (the submit's transaction): the versions answered "yes" go into `club_documents_signup_answers` with the
//   submit time and the version's hash — the exact version the form showed, also when a newer one was published
//   between the submit's check and this write, as long as its document is still a published club-wide document or a
//   section-wide one of this section (`signupAnswerAllowed`);
// - `answers` (the review page): each stored document with its title and version;
// - `clear` (anonymisation and deletion of applications): deletes their rows;
// - `accepted` (the acceptance's transaction): records a confirmation with channel `signup` per stored version for
//   the accepted participant, from the guardian of a child's application or the adult applicant themself, confirmed at
//   the submit time. A version superseded since then is still recorded (the confirmed text is the proof). Idempotent
//   per (version, subject, confirmer, channel).
// Not a command file, so `di.ts` may load it (lesson `di-reaches-no-command-file`).
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { renderLocalized } from '@/modules/foundation'
import type { EnrolmentQuestionsContributor } from '../../enrolment/services/questions'
import { ClubDocument, ClubDocumentConfirmation, ClubDocumentSignupAnswer, ClubDocumentVersion } from '../data/entities'
import {
  publicDocumentPath,
  signupAnswerAllowed,
  signupConfirmer,
  signupDocuments,
  signupQuestionKey,
  versionIdOfKey,
  type SignupCandidate,
} from '../lib/signup'
import { clubClock, clubPublicSlug, type DocumentsScope } from './directory'

export const CLUB_DOCUMENTS_QUESTIONS_CONTRIBUTOR = 'enrolment.questions.club_documents'

const CHANNEL_SIGNUP = 'signup'

type AskedVersion = { document: SignupCandidate; version: ClubDocumentVersion }

/** The documents the section's form asks for today, each with its current version. */
async function askedVersions(
  container: AwilixContainer,
  em: EntityManager,
  scope: DocumentsScope,
  sectionId: string,
  now: Date,
): Promise<AskedVersion[]> {
  const rows = await em.find(
    ClubDocument,
    { ...scope, deletedAt: null, status: 'published', scopeKind: { $in: ['club', 'section'] } },
    { fields: ['id', 'title', 'scopeKind', 'sectionId', 'status', 'validUntil', 'currentVersionId'] },
  )
  if (rows.length === 0) return []
  const { today } = await clubClock(container, scope, now, em)
  const asked = signupDocuments(
    rows.map((row): SignupCandidate => ({
      id: row.id,
      title: row.title,
      scopeKind: row.scopeKind,
      sectionId: row.sectionId ?? null,
      status: row.status,
      validUntil: row.validUntil ?? null,
      currentVersionId: row.currentVersionId ?? null,
    })),
    sectionId,
    today,
  )
  if (asked.length === 0) return []
  const versions = await em.find(ClubDocumentVersion, {
    ...scope,
    id: { $in: asked.map((document) => document.currentVersionId as string) },
  })
  const byId = new Map(versions.map((version) => [version.id, version]))
  return asked.flatMap((document) => {
    const version = byId.get(document.currentVersionId as string)
    return version && version.documentId === document.id ? [{ document, version }] : []
  })
}

function questionLabel(
  t: (key: string, fallback: string, params?: Record<string, string | number>) => string,
  version: { title: string; number: number },
): string {
  return t('club_documents.signup.question', 'I have read: {title} (version {number})', {
    title: version.title,
    number: version.number,
  })
}

export function createSignupQuestionsContributor(container: AwilixContainer): EnrolmentQuestionsContributor {
  return {
    async questions(em, subject) {
      const asked = await askedVersions(container, em, subject.scope, subject.sectionId, new Date())
      if (asked.length === 0) return []
      const slug = await clubPublicSlug(container, subject.scope, em)
      return renderLocalized(subject.locale, (t) =>
        asked.map(({ version }) => ({
          key: signupQuestionKey(version.id),
          kind: 'yes_no' as const,
          label: questionLabel(t, version),
          required: true,
          mustAgree: true,
          ...(slug ? { link: publicDocumentPath(slug, version.id) } : {}),
        })),
      )
    },

    async store(em, subject, answers) {
      const versionIds = [
        ...new Set(
          Object.entries(answers).flatMap(([key, value]) => {
            const versionId = value === true ? versionIdOfKey(key) : null
            return versionId ? [versionId] : []
          }),
        ),
      ]
      if (versionIds.length === 0) return
      const versions = await em.find(ClubDocumentVersion, { ...subject.scope, id: { $in: versionIds } })
      const documents = await em.find(
        ClubDocument,
        { ...subject.scope, id: { $in: [...new Set(versions.map((version) => version.documentId))] } },
        { fields: ['id', 'status', 'scopeKind', 'sectionId', 'deletedAt'] },
      )
      const documentsById = new Map(documents.map((document) => [document.id, document]))
      const now = new Date()
      let written = false
      for (const version of versions) {
        const document = documentsById.get(version.documentId)
        if (!document || !signupAnswerAllowed(document, subject.sectionId)) continue
        em.persist(
          em.create(ClubDocumentSignupAnswer, {
            id: randomUUID(),
            ...subject.scope,
            applicationId: subject.applicationId,
            documentId: document.id,
            versionId: version.id,
            bodySha256: version.bodySha256,
            answeredAt: now,
          }),
        )
        written = true
      }
      if (written) await em.flush()
    },

    async answers(em, subject) {
      const rows = await em.find(
        ClubDocumentSignupAnswer,
        { ...subject.scope, applicationId: subject.applicationId },
        { orderBy: { answeredAt: 'asc', id: 'asc' } },
      )
      if (rows.length === 0) return []
      const versions = await em.find(ClubDocumentVersion, {
        ...subject.scope,
        id: { $in: rows.map((row) => row.versionId) },
      })
      const byId = new Map(versions.map((version) => [version.id, version]))
      return renderLocalized(subject.locale, (t) =>
        rows.flatMap((row) => {
          const version = byId.get(row.versionId)
          if (!version) return []
          return [
            {
              key: signupQuestionKey(version.id),
              label: questionLabel(t, version),
              answer: t('club_documents.signup.answer', 'Yes'),
            },
          ]
        }),
      )
    },

    async clear(em, subject) {
      if (subject.applicationIds.length === 0) return
      await em.nativeDelete(ClubDocumentSignupAnswer, {
        ...subject.scope,
        applicationId: { $in: [...subject.applicationIds] },
      })
    },

    async accepted(em, subject, persons) {
      const rows = await em.find(ClubDocumentSignupAnswer, {
        ...subject.scope,
        applicationId: subject.applicationId,
      })
      if (rows.length === 0) return
      const versionIds = [...new Set(rows.map((row) => row.versionId))]
      const versions = await em.find(ClubDocumentVersion, { ...subject.scope, id: { $in: versionIds } })
      const byId = new Map(versions.map((version) => [version.id, version]))
      const confirmer = signupConfirmer(persons)
      const subjectPersonId = persons.participantPersonId
      const existing = await em.find(
        ClubDocumentConfirmation,
        {
          ...subject.scope,
          versionId: { $in: versionIds },
          subjectPersonId,
          byPersonId: confirmer.byPersonId,
          channel: CHANNEL_SIGNUP,
        },
        { fields: ['id', 'versionId'] },
      )
      const done = new Set(existing.map((row) => row.versionId))
      const now = new Date()
      let written = false
      for (const row of rows) {
        const version = byId.get(row.versionId)
        if (!version || done.has(version.id)) continue
        done.add(version.id)
        em.persist(
          em.create(ClubDocumentConfirmation, {
            id: randomUUID(),
            ...subject.scope,
            documentId: version.documentId,
            versionId: version.id,
            versionNumber: version.number,
            bodySha256: version.bodySha256,
            subjectPersonId,
            byPersonId: confirmer.byPersonId,
            recordedByPersonId: confirmer.byPersonId,
            byRole: confirmer.byRole,
            guardianshipId: null,
            channel: CHANNEL_SIGNUP,
            confirmedAt: row.answeredAt,
            recordedAt: now,
            locale: subject.locale.slice(0, 8),
          }),
        )
        written = true
      }
      if (written) await em.flush()
    },
  }
}
