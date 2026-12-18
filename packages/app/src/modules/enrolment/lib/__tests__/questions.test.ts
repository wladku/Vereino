import { describe, expect, it } from '@jest/globals'
import {
  APPLICATION_QUESTIONS_SPOT,
  QUESTIONS_PER_MODULE_MAX,
  QUESTION_LINK_MAX,
  QUESTIONS_TOTAL_MAX,
  SHORT_TEXT_MAX,
  answerField,
  boundedBlocks,
  checkAnswers,
  questionAnswersSchema,
  questionContributorModules,
  questionsContributorToken,
  sanitizeQuestions,
  sanitizeReviewAnswers,
  type FormQuestion,
  type QuestionBlock,
} from '../questions'

const yesNo = (key: string, required = true): FormQuestion => ({
  key,
  kind: 'yes_no',
  label: `Can ${key}?`,
  hint: null,
  required,
})

const choice = (key: string, required = true): FormQuestion => ({
  key,
  kind: 'single_choice',
  label: 'Level',
  hint: null,
  required,
  choices: [
    { value: 'none', label: 'None' },
    { value: 'some', label: 'Some' },
  ],
})

const text = (key: string, required = false): FormQuestion => ({
  key,
  kind: 'short_text',
  label: 'Anything else?',
  hint: null,
  required,
})

describe('contributor tokens (DD-J17)', () => {
  it('builds the token and finds the plain module ids once each, sorted', () => {
    expect(questionsContributorToken('skills')).toBe('enrolment.questions.skills')
    expect(APPLICATION_QUESTIONS_SPOT).toBe('vereino:enrolment:application:questions')
    expect(
      questionContributorModules([
        'enrolment.questions.swim_levels',
        'enrolment.questions.archery',
        'enrolment.questions.archery',
        'enrolment.questions.Bad-Id',
        'enrolment.questions.',
        'enrolment.publicSignUp',
        'people.departure.enrolment',
      ]),
    ).toEqual(['archery', 'swim_levels'])
    expect(questionContributorModules([])).toEqual([])
  })
})

describe('sanitizeQuestions', () => {
  it('keeps a valid list, trims the texts and drops choices of kinds without them', () => {
    expect(
      sanitizeQuestions([
        { key: 'can_swim', kind: 'yes_no', label: '  Can the child swim? ', required: true },
        {
          key: 'level',
          kind: 'single_choice',
          label: 'Level',
          hint: '  Pick one ',
          required: false,
          choices: [
            { value: 'a', label: 'A' },
            { value: 'b', label: 'B' },
          ],
        },
        { key: 'notes', kind: 'short_text', label: 'Notes', hint: '', required: false },
      ]),
    ).toEqual([
      { key: 'can_swim', kind: 'yes_no', label: 'Can the child swim?', hint: null, required: true },
      {
        key: 'level',
        kind: 'single_choice',
        label: 'Level',
        hint: 'Pick one',
        required: false,
        choices: [
          { value: 'a', label: 'A' },
          { value: 'b', label: 'B' },
        ],
      },
      { key: 'notes', kind: 'short_text', label: 'Notes', hint: null, required: false },
    ])
    expect(sanitizeQuestions([])).toEqual([])
  })

  it('refuses a list that breaks a rule', () => {
    const valid = { key: 'a', kind: 'yes_no', label: 'A', required: true }
    expect(sanitizeQuestions('nope')).toBeNull()
    expect(sanitizeQuestions([{ ...valid, key: 'Bad Key' }])).toBeNull()
    expect(sanitizeQuestions([{ ...valid, kind: 'long_text' }])).toBeNull()
    expect(sanitizeQuestions([{ ...valid, label: '   ' }])).toBeNull()
    expect(sanitizeQuestions([{ ...valid, extra: 1 }])).toBeNull()
    expect(sanitizeQuestions([valid, valid])).toBeNull()
    expect(
      sanitizeQuestions(
        Array.from({ length: QUESTIONS_PER_MODULE_MAX + 1 }, (_, index) => ({ ...valid, key: `q${String(index)}` })),
      ),
    ).toBeNull()
    expect(sanitizeQuestions([{ ...valid, kind: 'single_choice' }])).toBeNull()
    expect(
      sanitizeQuestions([
        {
          ...valid,
          kind: 'single_choice',
          choices: [
            { value: 'x', label: 'X' },
            { value: 'x', label: 'Y' },
          ],
        },
      ]),
    ).toBeNull()
    expect(
      sanitizeQuestions([
        {
          ...valid,
          choices: [
            { value: 'x', label: 'X' },
            { value: 'y', label: 'Y' },
          ],
        },
      ]),
    ).toBeNull()
  })
})

