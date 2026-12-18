// The questions an optional module adds to the section sign-up form (sign-up form spec *Contributed questions*,
// DD-J17, BR-J7; #1471). Pure rules shared by the server and the public form:
// - the DI token of a contributor (`enrolment.questions.<module>`) and the modules found among the registrations, in
//   module-id order;
// - the question schema (`yes_no`, `single_choice`, `short_text`), checked on whatever a contributor returns: a list
//   that breaks a rule drops that contributor's block (the form falls back to the core fields), and the blocks
//   together stay within `QUESTIONS_TOTAL_MAX`; a question may carry a `link` (a path on this site the form opens in a
//   new tab, such as a document's public text) and a `yes_no` may be `mustAgree` (only "yes" answers it: a document
//   the applicant confirms, participation declarations spec REQ-PD11; #1699);
// - the answers of the submit body, checked against the listed questions (type, choice, length, required): every
//   refused answer names its field `questions.<module>.<key>`;
// - the read-only answers a contributor returns for the review page.
import { z } from 'zod'

/**
 * The spot on the application's review page (`/club/applications/[id]`, `/backend/enrolment/applications/[id]`) where a
 * module shows its answers read-only. Context: `{ application: { id, sectionId, state, anonymized }, answers }`, with
 * `answers` the module blocks of `questionAnswers` of the detail read; rendered only after that read succeeded, so only
 * for staff who can view the application.
 */
export const APPLICATION_QUESTIONS_SPOT = 'vereino:enrolment:application:questions' as const

/** The DI token prefix of a question contributor: `enrolment.questions.<module>`. */
export const QUESTIONS_TOKEN_PREFIX = 'enrolment.questions.' as const

/** The most questions one module adds to one section's form. */
export const QUESTIONS_PER_MODULE_MAX = 8
/** The most questions of every module together on one form. */
export const QUESTIONS_TOTAL_MAX = 24
/** The longest `short_text` answer. */
export const SHORT_TEXT_MAX = 200
export const QUESTION_LABEL_MAX = 300
export const QUESTION_HINT_MAX = 300
export const CHOICES_MAX = 12
export const CHOICE_VALUE_MAX = 64
export const CHOICE_LABEL_MAX = 120
export const QUESTION_LINK_MAX = 300
/** The longest answer text a contributor shows on the review page. */
export const REVIEW_ANSWER_MAX = 300

export const QUESTION_KINDS = ['yes_no', 'single_choice', 'short_text'] as const
export type QuestionKind = (typeof QUESTION_KINDS)[number]

const MODULE_ID = /^[a-z][a-z0-9_]*$/
const QUESTION_KEY = /^[a-z][a-z0-9_]{0,47}$/
/** A path on this site (`/…`, never `//host` or a scheme), so a contributed link cannot lead anywhere else. */
const QUESTION_LINK = /^\/(?![/\\])[A-Za-z0-9\-._~/%]*$/

export function questionsContributorToken(module: string): string {
  return `${QUESTIONS_TOKEN_PREFIX}${module}`
}

/** The modules that registered a contributor: plain module ids only, once each, sorted by module id. */
export function questionContributorModules(tokens: Iterable<string>): string[] {
  const found = new Set<string>()
  for (const token of tokens) {
    if (!token.startsWith(QUESTIONS_TOKEN_PREFIX)) continue
    const moduleId = token.slice(QUESTIONS_TOKEN_PREFIX.length)
    if (MODULE_ID.test(moduleId)) found.add(moduleId)
  }
  return [...found].sort()
}

const choiceSchema = z
  .object({
    value: z.string().min(1).max(CHOICE_VALUE_MAX),
    label: z.string().trim().min(1).max(CHOICE_LABEL_MAX),
  })
  .strict()

const questionSchema = z
  .object({
    key: z.string().regex(QUESTION_KEY),
    kind: z.enum(QUESTION_KINDS),
    label: z.string().trim().min(1).max(QUESTION_LABEL_MAX),
    hint: z.string().trim().max(QUESTION_HINT_MAX).nullable().optional(),
    link: z.string().max(QUESTION_LINK_MAX).regex(QUESTION_LINK).nullable().optional(),
    required: z.boolean(),
    mustAgree: z.boolean().optional(),
    choices: z.array(choiceSchema).min(2).max(CHOICES_MAX).optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.mustAgree === true && (value.kind !== 'yes_no' || !value.required)) {
      ctx.addIssue({ code: 'custom', path: ['mustAgree'], message: 'Only a required yes/no must be agreed to' })
    }
    if (value.kind === 'single_choice') {
      const values = (value.choices ?? []).map((choice) => choice.value)
      if (values.length === 0) ctx.addIssue({ code: 'custom', path: ['choices'], message: 'Required' })
      if (new Set(values).size !== values.length) {
        ctx.addIssue({ code: 'custom', path: ['choices'], message: 'Duplicate choice' })
      }
    } else if (value.choices !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['choices'], message: 'Only a single choice has choices' })
    }
  })

const questionListSchema = z
  .array(questionSchema)
  .max(QUESTIONS_PER_MODULE_MAX)
  .refine((list) => new Set(list.map((question) => question.key)).size === list.length, {
    message: 'Duplicate question key',
  })

export type QuestionChoice = z.output<typeof choiceSchema>

/** One contributed question as the form shows it. */
export type FormQuestion = {
  key: string
  kind: QuestionKind
  label: string
  hint: string | null
  required: boolean
  /** A path on this site the form links to under the question (opened in a new tab); absent without one. */
  link?: string
  /** A required `yes_no` only "yes" answers (a "no" is refused as unanswered); absent otherwise. */
  mustAgree?: true
  /** The fixed choices of a `single_choice`; absent otherwise. */
  choices?: QuestionChoice[]
}

