// The commands of shared exercises (exercise library spec phase 3, *API, Command, and Error Contracts*, DD-EX02,
// DD-EX03, DD-EX06, DD-EX08, DD-EX09, DD-EX11, BR-EX3, BR-EX4; REQ-EX05, REQ-EX06; E52-S04, #1690). Every write to the
// library tenant goes through `trainingLibrary` (DD-O10a); the club side is checked here with the caller's grants:
// - `training.library.publish_exercise` — whoever may change an own or club exercise shares it at `clubs` or `public`,
//   up to the club's widest level (403 `visibility_above_club_level`), after accepting the library terms of the current
//   version (409 `library_terms_required`) and, for an exercise with an image, confirming the rights to it (422
//   `exercise_image_rights_required`, ⚠ L-EX4). The snapshot is allow-listed: fields and tags, the club's own age
//   categories dropped (DD-EX08), the image re-encoded without metadata, the author's name only with their name
//   consent. Publishing again raises the shared row's version and keeps its ratings (DD-EX09).
// - `training.library.withdraw_exercise` — deletes the shared row with its ratings, uses and reports.
// - `training.library.rate_exercise` / `training.library.report_exercise` — one rating (after a use) and one report per
//   coach; reports from three clubs hide the exercise until the operator decides.
import { randomUUID } from 'node:crypto'
import { registerCommand, type CommandHandler } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { foundationErrors, prefetchSessionScope } from '@/modules/foundation'
import type { ActingRole } from '@vereino/core'
import { trainingErrors } from '../api/errors'
import { Exercise } from '../data/entities'
import { averageRating, readLevel, visibilityAllowed, type PublishVisibility } from '../lib/library'
import {
  rateExerciseSchema,
  reportExerciseSchema,
  shareExerciseSchema,
  sharedExerciseCredit,
  sharedTags,
  withdrawExerciseSchema,
} from '../lib/library-shared-exercises'
import { clubLibraryLevel, clubName, findPublicNames, type TrainingScope } from '../services/directory'
import type { LibraryViewer } from '../services/library'
import { ensureLibraryTerms } from '../services/library-club'
import { actorOf, authorizeExercise, readExerciseImage } from './exercises'
import { authorizeSelf, libraryOf, withdrawSharedExercises } from './library'
import { inWriteTransaction, selfPersonId, throwFieldError } from './shared'

/** The audit resource kind of a shared exercise (in the club's tenant, naming the club's exercise). */
export const SHARED_EXERCISE_RESOURCE_KIND = 'training.library_exercise'

const scopeOf = (row: { tenantId: string; organizationId: string }): TrainingScope => ({
  tenantId: row.tenantId,
  organizationId: row.organizationId,
})

