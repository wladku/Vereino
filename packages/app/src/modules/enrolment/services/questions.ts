// The question contributors of optional modules (sign-up form spec *Contributed questions*, DD-J17, BR-J7; #1471).
// A module adds questions to a section's form by registering `enrolment.questions.<module>` in its `di.ts`;
// `enrolment` finds it among the container's registrations, never imports the module, and runs it only in the scope
// the core has already narrowed to (the slug lookup of the public form, the application's own scope afterwards): a
// contributor makes no lookup of its own.
// - listing (form and submit): a contributor that throws or returns a list that breaks the schema is left out, so the
//   form falls back to the core fields; a switched-off module returns `[]`;
// - storing (submit, inside the application's transaction) and clearing (anonymisation and deletion, inside theirs):
//   a failure rolls the whole transaction back, so answers never outlive or miss their application;
// - review answers (the application detail): a contributor that throws or breaks the schema is left out;
// - acceptance (participation declarations spec REQ-PD11, Q-PD15; #1699): the optional `accepted` runs inside the
//   acceptance's transaction with the created or reused persons, so a module turns the stored answers into its own
//   records (club documents confirmed with channel `signup`); a failure rolls the acceptance back.
// No command file is imported here, so `di.ts` may load it (lesson `di-reaches-no-command-file`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createLogger } from '@open-mercato/shared/lib/logger'
import {
  boundedBlocks,
  questionContributorModules,
  questionsContributorToken,
  sanitizeQuestions,
  sanitizeReviewAnswers,
  type AnswerValue,
  type QuestionBlock,
  type ReviewAnswerBlock,
} from '../lib/questions'
import type { EnrolmentScope } from './directory'

const logger = createLogger('enrolment').child({ component: 'questions' })

/** The section a form belongs to, in the club the core narrowed to, and the locale the labels are wanted in. */
export type QuestionsSubject = { scope: EnrolmentScope; sectionId: string; locale: string }

/** One application of that section. */
export type ApplicationQuestionsSubject = QuestionsSubject & { applicationId: string }

/**
 * The persons an acceptance created or reused: the participant, and the guardian for a child's application (null for
 * an adult's own application).
 */
export type AcceptedPersons = { participantPersonId: string; guardianPersonId: string | null }

/**
 * The contract of `enrolment.questions.<module>` (DD-J17). Every method gets the trusted scope; the `em` is the
 * caller's (inside the application's transaction for `store` and `clear`).
 */
export type EnrolmentQuestionsContributor = {
  /** The questions for the section's form (at most 8; see `lib/questions.ts`); `[]` for none or switched off. */
  questions(em: EntityManager, subject: QuestionsSubject): Promise<readonly unknown[]>
  /** Stores the checked answers of a new application in the module's own tables, keyed by the application id. */
  store(em: EntityManager, subject: ApplicationQuestionsSubject, answers: Record<string, AnswerValue>): Promise<void>
  /** The stored answers for the review page, labelled in the subject's locale; omitted = nothing to show. */
  answers?(em: EntityManager, subject: ApplicationQuestionsSubject): Promise<readonly unknown[]>
  /** Clears the answers of these applications (anonymised or deleted); idempotent. */
  clear(em: EntityManager, subject: { scope: EnrolmentScope; applicationIds: readonly string[] }): Promise<void>
  /**
   * The application was accepted (inside the acceptance's transaction, before its commit): `persons` are the created
   * or reused participant and guardian. Optional (#1699); omitted = nothing to do. A throw rolls the acceptance back.
   */
  accepted?(em: EntityManager, subject: ApplicationQuestionsSubject, persons: AcceptedPersons): Promise<void>
}

type Registered = { module: string; contributor: () => EnrolmentQuestionsContributor }