describe('sanitizeQuestions: links and questions that must be agreed to (#1699)', () => {
  const agree = { key: 'v1', kind: 'yes_no', label: 'I have read the rules', required: true }

  it('keeps a path on this site and the agreement flag', () => {
    expect(
      sanitizeQuestions([
        { ...agree, link: '/p/club-a/documents/0b6c-x_~%20', mustAgree: true },
        { ...agree, key: 'v2', link: null, mustAgree: false },
        { ...agree, key: 'v3' },
      ]),
    ).toEqual([
      { ...agree, hint: null, link: '/p/club-a/documents/0b6c-x_~%20', mustAgree: true },
      { ...agree, key: 'v2', hint: null },
      { ...agree, key: 'v3', hint: null },
    ])
    expect(sanitizeQuestions([{ ...agree, link: `/${'a'.repeat(QUESTION_LINK_MAX - 1)}` }])).not.toBeNull()
  })

  it('refuses a link that leaves the site and an agreement on anything but a required yes/no', () => {
    for (const link of [
      'https://evil.example/x',
      '//evil.example/x',
      '/\\evil.example',
      'javascript:alert(1)',
      'p/relative',
      '',
      '/a b',
      `/${'a'.repeat(QUESTION_LINK_MAX)}`,
    ]) {
      expect(sanitizeQuestions([{ ...agree, link }])).toBeNull()
    }
    expect(sanitizeQuestions([{ ...agree, required: false, mustAgree: true }])).toBeNull()
    expect(sanitizeQuestions([{ ...agree, kind: 'short_text', mustAgree: true }])).toBeNull()
  })
})

describe('boundedBlocks', () => {
  it('leaves out empty blocks and drops a whole block past the total', () => {
    const many = (module: string, count: number): QuestionBlock => ({
      module,
      questions: Array.from({ length: count }, (_, index) => yesNo(`q${String(index)}`)),
    })
    const blocks = [many('a', 8), many('b', 0), many('c', 8), many('d', 8), many('e', 1)]
    expect(boundedBlocks(blocks).map((block) => block.module)).toEqual(['a', 'c', 'd'])
    expect(QUESTIONS_TOTAL_MAX).toBe(24)
    expect(boundedBlocks([many('a', 3), many('b', 8), many('c', 8), many('d', 8)]).map((b) => b.module)).toEqual([
      'a',
      'b',
      'c',
    ])
  })
})

