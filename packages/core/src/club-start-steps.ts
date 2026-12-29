// The "Start of the club" step catalogue and its contributor contract (club start checklist spec *Domain Vocabulary*,
// *Architecture* → Contract in `@vereino/core`, DD-CS02, REQ-CS02…CS05, REQ-CS07; #1843). `club_core` asks each owning
// module's optional DI service `clubStartSteps.<module>` whether its steps are done, in the club's scope, and folds
// the answers with this catalogue into the ordered lines of the panel widget. The type lives here, framework-free, so
// the owning modules never import `club_core` (and `club_core` never imports them): the shape of `usage-metrics.ts`.

/** The modules that may own a start step, in the order the route asks them. */
export const CLUB_START_MODULES = ['club_core', 'groups', 'activities', 'people', 'payments'] as const
export type ClubStartModule = (typeof CLUB_START_MODULES)[number]

export type ClubStartStepKey =
  | 'settings'
  | 'structure'
  | 'season'
  | 'groups'
  | 'schedule'
  | 'families'
  | 'families_invited'
  | 'fees'
  | 'online_payment'
  | 'coaches'
  | 'club_page'
  | 'first_coach_sign_in'

/**
 * One step of the catalogue. `position` orders the lines (the runbook's order) and is a sort number, not a public one:
 * a later step goes between two others (E53 `families_invited` at 5.5) without renumbering. `labelKey` and `hintKey`
 * name the owning module's i18n keys.
 */
export type ClubStartStep<K extends string = ClubStartStepKey, M extends string = ClubStartModule> = {
  key: K
  module: M
  position: number
  required: boolean
  href: string
  extraHrefs?: readonly string[]
  labelKey: string
  hintKey: string
}

function step(
  key: ClubStartStepKey,
  module: ClubStartModule,
  position: number,
  required: boolean,
  href: string,
  extraHrefs?: readonly string[],
): ClubStartStep {
  const base = `${module}.startChecklist.steps.${key}`
  return {
    key,
    module,
    position,
    required,
    href,
    ...(extraHrefs ? { extraHrefs } : {}),
    labelKey: `${base}.title`,
    hintKey: `${base}.hint`,
  }
}

/**
 * The ten start steps of `docs/ops/clubs.md` §5, in the runbook's order, E53's `families_invited` at 5.5 (#1936) and
 * the training schedule at 4.5 (#2096: each active group has a planned series, before the families are invited).
 * Families invited, fees and online payment are optional.
 */
export const CLUB_START_STEPS: readonly ClubStartStep[] = [
  step('settings', 'club_core', 1, true, '/backend/club/settings', ['/backend/club/publication']),
  step('structure', 'club_core', 2, true, '/backend/club/sections', ['/backend/club/places']),
  step('season', 'groups', 3, true, '/backend/groups/seasons', ['/backend/groups/age-categories']),
  step('groups', 'groups', 4, true, '/backend/groups/groups'),
  step('schedule', 'activities', 4.5, true, '/backend/activities/activities/create', [
    '/backend/activities/activities',
  ]),
  step('families', 'people', 5, true, '/backend/people/imports'),
  step('families_invited', 'people', 5.5, false, '/backend/people/invitations'),
  step('fees', 'payments', 6, false, '/backend/payments/fees'),
  step('online_payment', 'payments', 7, false, '/backend/payments/online'),
  step('coaches', 'people', 8, true, '/backend/people/persons'),
  step('club_page', 'club_core', 9, true, '/backend/club/publication'),
  step('first_coach_sign_in', 'people', 10, true, '/backend/people/persons'),
]

/** The DI token of a module's contributor (`clubStartSteps.club_core`, …). */
export function clubStartStepsToken(module: ClubStartModule): string {
  return `clubStartSteps.${module}`
}

/** The club scope a contributor receives: always the session's trusted scope, never input. */
export type ClubStartScope = { tenantId: string; organizationId: string }

/**
 * What a contributor returns: `{ done }` for its own step keys; `{ applies: false }` for a step that does not apply to
 * this club (a module it reads is switched off, e.g. `coaches` without `groups`): the line is left out, neither shown
 * nor counted. A key it cannot decide is left out of the answer (the line reads `unknown`).
 */