/** The questions of one module, in the order it listed them. */
export type QuestionBlock = { module: string; questions: FormQuestion[] }

/** A contributor's list as the form shows it, or null when the list breaks a rule (the block is dropped). */
export function sanitizeQuestions(raw: unknown): FormQuestion[] | null {
  const parsed = questionListSchema.safeParse(raw)
  if (!parsed.success) return null
  return parsed.data.map((question) => ({
    key: question.key,
    kind: question.kind,
    label: question.label,
    hint: question.hint ? question.hint : null,
    required: question.required,
    ...(question.link ? { link: question.link } : {}),
    ...(question.mustAgree === true ? { mustAgree: true as const } : {}),
    ...(question.kind === 'single_choice' ? { choices: question.choices } : {}),
  }))
}

/**
 * The blocks the form shows, in the given (module-id) order: empty blocks are left out, and a block that would take
 * the form past `QUESTIONS_TOTAL_MAX` is dropped whole, so a module's questions are never cut in half.
 */
export function boundedBlocks(blocks: readonly QuestionBlock[]): QuestionBlock[] {
  const kept: QuestionBlock[] = []
  let total = 0
  for (const block of blocks) {
    if (block.questions.length === 0) continue
    if (total + block.questions.length > QUESTIONS_TOTAL_MAX) continue
    total += block.questions.length
    kept.push(block)
  }
  return kept
}

/** The field name of an answer in the submit body and in a 422's `fieldErrors`. */
export function answerField(module: string, key: string): string {
  return `questions.${module}.${key}`
}

/** An answer as the contributor receives it: a boolean for `yes_no`, the choice's value or the trimmed text. */
export type AnswerValue = boolean | string

/** `questions` of the submit body: answers by module, then by question key (bounded; checked in full later). */
export const questionAnswersSchema = z
  .record(
    z.string().max(64),
    z
      .record(z.string().max(64), z.union([z.boolean(), z.string().max(SHORT_TEXT_MAX * 4)]))
      .refine((answers) => Object.keys(answers).length <= QUESTIONS_PER_MODULE_MAX, { message: 'Too many answers' }),
  )
  .refine((modules) => Object.keys(modules).length <= QUESTIONS_TOTAL_MAX, { message: 'Too many modules' })

export type QuestionAnswersInput = z.output<typeof questionAnswersSchema>

/** Why an answer was refused: `required` (missing) or `invalid` (wrong type, unknown choice, too long). */
export type AnswerIssue = 'required' | 'invalid'

export type AnswerCheck =
  | { ok: true; answers: Map<string, Record<string, AnswerValue>> }
  | { ok: false; issues: Array<{ field: string; issue: AnswerIssue }> }

type Given = { state: 'empty' } | { state: 'invalid' } | { state: 'given'; value: AnswerValue }

const EMPTY: Given = { state: 'empty' }
const INVALID: Given = { state: 'invalid' }

/** One raw answer read against its question. */
function givenAnswer(question: FormQuestion, raw: unknown): Given {
  if (raw === undefined || raw === null) return EMPTY
  if (question.kind === 'yes_no') {
    if (typeof raw !== 'boolean') return INVALID
    // A "no" to a question that must be agreed to leaves it unanswered (the form shows why at the question).
    return raw || question.mustAgree !== true ? { state: 'given', value: raw } : EMPTY
  }
  if (typeof raw !== 'string') return INVALID
  const text = raw.trim()
  if (text.length === 0) return EMPTY
  if (question.kind === 'single_choice') {
    return (question.choices ?? []).some((choice) => choice.value === text) ? { state: 'given', value: text } : INVALID
  }
  return text.length <= SHORT_TEXT_MAX ? { state: 'given', value: text } : INVALID
}

/**
 * The answers checked against the listed questions: a required question needs an answer (a `yes_no` is answered by
 * either value, a `mustAgree` one only by "yes"), a given answer must fit its kind. Answers to questions that are not listed are ignored. A module
 * whose questions got no answer has no entry, so its contributor stores nothing.
 */
export function checkAnswers(blocks: readonly QuestionBlock[], input: QuestionAnswersInput | undefined): AnswerCheck {
  const answers = new Map<string, Record<string, AnswerValue>>()
  const issues: Array<{ field: string; issue: AnswerIssue }> = []
  for (const block of blocks) {
    const given = input?.[block.module] ?? {}
    const stored: Record<string, AnswerValue> = {}
    for (const question of block.questions) {
      const read = givenAnswer(question, given[question.key])
      const field = answerField(block.module, question.key)
      if (read.state === 'given') stored[question.key] = read.value
      else if (read.state === 'invalid') issues.push({ field, issue: 'invalid' })
      else if (question.required) issues.push({ field, issue: 'required' })
    }
    if (Object.keys(stored).length > 0) answers.set(block.module, stored)
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, answers }
}

const reviewAnswerSchema = z
  .object({
    key: z.string().regex(QUESTION_KEY),
    label: z.string().trim().min(1).max(QUESTION_LABEL_MAX),
    answer: z.string().max(REVIEW_ANSWER_MAX),
  })
  .strict()

const reviewAnswerListSchema = z.array(reviewAnswerSchema).max(QUESTIONS_PER_MODULE_MAX)

export type ReviewAnswer = z.output<typeof reviewAnswerSchema>

/** The answers of one module on the review page. */
export type ReviewAnswerBlock = { module: string; answers: ReviewAnswer[] }

/** A contributor's review answers, or null when they break a rule (the module is left out). */
export function sanitizeReviewAnswers(raw: unknown): ReviewAnswer[] | null {
  const parsed = reviewAnswerListSchema.safeParse(raw)
  return parsed.success ? parsed.data : null
}