async function sharingLog(args: {
  club: TrainingScope
  resourceId: string
  actingRole: ActingRole
  labelKey: string
  fallback: string
  after: Record<string, unknown> | null
  before?: Record<string, unknown> | null
}) {
  const { translate } = await resolveTranslations()
  return {
    actionLabel: translate(args.labelKey, args.fallback),
    resourceKind: SHARED_EXERCISE_RESOURCE_KIND,
    resourceId: args.resourceId,
    tenantId: args.club.tenantId,
    organizationId: args.club.organizationId,
    snapshotBefore: args.before ?? null,
    snapshotAfter: args.after,
    context: { actingRole: args.actingRole },
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Publish and withdraw

export type PublishExerciseResult = {
  exerciseId: string
  sharedId: string
  visibility: PublishVisibility
  version: number
  republished: boolean
  /** The club's own age categories the snapshot left out (DD-EX08). */
  droppedAgeCategories: string[]
  club: TrainingScope
  actingRole: ActingRole
}

const publishExerciseCommand: CommandHandler<Record<string, unknown>, PublishExerciseResult> = {
  id: 'training.library.publish_exercise',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const library = libraryOf(ctx)
    await library.requireScope()
    const actor = await actorOf(ctx)
    // 1. The checks, the terms and the image to copy (the upload is its own transaction).
    const prepared = await inWriteTransaction(ctx, 'training.library.publish_exercise.check', async (em) => {
      // Publishing reads the exercise; it does not edit its content, so an editor open elsewhere keeps its version.
      const authorized = await authorizeExercise(ctx, em, shareExerciseSchema, rawInput, { actor, lock: 'none' })
      const row = authorized.entity as Exercise
      const club = scopeOf(row)
      const { visibility, acceptTerms, confirmImageRights } = authorized.parsed
      if (!visibilityAllowed(visibility, readLevel(await clubLibraryLevel(ctx.container, club, em)))) {
        return trainingErrors.throw('visibility_above_club_level')
      }
      if (row.image && confirmImageRights !== true) {
        return throwFieldError('exercise_image_rights_required', 'confirmImageRights')
      }
      const publisher = selfPersonId(authorized.scope)
      if (!publisher) return foundationErrors.throw('scope_unlinked')
      await ensureLibraryTerms(em, club, publisher, acceptTerms, 'exercise')
      const existing = await library.publishedSharedExercise(em, club, row.id)
      return {
        club,
        exerciseId: row.id,
        visibility,
        actingRole: authorized.actingRole,
        sharedId: existing?.id ?? randomUUID(),
        republished: Boolean(existing),
        image: row.image?.attachmentId ?? null,
      }
    })
    const file = prepared.image
      ? await readExerciseImage(ctx, prepared.club, prepared.exerciseId, prepared.image)
      : null
    const uploaded = file ? await library.uploadExerciseImage(prepared.sharedId, file) : null
    // 2. The snapshot, built again from the exercise as it is now, and the shared row.
    const box: { replaced: string | null; version: number; dropped: string[] } = {
      replaced: null,
      version: 1,
      dropped: [],
    }
    try {
      await inWriteTransaction(ctx, 'training.library.publish_exercise', async (em) => {
        const row = await em.findOne(Exercise, { id: prepared.exerciseId, ...prepared.club, deletedAt: null })
        if (!row) return trainingErrors.throw('exercise_not_found')
        const names = await findPublicNames(ctx.container, prepared.club, [row.authorPersonId], em)
        const credit = sharedExerciseCredit({
          clubName: (await clubName(ctx.container, prepared.club, em)) ?? '',
          authorName: names.get(row.authorPersonId) ?? null,
          origin: row.origin ?? null,
        })
        const shared = sharedTags(row.discipline, {
          parts: row.parts,
          ageCategories: row.ageCategories,
          topics: row.topics,
          equipment: row.equipment,
          playersMin: row.playersMin ?? null,
          playersMax: row.playersMax ?? null,
        })
        const result = await library.publishExercise(
          em,
          {
            club: prepared.club,
            exerciseId: row.id,
            visibility: prepared.visibility,
            discipline: row.discipline,
            language: row.language,
            content: {
              name: row.name,
              minutes: row.minutes,
              organisation: row.organisation,
              coachingPoints: row.coachingPoints,
            },
            tags: shared.tags,
            credit,
            image: uploaded,
          },
          prepared.sharedId,
        )
        box.replaced = result.replacedImage
        box.version = result.row.version
        box.dropped = shared.dropped
        row.publishedExerciseId = result.row.id
        row.publishedVisibility = prepared.visibility
        row.publishedVersion = result.row.version
        await em.flush()
        return true
      })
    } catch (error: unknown) {
      if (uploaded) await library.releaseExerciseImages(new Map([[prepared.sharedId, [uploaded]]]))
      throw error
    }
    if (box.replaced) await library.releaseExerciseImages(new Map([[prepared.sharedId, [box.replaced]]]))
    return {
      exerciseId: prepared.exerciseId,
      sharedId: prepared.sharedId,
      visibility: prepared.visibility,
      version: box.version,
      republished: prepared.republished,
      droppedAgeCategories: box.dropped,
      club: prepared.club,
      actingRole: prepared.actingRole,
    }
  },
  buildLog: ({ result }) =>
    sharingLog({
      club: result.club,
      resourceId: result.exerciseId,
      actingRole: result.actingRole,
      labelKey: 'training.audit.library.publishExercise',
      fallback: 'Share a training exercise in the library',
      after: {
        sharedId: result.sharedId,
        visibility: result.visibility,
        version: result.version,
        republished: result.republished,
      },
    }),
}

export type WithdrawExerciseResult = {
  exerciseId: string
  sharedId: string
  club: TrainingScope
  actingRole: ActingRole
}

const withdrawExerciseCommand: CommandHandler<Record<string, unknown>, WithdrawExerciseResult> = {
  id: 'training.library.withdraw_exercise',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const library = libraryOf(ctx)
    await library.requireScope()
    const actor = await actorOf(ctx)
    const box: { images: Map<string, string[]> } = { images: new Map() }
    const result = await inWriteTransaction(ctx, 'training.library.withdraw_exercise', async (em) => {
      const authorized = await authorizeExercise(ctx, em, withdrawExerciseSchema, rawInput, { actor, lock: 'none' })
      const row = authorized.entity as Exercise
      const club = scopeOf(row)
      const shared = await library.publishedSharedExercise(em, club, row.id)
      if (!shared) return trainingErrors.throw('exercise_not_published')
      box.images = await withdrawSharedExercises(library, em, club, [shared.id])
      return { exerciseId: row.id, sharedId: shared.id, club, actingRole: authorized.actingRole }
    })
    await library.releaseExerciseImages(box.images)
    return result
  },
  buildLog: ({ result }) =>
    sharingLog({
      club: result.club,
      resourceId: result.exerciseId,
      actingRole: result.actingRole,
      labelKey: 'training.audit.library.withdrawExercise',
      fallback: 'Withdraw a training exercise from the library',
      after: null,
      before: { sharedId: result.sharedId },
    }),
}