export type ClubStartAnswer = Partial<Record<ClubStartStepKey, { done: boolean } | { applies: false }>>

/** The optional DI service each owning module registers under `clubStartStepsToken(<module>)`. */
export type ClubStartStepsContributor<Em = unknown> = {
  steps(em: Em, scope: ClubStartScope): Promise<ClubStartAnswer>
}

/** A step's state: `done` when its rule holds, `open` when not, `unknown` when its contributor failed or timed out. */
export const CLUB_START_STATES = ['done', 'open', 'unknown'] as const
export type ClubStartState = (typeof CLUB_START_STATES)[number]

/**
 * One module's outcome for the fold: `answered` with what the contributor returned (untrusted, validated here), or
 * `failed` (threw or timed out). A module without a registered contributor has no entry at all.
 */
export type ClubStartModuleOutcome = { status: 'answered'; steps: unknown } | { status: 'failed' }

export type ClubStartLine<K extends string = string, M extends string = string> = ClubStartStep<K, M> & {
  state: ClubStartState
}

export type ClubStartChecklist<K extends string = string, M extends string = string> = {
  items: ClubStartLine<K, M>[]
  requiredDone: number
  requiredTotal: number
  /** Every required step with a contributor is `done` (and there is at least one). */
  complete: boolean
  /** Keys a contributor answered that the catalogue does not give its module; dropped, for the caller's log. */
  dropped: { module: M; key: string }[]
}

/** The steps the catalogue gives `module`, in catalogue order. */
export function stepsOfModule<K extends string, M extends string>(
  catalogue: readonly ClubStartStep<K, M>[],
  module: M,
): ClubStartStep<K, M>[] {
  return catalogue.filter((entry) => entry.module === module)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** `{ applies: false }`: the step does not apply to this club (strictly `false`, never a falsy look-alike). */
function notApplicable(answer: unknown): boolean {
  return isRecord(answer) && answer.applies === false
}

function stateOf(answer: unknown): ClubStartState {
  if (!isRecord(answer) || typeof answer.done !== 'boolean') return 'unknown'
  return answer.done ? 'done' : 'open'
}

/**
 * The ordered lines of the catalogue for the modules' outcomes: a step whose module has no outcome is left out
 * (switched off: neither shown nor counted), and so is a step its answering module answers `{ applies: false }`;
 * a failed module, a missing key or an answer that is not a boolean `done` gives `unknown`; keys not owned by the
 * answering module are dropped and reported in `dropped`. Lines sort by `position`; required lines count towards
 * `requiredDone` / `requiredTotal`, optional ones never block `complete`.
 */
export function foldClubStartAnswers<K extends string, M extends string>(
  catalogue: readonly ClubStartStep<K, M>[],
  outcomes: Partial<Record<M, ClubStartModuleOutcome>>,
): ClubStartChecklist<K, M> {
  const dropped: { module: M; key: string }[] = []
  const items: ClubStartLine<K, M>[] = []
  for (const module of Object.keys(outcomes) as M[]) {
    const outcome = outcomes[module]
    if (!outcome) continue
    const own = stepsOfModule(catalogue, module)
    const answers = outcome.status === 'answered' && isRecord(outcome.steps) ? outcome.steps : {}
    const ownKeys = new Set<string>(own.map((entry) => entry.key))
    for (const key of Object.keys(answers)) if (!ownKeys.has(key)) dropped.push({ module, key })
    for (const entry of own) {
      if (notApplicable(answers[entry.key])) continue
      const state = outcome.status === 'answered' ? stateOf(answers[entry.key]) : 'unknown'
      items.push({ ...entry, state })
    }
  }
  items.sort((a, b) => a.position - b.position)
  const required = items.filter((item) => item.required)
  const requiredDone = required.filter((item) => item.state === 'done').length
  return {
    items,
    requiredDone,
    requiredTotal: required.length,
    complete: required.length > 0 && requiredDone === required.length,
    dropped,
  }
}