/** The registered contributors, in module-id order; each is resolved when called, so a read can contain its failure. */
export function questionContributors(container: AwilixContainer): Registered[] {
  return questionContributorModules(Object.keys(container.registrations)).map((module) => ({
    module,
    contributor: () => container.resolve<EnrolmentQuestionsContributor>(questionsContributorToken(module)),
  }))
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error
}

/** The blocks of a section's form; without contributors (or when every one fails) the list is empty. */
export async function formQuestionBlocks(
  container: AwilixContainer,
  em: EntityManager,
  subject: QuestionsSubject,
): Promise<QuestionBlock[]> {
  const blocks: QuestionBlock[] = []
  for (const { module, contributor } of questionContributors(container)) {
    try {
      const questions = sanitizeQuestions(await contributor().questions(em, subject))
      if (questions === null) {
        logger.warn('A question contributor returned an invalid list; its block is left out', { module })
        continue
      }
      blocks.push({ module, questions })
    } catch (error: unknown) {
      logger.warn('A question contributor failed; its block is left out', { module, error: errorName(error) })
    }
  }
  return boundedBlocks(blocks)
}

/** Hands each module its checked answers (inside the application's transaction). */
export async function storeQuestionAnswers(
  container: AwilixContainer,
  em: EntityManager,
  subject: ApplicationQuestionsSubject,
  answers: ReadonlyMap<string, Record<string, AnswerValue>>,
): Promise<void> {
  if (answers.size === 0) return
  for (const { module, contributor } of questionContributors(container)) {
    const given = answers.get(module)
    if (!given) continue
    try {
      await contributor().store(em, subject, given)
    } catch (error: unknown) {
      // Fail closed (the application is not saved), but name the module so an operator can find it.
      logger.error('A question contributor failed to store answers', { module, error: errorName(error) })
      throw error
    }
  }
}

/** Asks every contributor to clear the answers of these applications (inside the caller's transaction). */
export async function clearQuestionAnswers(
  container: AwilixContainer,
  em: EntityManager,
  scope: EnrolmentScope,
  applicationIds: readonly string[],
): Promise<void> {
  if (applicationIds.length === 0) return
  for (const { module, contributor } of questionContributors(container)) {
    try {
      await contributor().clear(em, { scope, applicationIds: [...applicationIds] })
    } catch (error: unknown) {
      // Fail closed (the deletion or anonymisation rolls back), but name the module so an operator can find it.
      logger.error('A question contributor failed to clear answers', { module, error: errorName(error) })
      throw error
    }
  }
}

/** Tells every contributor with `accepted` that the application was accepted (inside the acceptance's transaction). */
export async function acceptQuestionAnswers(
  container: AwilixContainer,
  em: EntityManager,
  subject: ApplicationQuestionsSubject,
  persons: AcceptedPersons,
): Promise<void> {
  for (const { module, contributor } of questionContributors(container)) {
    try {
      const resolved = contributor()
      if (resolved.accepted) await resolved.accepted(em, subject, persons)
    } catch (error: unknown) {
      // Fail closed (the acceptance rolls back), but name the module so an operator can find it.
      logger.error('A question contributor failed to take the accepted answers', { module, error: errorName(error) })
      throw error
    }
  }
}

/** The contributed answers of one application for the review page, in module-id order. */
export async function reviewAnswerBlocks(
  container: AwilixContainer,
  em: EntityManager,
  subject: ApplicationQuestionsSubject,
): Promise<ReviewAnswerBlock[]> {
  const blocks: ReviewAnswerBlock[] = []
  for (const { module, contributor } of questionContributors(container)) {
    try {
      const resolved = contributor()
      if (!resolved.answers) continue
      const answers = sanitizeReviewAnswers(await resolved.answers(em, subject))
      if (answers === null) {
        logger.warn('A question contributor returned invalid answers; they are left out', { module })
      } else if (answers.length > 0) blocks.push({ module, answers })
    } catch (error: unknown) {
      logger.warn('A question contributor failed to read answers; they are left out', {
        module,
        error: errorName(error),
      })
    }
  }
  return blocks
}