// ---------------------------------------------------------------------------------------------------------------------
// Rate and report

export type RateExerciseResult = {
  exerciseId: string
  stars: number
  club: TrainingScope
  actingRole: ActingRole
  averageRating: number | null
  ratingCount: number
}

const rateExerciseCommand: CommandHandler<Record<string, unknown>, RateExerciseResult> = {
  id: 'training.library.rate_exercise',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const library = libraryOf(ctx)
    await library.requireScope()
    const sessionScope = await prefetchSessionScope(ctx)
    return inWriteTransaction(ctx, 'training.library.rate_exercise', async (em) => {
      const { authorized, personId, club } = await authorizeSelf(ctx, em, rateExerciseSchema, rawInput, sessionScope)
      const { exerciseId, stars } = rateExerciseSchema.parse(authorized.parsed)
      const row = await library.rateExercise(em, exerciseId, club, personId, stars)
      return {
        exerciseId,
        stars,
        club,
        actingRole: authorized.actingRole,
        averageRating: averageRating(row),
        ratingCount: row.ratingCount,
      }
    })
  },
  buildLog: ({ result }) =>
    sharingLog({
      club: result.club,
      resourceId: result.exerciseId,
      actingRole: result.actingRole,
      labelKey: 'training.audit.library.rateExercise',
      fallback: 'Rate a library training exercise',
      after: { stars: result.stars },
    }),
}

export type ReportExerciseResult = { exerciseId: string; club: TrainingScope; actingRole: ActingRole; hidden: boolean }

const reportExerciseCommand: CommandHandler<Record<string, unknown>, ReportExerciseResult> = {
  id: 'training.library.report_exercise',
  isUndoable: false,
  async execute(rawInput, ctx) {
    const library = libraryOf(ctx)
    await library.requireScope()
    const sessionScope = await prefetchSessionScope(ctx)
    return inWriteTransaction(ctx, 'training.library.report_exercise', async (em) => {
      const { authorized, personId, club } = await authorizeSelf(ctx, em, reportExerciseSchema, rawInput, sessionScope)
      const { exerciseId, reason, note } = reportExerciseSchema.parse(authorized.parsed)
      const viewer: LibraryViewer = { kind: 'club', organizationId: club.organizationId, personId }
      const { hidden } = await library.reportExercise(em, exerciseId, { club, personId }, { reason, note }, viewer)
      return { exerciseId, club, actingRole: authorized.actingRole, hidden }
    })
  },
  buildLog: async ({ result }) => ({
    ...(await sharingLog({
      club: result.club,
      resourceId: result.exerciseId,
      actingRole: result.actingRole,
      labelKey: 'training.audit.library.reportExercise',
      fallback: 'Report a library training exercise',
      after: { hidden: result.hidden },
    })),
    // No redo input: the raw input holds a free-text report note (#1664).
    replayable: false,
  }),
}

registerCommand(publishExerciseCommand)
registerCommand(withdrawExerciseCommand)
registerCommand(rateExerciseCommand)
registerCommand(reportExerciseCommand)