describe('checkAnswers (BR-J7)', () => {
  const blocks: QuestionBlock[] = [
    { module: 'skills', questions: [yesNo('swims'), choice('level'), text('notes')] },
    { module: 'extra', questions: [text('nickname')] },
  ]

  it('accepts fitting answers, ignores unlisted ones and leaves out a module without answers', () => {
    const result = checkAnswers(blocks, {
      skills: { swims: false, level: ' some ', notes: '  Likes water ', unknown: 'x' },
      other: { a: true },
    })
    expect(result).toEqual({
      ok: true,
      answers: new Map([['skills', { swims: false, level: 'some', notes: 'Likes water' }]]),
    })
    expect(answerField('skills', 'swims')).toBe('questions.skills.swims')
  })

  it('names every missing or unfitting answer by its field', () => {
    expect(checkAnswers(blocks, undefined)).toEqual({
      ok: false,
      issues: [
        { field: 'questions.skills.swims', issue: 'required' },
        { field: 'questions.skills.level', issue: 'required' },
      ],
    })
    expect(
      checkAnswers(blocks, {
        skills: { swims: 'yes', level: 'expert', notes: 'x'.repeat(SHORT_TEXT_MAX + 1) },
        extra: { nickname: true },
      }),
    ).toEqual({
      ok: false,
      issues: [
        { field: 'questions.skills.swims', issue: 'invalid' },
        { field: 'questions.skills.level', issue: 'invalid' },
        { field: 'questions.skills.notes', issue: 'invalid' },
        { field: 'questions.extra.nickname', issue: 'invalid' },
      ],
    })
    expect(checkAnswers(blocks, { skills: { swims: true, level: '   ', notes: '' } })).toEqual({
      ok: false,
      issues: [{ field: 'questions.skills.level', issue: 'required' }],
    })
  })

  it('takes only "yes" for a question that must be agreed to', () => {
    const agreeing: QuestionBlock[] = [
      {
        module: 'docs',
        questions: [
          { ...yesNo('v1'), mustAgree: true },
          { ...yesNo('v2'), mustAgree: true },
        ],
      },
    ]
    expect(checkAnswers(agreeing, { docs: { v1: true, v2: false } })).toEqual({
      ok: false,
      issues: [{ field: 'questions.docs.v2', issue: 'required' }],
    })
    expect(checkAnswers(agreeing, { docs: { v1: true, v2: true } })).toEqual({
      ok: true,
      answers: new Map([['docs', { v1: true, v2: true }]]),
    })
  })

  it('treats a single choice without choices as unanswerable and texts at the limit as fitting', () => {
    const bare: QuestionBlock[] = [
      { module: 'm', questions: [{ ...choice('c', false), choices: undefined }, text('t', true)] },
    ]
    expect(checkAnswers(bare, { m: { c: 'none', t: 'x'.repeat(SHORT_TEXT_MAX) } })).toEqual({
      ok: false,
      issues: [{ field: 'questions.m.c', issue: 'invalid' }],
    })
    expect(checkAnswers([], { m: { c: 'none' } })).toEqual({ ok: true, answers: new Map() })
  })
})

describe('questionAnswersSchema', () => {
  it('bounds the answers by module and by question', () => {
    expect(questionAnswersSchema.safeParse({ skills: { swims: true, level: 'a' } }).success).toBe(true)
    const tooManyAnswers = Object.fromEntries(
      Array.from({ length: QUESTIONS_PER_MODULE_MAX + 1 }, (_, index) => [`q${String(index)}`, true]),
    )
    expect(questionAnswersSchema.safeParse({ skills: tooManyAnswers }).success).toBe(false)
    const tooManyModules = Object.fromEntries(
      Array.from({ length: QUESTIONS_TOTAL_MAX + 1 }, (_, index) => [`m${String(index)}`, {}]),
    )
    expect(questionAnswersSchema.safeParse(tooManyModules).success).toBe(false)
    expect(questionAnswersSchema.safeParse({ skills: { swims: 1 } }).success).toBe(false)
  })
})

describe('sanitizeReviewAnswers', () => {
  it('keeps valid review answers and refuses anything else', () => {
    expect(sanitizeReviewAnswers([{ key: 'swims', label: ' Swims ', answer: 'Yes' }])).toEqual([
      { key: 'swims', label: 'Swims', answer: 'Yes' },
    ])
    expect(sanitizeReviewAnswers([{ key: 'swims', label: 'Swims' }])).toBeNull()
    expect(sanitizeReviewAnswers(null)).toBeNull()
  })
})
