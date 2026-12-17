// The tags of an exercise in the exercise library (exercise library spec DD-EX07, *Domain Vocabulary* → Tags; REQ-EX03,
// REQ-EX09; D-069; #1690): the outline parts it fits (at least one), the age categories (values of the discipline's
// categories; a club may tag with a category it added itself, DD-EX08), the topics and the equipment (fixed lists per
// discipline, so a filter on a phone stays short and comparable across clubs; Q-EX01, Q-EX02) and a number of players
// from–to. A new topic or piece of equipment is one value here plus its i18n names
// (`training.exerciseTags.<discipline>.<list>.<value>`). Framework-free.
import { disciplineTemplate, type DisciplineId } from '#src/disciplines'

/** The parts of an outline an exercise can fit, in the outline's order. */
export const EXERCISE_TAG_PARTS = ['warm_up', 'main', 'cool_down'] as const
export type ExerciseTagPart = (typeof EXERCISE_TAG_PARTS)[number]

/** The number of players an exercise is for (the outline's limits). */
export const EXERCISE_PLAYERS = { min: 1, max: 200 } as const

/** The longest age category value a club's dictionary may give (the outline's age category limit). */
export const EXERCISE_AGE_CATEGORY_MAX = 60

export type ExerciseTagCatalogue = { readonly topics: readonly string[]; readonly equipment: readonly string[] }

/** The topic and equipment lists of each discipline, in the order a filter shows them. */
export const EXERCISE_TAG_CATALOGUE: Readonly<Record<DisciplineId, ExerciseTagCatalogue>> = {
  football: {
    topics: [
      'ball_mastery',
      'dribbling_1v1',
      'passing_receiving',
      'shooting',
      'heading',
      'defending',
      'goalkeeping',
      'small_sided_games',
      'coordination',
      'speed',
      'fun_games',
    ],
    equipment: [
      'balls',
      'cones',
      'discs',
      'poles',
      'hurdles',
      'ladders',
      'bibs',
      'mini_goals',
      'full_goals',
      'rebounder',
    ],
  },
  swimming: {
    topics: [
      'water_familiarisation',
      'breathing',
      'floating',
      'kicking',
      'front_crawl',
      'backstroke',
      'breaststroke',
      'butterfly',
      'starts_turns',
      'endurance',
      'fun_games',
    ],
    equipment: ['kickboards', 'pull_buoys', 'fins', 'noodles', 'sinking_toys', 'hoops', 'snorkels', 'lane_ropes'],
  },
  other: {
    topics: ['warm_up_games', 'coordination', 'strength', 'speed', 'flexibility', 'balance', 'team_games', 'fun_games'],
    equipment: ['balls', 'cones', 'hoops', 'mats', 'ropes', 'bibs'],
  },
}

/** The topic and equipment lists of a discipline; an unknown id falls back to the default discipline's lists. */
export function exerciseTagCatalogue(discipline: string | null | undefined): ExerciseTagCatalogue {
  return EXERCISE_TAG_CATALOGUE[disciplineTemplate(discipline).id]
}

/** The age category values the discipline's template defines (the values every club that took the template shares). */
export function templateAgeCategoryValues(discipline: string | null | undefined): string[] {
  return disciplineTemplate(discipline).ageCategories.map((category) => category.value)
}

export type ExerciseTags = {
  parts: string[]
  ageCategories: string[]
  topics: string[]
  equipment: string[]
  playersMin: number | null
  playersMax: number | null
}

export type ExerciseTagField = keyof ExerciseTags

export type ExerciseTagCheck =
  { ok: true; tags: ExerciseTags } | { ok: false; field: ExerciseTagField; value: string | null }

function inOrder(values: readonly string[], order: readonly string[]): string[] {
  const chosen = new Set(values)
  return order.filter((value) => chosen.has(value))
}

function playersProblem(min: number | null, max: number | null): ExerciseTagField | null {
  if (min === null && max === null) return null
  if (min === null) return 'playersMin'
  if (max === null) return 'playersMax'
  const fits = (value: number) =>
    Number.isInteger(value) && value >= EXERCISE_PLAYERS.min && value <= EXERCISE_PLAYERS.max
  if (!fits(min)) return 'playersMin'
  if (!fits(max) || max < min) return 'playersMax'
  return null
}

/**
 * The tags checked against the discipline's lists and returned in catalogue order without duplicates: at least one
 * part; topics and equipment from the lists; age categories as given (a template value or a value the club added,
 * 1–60 characters; the caller's own dictionary decides which), template values first in the template's order; the
 * number of players both empty or both 1–200 with from ≤ to. The first problem names its field and value.
 */
export function checkExerciseTags(discipline: string | null | undefined, tags: ExerciseTags): ExerciseTagCheck {
  const catalogue = exerciseTagCatalogue(discipline)
  const unknown = (field: ExerciseTagField, values: readonly string[], allowed: readonly string[]) => {
    const value = values.find((candidate) => !allowed.includes(candidate))
    return value === undefined ? null : { ok: false as const, field, value }
  }
  const problem =
    unknown('parts', tags.parts, EXERCISE_TAG_PARTS) ??
    unknown('topics', tags.topics, catalogue.topics) ??
    unknown('equipment', tags.equipment, catalogue.equipment)
  if (problem) return problem
  if (tags.parts.length === 0) return { ok: false, field: 'parts', value: null }
  const badAge = tags.ageCategories.find(
    (value) => value.trim().length === 0 || value.length > EXERCISE_AGE_CATEGORY_MAX,
  )
  if (badAge !== undefined) return { ok: false, field: 'ageCategories', value: badAge }
  const players = playersProblem(tags.playersMin, tags.playersMax)
  if (players) return { ok: false, field: players, value: null }
  const template = templateAgeCategoryValues(discipline)
  const ages = [...new Set(tags.ageCategories)]
  return {
    ok: true,
    tags: {
      parts: inOrder(tags.parts, EXERCISE_TAG_PARTS),
      ageCategories: [...inOrder(ages, template), ...ages.filter((value) => !template.includes(value))],
      topics: inOrder(tags.topics, catalogue.topics),
      equipment: inOrder(tags.equipment, catalogue.equipment),
      playersMin: tags.playersMin,
      playersMax: tags.playersMax,
    },
  }
}
