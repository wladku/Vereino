// `trainingLibrary` (training outlines spec DD-O10, DD-O10a, DD-O11…DD-O15; REQ-O11…REQ-O16; E24-S05, #685): the only
// code that reads or writes the library tenant. Its scope is the configured library tenant and organization
// (`VEREINO_LIBRARY_TENANT_ID`, `VEREINO_LIBRARY_ORGANIZATION_ID`), never a scope from a request; a club request reaches
// it only through the publish, copy, rating, use and report commands, and a publication copies an allow-listed
// snapshot (no session, group or person ids; images with their metadata stripped). Readers see only `listed` entries
// at the visibilities they may see; the source club and outline of an entry never leave this service, raters are
// pseudonymous keys (DD-O12). Without the configuration the library is off and every entry point answers 404
// `library_not_configured`. The exercise library (Q-EX13, #1690; phase 2, #1723) reads the exercises of listed entries
// here too: `searchExercises` and `outlineExercise` (the load of `training.outlines.load_exercise`, source `outline`)
// expand the parts of listed entries in the configured scope, and `setDisciplines` serves the shell-only
// `training library-disciplines`. Phase 3 (#1690) adds shared exercises (`training_library_exercises`, DD-EX02): the
// publication of a club's own or club exercise as an allow-listed snapshot (`publishExercise`), its withdrawal, its
// uses, ratings and reports (rows of the three library tables with `subject = 'exercise'`, DD-EX06), the club level's
// withdrawal, the author's name stripped, the club's deletion, the operator's moderation and the public read. Phase 4
// (#1736) adds the starter base: `syncStarter` upserts Vereino's starter rows (`kind = 'starter'`) from the repository's
// starter files for the shell-only `training starter-sync` (DD-EX13).
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AttachmentService } from '@open-mercato/core/modules/attachments'
import type { AwilixContainer } from 'awilix'
import { detectFileFormat, FORMAT_MIME_TYPES } from '@vereino/core'
import { libraryErrorsFor, trainingErrors } from '../api/errors'
import { LibraryEntry, LibraryRating, LibraryReport, LibraryUse, SharedExercise } from '../data/entities'
import {
  entriesAdaptedFrom,
  libraryRatingTotals,
  recomputeLibraryAggregates,
  recomputeSharedExerciseAggregates,
  reportingClubs,
  searchLibraryEntryIds,
  searchLibraryExerciseItems,
  sharedExerciseRatingTotals,
} from '../data/queries'
import { stripImageMetadata } from '../lib/image-metadata'
import {
  LIBRARY_LICENCE,
  LIBRARY_LICENCE_URL,
  RANKING_PRIOR_WEIGHT,
  aboveLevel,
  allRaterKeys,
  averageRating,
  currentRaterKey,
  hiddenByReports,
  likePattern,
  meanRating,
  partsWithExercises,
  publicReporterKey,
  readCredit,
  readLibraryConfig,
  readLibraryParts,
  withoutAuthorName,
  type LibraryConfig,
  type LibraryCredit,
  type LibraryExercise,
  type LibraryLevel,
  type LibraryParts,
  type LibrarySearch,
  type LibrarySnapshot,
  type ModerationAction,
  type PublishVisibility,
  type ReportReason,
} from '../lib/library'
import {
  ageCategoryLabels,
  exerciseContentHash,
  lookupOutlineExercise,
  outlineExerciseClub,
  outlineExerciseRef,
  parseOutlineExerciseRef,
  searchesOutlineExercises,
  type LibraryExerciseSearch,
  type OutlineExerciseRef,
} from '../lib/library-exercises'
import {
  isSharedExerciseRef,
  sharedExerciseClub,
  sharedKindsFor,
  type LibrarySubject,
  type SharedExerciseKind,
} from '../lib/library-shared-exercises'
import type { OutlinePart } from '../lib/outline'
import {
  STARTER_LICENCE,
  STARTER_VISIBILITY,
  planStarterSync,
  starterCredit,
  starterHash,
  type StarterPlan,
  type StarterRow,
  type StarterSet,
} from '../lib/starter'

export const TRAINING_LIBRARY = 'trainingLibrary'

/** The owner of a library image: the entry it belongs to (`attachments` owner and only assignment). */
export const LIBRARY_IMAGE_OWNER_ENTITY = 'training:library_entry'
export const LIBRARY_IMAGE_PARTITION = 'privateAttachments'
/** The owner of a shared exercise's image: the library exercise row (`attachments` owner and only assignment). */
export const LIBRARY_EXERCISE_IMAGE_OWNER_ENTITY = 'training:library_exercise'

export type LibraryScope = { tenantId: string; organizationId: string }

/** Who reads the library: a signed-in user of a club (with their person, when linked) or a guest of the public page. */
export type LibraryViewer = { kind: 'club'; organizationId: string; personId: string | null } | { kind: 'public' }

export type LibraryCardView = {
  id: string
  visibility: PublishVisibility
  language: string
  topic: string
  ageCategory: string
  durationMinutes: number
  parts: OutlinePart[]
  credit: LibraryCredit
  averageRating: number | null
  ratingCount: number
  userCount: number
  publishedAt: string
  /** The entry was published by the viewer's own club. */
  ownClub: boolean
}

export type LibraryEntryView = Omit<LibraryCardView, 'parts'> & {
  goal: string
  specificGoals: string
  playersCount: number | null
  equipment: string
  parts: LibraryParts
  /** One URL per image, in the order the parts' `image` indexes name. */
  images: string[]
  licence: string
  licenceUrl: string
  /** What the signed-in coach did with the entry; null for a guest or a user linked to no person. */
  mine: { used: boolean; stars: number | null; reported: boolean } | null
}

export type LibraryList = {
  items: LibraryCardView[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/** The tags of a shared or starter exercise (DD-EX07; the club's own age categories were dropped at publish). */
export type LibraryExerciseTags = {
  parts: string[]
  ageCategories: string[]
  topics: string[]
  equipment: string[]
  playersMin: number | null
  playersMax: number | null
}

/**
 * An exercise as the library's "Library" tab shows it (exercise library spec DD-EX04, DD-EX05, DD-EX12; #1723, #1690):
 * an exercise of a listed outline (`source: 'outline'`: its outline's topic, age category, rating and uses; no tags) or a
 * shared or starter exercise (its own tags, rating and uses; no outline).
 */
export type LibraryExerciseView = {
  /** An outline exercise: `<entry id>.<part>.<index>.<hash>` (409 `exercise_changed` once changed); else the row id. */
  ref: string
  source: 'outline' | SharedExerciseKind
  entryId: string | null
  part: OutlinePart | null
  index: number | null
  name: string
  minutes: number
  organisation: string
  coachingPoints: string
  imageUrl: string | null
  /** The outline's topic and age category label (outline exercises only). */
  topic: string | null
  ageCategory: string | null
  tags: LibraryExerciseTags | null
  discipline: string
  language: string
  visibility: PublishVisibility
  /** The club the exercise credits (DD-EX03: a club name only). */
  clubName: string
  /** The author, "First L." only with their name consent at publish time. */
  authorName: string | null
  /** The published programme a starter exercise is based on (phase 4). */
  sourceNote: string | null
  /** A shared exercise's version (raised by each re-publication, DD-EX09). */
  version: number | null
  licence: string
  averageRating: number | null
  ratingCount: number
  userCount: number
  publishedAt: string
  ownClub: boolean
  /** What the signed-in coach did with a shared exercise (one exercise's read only); null otherwise. */
  mine: { used: boolean; stars: number | null; reported: boolean } | null
}

export type LibraryExerciseList = {
  items: LibraryExerciseView[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/** An exercise of a listed outline a ref names, found for a load (`changed`: 409 `exercise_changed`). */
export type OutlineExerciseFound =
  | { status: 'ok'; ref: OutlineExerciseRef; entry: LibraryEntry; exercise: LibraryExercise; clubName: string }
  | { status: 'not_found' }
  | { status: 'changed' }

/** The URL of a library exercise's image for a signed-in reader (a guest reads a public shared one's own route). */
export function libraryExerciseImageUrl(ref: string, viewer: LibraryViewer = { kind: 'public' }): string {
  const base = viewer.kind === 'club' ? '/api/training/library/exercises' : '/api/training/public/library/exercises'
  return `${base}/${encodeURIComponent(ref)}/image`
}

/** The credit stored on a shared exercise, read defensively, and its starter source note (phase 4). */
function sharedCreditOf(row: SharedExercise): { credit: LibraryCredit; sourceNote: string | null } {
  const credit = readCredit(row.credit) ?? { clubName: '', authorName: null, adaptedFrom: null }
  const note = (row.credit as { sourceNote?: unknown } | null)?.sourceNote
  return { credit, sourceNote: typeof note === 'string' ? note : null }
}

function sharedViewOf(
  row: SharedExercise,
  viewer: LibraryViewer,
  mine: LibraryExerciseView['mine'] = null,
): LibraryExerciseView {
  const { credit, sourceNote } = sharedCreditOf(row)
  return {
    ref: row.id,
    source: row.kind === 'starter' ? 'starter' : 'shared',
    entryId: null,
    part: null,
    index: null,
    name: row.name,
    minutes: row.minutes,
    organisation: row.organisation,
    coachingPoints: row.coachingPoints,
    imageUrl: row.image ? libraryExerciseImageUrl(row.id, viewer) : null,
    topic: null,
    ageCategory: null,
    tags: {
      parts: [...row.parts],
      ageCategories: [...row.ageCategories],
      topics: [...row.topics],
      equipment: [...row.equipment],
      playersMin: row.playersMin ?? null,
      playersMax: row.playersMax ?? null,
    },
    discipline: row.discipline,
    language: row.language,
    visibility: row.visibility as PublishVisibility,
    clubName: sharedExerciseClub(credit),
    authorName: credit.authorName,
    sourceNote,
    version: row.version,
    licence: row.licence,
    averageRating: averageRating(row),
    ratingCount: row.ratingCount,
    userCount: row.userCount,
    publishedAt: row.publishedAt.toISOString(),
    ownClub: viewer.kind === 'club' && viewer.organizationId === row.sourceOrganizationId,
    mine,
  }
}

function exerciseViewOf(
  row: LibraryEntry,
  position: { part: OutlinePart; index: number },
  exercise: LibraryExercise,
  viewer: LibraryViewer,
): LibraryExerciseView {
  const credit = readCredit(row.credit) ?? { clubName: '', authorName: null, adaptedFrom: null }
  const ref = outlineExerciseRef({ entryId: row.id, ...position, hash: exerciseContentHash(exercise) })
  return {
    ref,
    source: 'outline',
    entryId: row.id,
    part: position.part,
    index: position.index,
    name: exercise.name,
    minutes: exercise.minutes,
    organisation: exercise.organisation,
    coachingPoints: exercise.coachingPoints,
    imageUrl: exercise.image === null ? null : libraryExerciseImageUrl(ref, viewer),
    topic: row.topic,
    ageCategory: row.ageCategory,
    tags: null,
    discipline: row.discipline,
    language: row.language,
    visibility: row.visibility as PublishVisibility,
    clubName: outlineExerciseClub(exercise, credit),
    authorName: credit.authorName,
    sourceNote: null,
    version: null,
    licence: row.licence,
    averageRating: averageRating(row),
    ratingCount: row.ratingCount,
    userCount: row.userCount,
    publishedAt: row.publishedAt.toISOString(),
    ownClub: viewer.kind === 'club' && viewer.organizationId === row.sourceOrganizationId,
    mine: null,
  }
}

/** A file a publication or a copy writes: already checked and stripped. */
export type LibraryImageFile = { buffer: Buffer; fileName: string; mimeType: string }

const PUBLIC_VISIBILITIES = ['public'] as const
const CLUB_VISIBILITIES = ['clubs', 'public'] as const

function visibilitiesFor(viewer: LibraryViewer): readonly string[] {
  return viewer.kind === 'public' ? PUBLIC_VISIBILITIES : CLUB_VISIBILITIES
}

/** The URL of an entry's image as the viewer reads it. */
export function libraryImageUrl(entryId: string, index: number, viewer: LibraryViewer): string {
  const base = viewer.kind === 'public' ? '/api/training/public/library' : '/api/training/library'
  return `${base}/${encodeURIComponent(entryId)}/images/${String(index)}`
}

function cardOf(row: LibraryEntry, viewer: LibraryViewer): LibraryCardView {
  return {
    id: row.id,
    visibility: row.visibility as PublishVisibility,
    language: row.language,
    topic: row.topic,
    ageCategory: row.ageCategory,
    durationMinutes: row.durationMinutes,
    parts: partsWithExercises(readLibraryParts(row.parts)),
    credit: readCredit(row.credit) ?? { clubName: '', authorName: null, adaptedFrom: null },
    averageRating: averageRating(row),
    ratingCount: row.ratingCount,
    userCount: row.userCount,
    publishedAt: row.publishedAt.toISOString(),
    ownClub: viewer.kind === 'club' && viewer.organizationId === row.sourceOrganizationId,
  }
}

function attachments(container: AwilixContainer): AttachmentService | null {
  return container.hasRegistration('attachmentService')
    ? container.resolve<AttachmentService>('attachmentService')
    : null
}

function imageOwner(recordId: string, entityId: string = LIBRARY_IMAGE_OWNER_ENTITY) {
  return {
    expectedOwner: { entityId, recordId },
    expectedAssignment: { type: entityId, id: recordId },
    expectedPartitionCode: LIBRARY_IMAGE_PARTITION,
  }
}

/** A reporter of a library entry or exercise: a club user, or a guest of the public page by client address. */
export type LibraryReporter = { club: LibraryScope; personId: string } | { address: string }

/** The publication of an outline as the commands hand it over (built from the allow-list snapshot). */
export type PublicationInput = {
  club: LibraryScope
  outlineId: string
  visibility: PublishVisibility
  snapshot: LibrarySnapshot
  /** The discipline of the outline's section (exercise library spec phase 2; #1723). */
  discipline: string
  credit: LibraryCredit
  /** The library attachment ids of the snapshot's images, in index order (uploaded by `uploadImages`). */
  images: string[]
}

export type TrainingLibrary = {
  /** The configuration; null when the library is off. */
  config(): LibraryConfig | null
  /** The library scope, or 404 `library_not_configured`. */
  requireScope(): Promise<LibraryScope>

  // Reads
  search(query: LibrarySearch, viewer: LibraryViewer): Promise<LibraryList>
  /** One listed entry the viewer may see, or null. */
  view(entryId: string, viewer: LibraryViewer): Promise<LibraryEntryView | null>
  /** The snapshot of a listed entry the viewer may see (for a copy), or null. */
  snapshotOf(
    entryId: string,
    viewer: LibraryViewer,
    em?: EntityManager,
  ): Promise<{ entry: LibraryEntry; parts: LibraryParts; credit: LibraryCredit } | null>
  /** The bytes of image `index` of a listed entry the viewer may see, or null. */
  readImage(entryId: string, index: number, viewer: LibraryViewer): Promise<LibraryImageFile | null>
  /**
   * The exercises of listed outlines the viewer may see (exercise library spec DD-EX04, BR-EX2, BR-EX2a; #1723): the
   * parts of listed entries expanded on read, so a withdrawn, hidden or removed outline's exercises are gone at once.
   */
  searchExercises(query: LibraryExerciseSearch, viewer: LibraryViewer): Promise<LibraryExerciseList>
  /** The exercise of a listed outline a ref names, for a load (`em`: the load's transaction). */
  outlineExercise(ref: string, viewer: LibraryViewer, em?: EntityManager): Promise<OutlineExerciseFound>
  /** One exercise of a listed outline as the read route shows it. */
  viewExercise(
    ref: string,
    viewer: LibraryViewer,
  ): Promise<{ status: 'ok'; view: LibraryExerciseView } | { status: 'not_found' } | { status: 'changed' }>
  /** The bytes of a library exercise's image (an outline's or a shared one's), or null. */
  readExerciseImage(ref: string, viewer: LibraryViewer): Promise<LibraryImageFile | null>
  /** A listed shared or starter exercise the viewer may see (`em`: a load's transaction), or null. */
  sharedExercise(id: string, viewer: LibraryViewer, em?: EntityManager): Promise<SharedExercise | null>
  /** The shared row of a club's exercise (whatever its status), or null. */
  publishedSharedExercise(em: EntityManager, club: LibraryScope, exerciseId: string): Promise<SharedExercise | null>
  /** The entry an outline of `club` is published as, or null. */
  publishedEntry(em: EntityManager, club: LibraryScope, outlineId: string): Promise<LibraryEntry | null>

  // Files (each upload is its own transaction of the platform `attachments` module)
  /**
   * Strips each image's metadata and stores it in the library tenant, owned by `entryId`: one attachment id per file,
   * in order, or null for a file it cannot clean (left out of the publication).
   */
  uploadImages(entryId: string, files: readonly (LibraryImageFile | null)[]): Promise<(string | null)[]>
  /** Releases library images (after the commit that stopped referencing them); a failure keeps the file. */
  releaseImages(entryId: string, attachmentIds: readonly string[]): Promise<void>
  /** Strips the image's metadata and stores it owned by the shared exercise `exerciseId`; null when it cannot. */
  uploadExerciseImage(exerciseId: string, file: LibraryImageFile | null): Promise<string | null>
  /** Releases shared exercises' images (after the commit that stopped referencing them). */
  releaseExerciseImages(images: ReadonlyMap<string, readonly string[]>): Promise<void>

  // Writes in the caller's transaction (`em`)
  /** Creates or replaces the entry of the outline; returns it and the images the replaced snapshot held. */
  publish(
    em: EntityManager,
    input: PublicationInput,
    entryId: string,
  ): Promise<{ entry: LibraryEntry; replacedImages: string[] }>
  /** Deletes entries with their ratings, uses and reports; returns the deleted entries' images by entry. */
  deleteEntries(em: EntityManager, entryIds: readonly string[]): Promise<Map<string, string[]>>
  /**
   * Sets the discipline of the club's entries by their source outline (`training library-disciplines`, shell only;
   * #1723): only entries the club published; returns the entries changed.
   */
  setDisciplines(
    em: EntityManager,
    club: LibraryScope,
    disciplines: readonly { outlineId: string; discipline: string }[],
  ): Promise<number>
  /**
   * Creates or replaces the shared row of a club's exercise (DD-EX09: a re-publication raises `version` and keeps the
   * row's ratings, uses and moderation state); returns it and the image the replaced snapshot held.
   */
  publishExercise(
    em: EntityManager,
    input: SharedExercisePublication,
    exerciseId: string,
  ): Promise<{ row: SharedExercise; replacedImage: string | null }>
  /** Deletes shared exercises with their ratings, uses and reports; returns their images by row. */
  deleteSharedExercises(em: EntityManager, ids: readonly string[]): Promise<Map<string, string[]>>
  /** The club's shared exercises above `level` (REQ-EX05). */
  sharedExercisesAboveLevel(em: EntityManager, club: LibraryScope, level: LibraryLevel): Promise<SharedExercise[]>
  /** Removes the author's name from the credit of the club's shared exercises published from `exerciseIds`. */
  stripExerciseAuthorName(em: EntityManager, club: LibraryScope, exerciseIds: readonly string[]): Promise<number>
  /** Records a use of a shared exercise by each person of the club (BR-EX4: a use unlocks the rating). */
  recordExerciseUses(
    em: EntityManager,
    exerciseId: string,
    club: LibraryScope,
    personIds: readonly string[],
  ): Promise<number>
  /** BR-EX4: sets the person's rating of a shared exercise; 409 `rating_requires_use` without a use. */
  rateExercise(
    em: EntityManager,
    exerciseId: string,
    club: LibraryScope,
    personId: string,
    stars: number,
  ): Promise<SharedExercise>
  /** REQ-EX06: a report of a shared exercise; hides it at three clubs. */
  reportExercise(
    em: EntityManager,
    exerciseId: string,
    reporter: LibraryReporter,
    input: { reason: ReportReason; note: string | null },
    viewer: LibraryViewer,
  ): Promise<{ row: SharedExercise; hidden: boolean }>
  /** One shared exercise as a reader sees it (with what the coach did with it), or null. */
  viewSharedExercise(id: string, viewer: LibraryViewer): Promise<LibraryExerciseView | null>
  /** A guest's report of a public shared exercise, in its own transaction. */
  reportExerciseAsGuest(
    id: string,
    address: string,
    input: { reason: ReportReason; note: string | null },
  ): Promise<void>
  /** The club's entries above `level` (BR-O5). */
  entriesAboveLevel(em: EntityManager, club: LibraryScope, level: LibraryLevel): Promise<LibraryEntry[]>
  /** Records a use by each person of the club (one row per rater key; a repeat counts another session). */
  recordUses(em: EntityManager, entryId: string, club: LibraryScope, personIds: readonly string[]): Promise<number>
  /** BR-O6: sets the person's rating; 409 `rating_requires_use` without a use. */
  rate(em: EntityManager, entryId: string, club: LibraryScope, personId: string, stars: number): Promise<LibraryEntry>
  /** REQ-O15: a club user's report; hides the entry at three clubs (DD-O14). */
  report(
    em: EntityManager,
    entryId: string,
    reporter: LibraryReporter,
    input: { reason: ReportReason; note: string | null },
    viewer: LibraryViewer,
  ): Promise<{ entry: LibraryEntry; hidden: boolean }>
  /** Removes the author's name from the entries `entryIds` and from the copies that credit them as origin. */
  stripAuthorName(em: EntityManager, entryIds: readonly string[]): Promise<number>
  /** Deletes every rating, use and report of the person's keys (all versions); returns the rows removed. */
  eraseRater(em: EntityManager, club: LibraryScope, personId: string): Promise<number>
  /**
   * Club deletion: the club's entries and shared exercises and every rating, use and report of its coaches (many-clubs
   * BR-M4); returns the images of both, to release after the commit.
   */
  eraseClub(
    em: EntityManager,
    club: LibraryScope,
  ): Promise<{
    tables: { table: string; rows: number }[]
    images: Map<string, string[]>
    exerciseImages: Map<string, string[]>
  }>
  /** Counts what `eraseClub` would delete (a dry run). */
  countClub(em: EntityManager, club: LibraryScope): Promise<{ table: string; rows: number }[]>

  /** A guest's report from the public page (P-O1), in its own transaction. */
  reportAsGuest(entryId: string, address: string, input: { reason: ReportReason; note: string | null }): Promise<void>

  // Operator (`library-moderate`)
  moderation(em?: EntityManager): Promise<LibraryEntry[]>
  /** `moderate` in its own transaction (the CLI). */
  moderateNow(entryId: string, action: Exclude<ModerationAction, 'list'>): Promise<LibraryEntry | null>
  moderate(em: EntityManager, entryId: string, action: Exclude<ModerationAction, 'list'>): Promise<LibraryEntry | null>
  /** The shared and starter exercises hidden after reports or reported at all. */
  exerciseModeration(em?: EntityManager): Promise<SharedExercise[]>
  /** The operator's decision on a shared exercise, in its own transaction (the CLI). */
  moderateExerciseNow(id: string, action: Exclude<ModerationAction, 'list'>): Promise<SharedExercise | null>
  /**
   * Upserts one starter set (`training starter-sync`, shell only; DD-EX13, phase 4, #1736) in its own transaction:
   * adds new keys, raises the version of changed rows, lists again a removed key that is back, sets the rows whose key
   * left the file to `removed` (never deleted). `dryRun` plans without writing.
   */
  syncStarter(set: StarterSet, options: { dryRun: boolean }): Promise<StarterPlan>
}

/** The publication of a club's exercise as the command hands it over (an allow-listed snapshot, DD-EX02). */
export type SharedExercisePublication = {
  club: LibraryScope
  exerciseId: string
  visibility: PublishVisibility
  discipline: string
  language: string
  content: { name: string; minutes: number; organisation: string; coachingPoints: string }
  tags: LibraryExerciseTags
  credit: LibraryCredit
  /** The library attachment of the image (uploaded by `uploadExerciseImage`), or null. */
  image: string | null
}

export function createTrainingLibrary(
  container: AwilixContainer,
  env: Record<string, string | undefined> = process.env,
): TrainingLibrary {
  const config = readLibraryConfig(env)
  const scopeOrNull = (): LibraryScope | null =>
    config ? { tenantId: config.tenantId, organizationId: config.organizationId } : null
  const requireScope = async (): Promise<LibraryScope> => {
    const scope = scopeOrNull()
    if (!scope) return trainingErrors.throw('library_not_configured')
    return scope
  }
  const emOf = (em?: EntityManager) => em ?? container.resolve<EntityManager>('em').fork()

  /** A listed entry the viewer may see. */
  async function visibleEntry(em: EntityManager, entryId: string, viewer: LibraryViewer) {
    const scope = await requireScope()
    return em.findOne(LibraryEntry, {
      id: entryId,
      ...scope,
      status: 'listed',
      deletedAt: null,
      visibility: { $in: [...visibilitiesFor(viewer)] },
    })
  }

  async function mineOf(
    em: EntityManager,
    scope: LibraryScope,
    entryId: string,
    viewer: LibraryViewer,
    subject: LibrarySubject = 'outline',
  ) {
    if (viewer.kind !== 'club' || !viewer.personId || !config) return null
    const keys = allRaterKeys(config, viewer.organizationId, viewer.personId)
    const where = { ...scope, subject, entryId, raterKey: { $in: keys } }
    const [use, rating, report] = await Promise.all([
      em.count(LibraryUse, where),
      em.findOne(LibraryRating, where),
      em.count(LibraryReport, where),
    ])
    return { used: use > 0, stars: rating?.stars ?? null, reported: report > 0 }
  }

  async function deleteEntries(em: EntityManager, entryIds: readonly string[]): Promise<Map<string, string[]>> {
    const scope = await requireScope()
    const images = new Map<string, string[]>()
    if (entryIds.length === 0) return images
    const rows = await em.find(LibraryEntry, { ...scope, id: { $in: [...entryIds] } })
    const ids = rows.map((row) => row.id)
    if (ids.length === 0) return images
    for (const row of rows) images.set(row.id, Array.isArray(row.images) ? [...row.images] : [])
    const where = { ...scope, subject: 'outline', entryId: { $in: ids } }
    await em.nativeDelete(LibraryRating, where)
    await em.nativeDelete(LibraryUse, where)
    await em.nativeDelete(LibraryReport, where)
    await em.nativeDelete(LibraryEntry, { ...scope, id: { $in: ids } })
    return images
  }

  /** A listed shared or starter exercise the viewer may see. */
  async function visibleShared(em: EntityManager, id: string, viewer: LibraryViewer) {
    const scope = await requireScope()
    return em.findOne(SharedExercise, {
      id,
      ...scope,
      status: 'listed',
      deletedAt: null,
      visibility: { $in: [...visibilitiesFor(viewer)] },
    })
  }

  async function deleteSharedExercises(em: EntityManager, ids: readonly string[]): Promise<Map<string, string[]>> {
    const scope = await requireScope()
    const images = new Map<string, string[]>()
    if (ids.length === 0) return images
    const rows = await em.find(SharedExercise, { ...scope, id: { $in: [...ids] } })
    const found = rows.map((row) => row.id)
    if (found.length === 0) return images
    for (const row of rows) images.set(row.id, row.image ? [row.image.attachmentId] : [])
    const where = { ...scope, subject: 'exercise', entryId: { $in: found } }
    await em.nativeDelete(LibraryRating, where)
    await em.nativeDelete(LibraryUse, where)
    await em.nativeDelete(LibraryReport, where)
    await em.nativeDelete(SharedExercise, { ...scope, id: { $in: found } })
    return images
  }

  /** The rows of `subject` the rater keys of a person or the club's coaches touched, split by subject (erasures). */
  async function touchedBy(em: EntityManager, where: Record<string, unknown>) {
    const rows = [
      ...(await em.find(LibraryRating, where, { fields: ['entryId', 'subject'] })),
      ...(await em.find(LibraryUse, where, { fields: ['entryId', 'subject'] })),
      ...(await em.find(LibraryReport, where, { fields: ['entryId', 'subject'] })),
    ]
    return {
      entries: rows.filter((row) => row.subject !== 'exercise').map((row) => row.entryId),
      exercises: rows.filter((row) => row.subject === 'exercise').map((row) => row.entryId),
    }
  }

  /** Records a use per person of the club (one row per rater key; a repeat counts another session). */
  async function recordUsesOf(
    em: EntityManager,
    subject: LibrarySubject,
    entryId: string,
    club: LibraryScope,
    personIds: readonly string[],
  ): Promise<number> {
    const scope = await requireScope()
    if (!config || personIds.length === 0) return 0
    let recorded = 0
    for (const personId of new Set(personIds)) {
      const keys = allRaterKeys(config, club.organizationId, personId)
      const existing = await em.findOne(LibraryUse, { ...scope, subject, entryId, raterKey: { $in: keys } })
      if (existing) {
        existing.occurrenceCount += 1
        existing.updatedAt = new Date()
      } else {
        const key = currentRaterKey(config, club.organizationId, personId)
        em.persist(
          em.create(LibraryUse, {
            ...scope,
            subject,
            entryId,
            raterKey: key.key,
            raterKeyVersion: key.version,
            raterOrganizationId: club.organizationId,
            occurrenceCount: 1,
          }),
        )
      }
      recorded += 1
    }
    await em.flush()
    return recorded
  }

  /** BR-O6, BR-EX4: the person's rating after a use; 409 `rating_requires_use` without one. */
  async function rateOf(
    em: EntityManager,
    subject: LibrarySubject,
    entryId: string,
    club: LibraryScope,
    personId: string,
    stars: number,
  ): Promise<void> {
    const scope = await requireScope()
    if (!config) return trainingErrors.throw('library_not_configured')
    const keys = allRaterKeys(config, club.organizationId, personId)
    const used = await em.count(LibraryUse, { ...scope, subject, entryId, raterKey: { $in: keys } })
    if (used === 0) return libraryErrorsFor(subject).throw('rating_requires_use')
    const existing = await em.findOne(LibraryRating, { ...scope, subject, entryId, raterKey: { $in: keys } })
    if (existing) {
      existing.stars = stars
      existing.updatedAt = new Date()
    } else {
      const key = currentRaterKey(config, club.organizationId, personId)
      em.persist(
        em.create(LibraryRating, {
          ...scope,
          subject,
          entryId,
          raterKey: key.key,
          raterKeyVersion: key.version,
          raterOrganizationId: club.organizationId,
          stars,
        }),
      )
    }
    await em.flush()
  }

  /** REQ-O15, REQ-EX06: one report per rater key; returns the number of clubs that reported it now. */
  async function reportOf(
    em: EntityManager,
    subject: LibrarySubject,
    entryId: string,
    reporter: LibraryReporter,
    input: { reason: ReportReason; note: string | null },
  ): Promise<number> {
    const scope = await requireScope()
    if (!config) return trainingErrors.throw('library_not_configured')
    const keys =
      'address' in reporter
        ? [publicReporterKey(config, reporter.address).key]
        : allRaterKeys(config, reporter.club.organizationId, reporter.personId)
    if ((await em.count(LibraryReport, { ...scope, subject, entryId, raterKey: { $in: keys } })) > 0) {
      return libraryErrorsFor(subject).throw('library_report_exists')
    }
    const key =
      'address' in reporter
        ? publicReporterKey(config, reporter.address)
        : currentRaterKey(config, reporter.club.organizationId, reporter.personId)
    em.persist(
      em.create(LibraryReport, {
        ...scope,
        subject,
        entryId,
        raterKey: key.key,
        raterKeyVersion: key.version,
        raterOrganizationId: 'address' in reporter ? null : reporter.club.organizationId,
        reason: input.reason,
        note: input.note,
      }),
    )
    await em.flush()
    return reportingClubs(em, scope, entryId, subject)
  }

  return {
    config: () => config,
    requireScope,

    async search(query, viewer) {
      const scope = await requireScope()
      const em = emOf()
      const mean = meanRating(await libraryRatingTotals(em, scope))
      const { ids, total } = await searchLibraryEntryIds(
        em,
        scope,
        {
          visibilities: visibilitiesFor(viewer),
          pattern: query.q ? likePattern(query.q) : null,
          ageCategory: query.ageCategory || null,
          part: query.part ?? null,
        },
        { sort: query.sort, mean, weight: RANKING_PRIOR_WEIGHT },
        { limit: query.pageSize, offset: (query.page - 1) * query.pageSize },
      )
      const rows = ids.length > 0 ? await em.find(LibraryEntry, { id: { $in: ids }, ...scope }) : []
      const byId = new Map(rows.map((row) => [row.id, row]))
      const items = ids.flatMap((id) => {
        const row = byId.get(id)
        return row ? [cardOf(row, viewer)] : []
      })
      return {
        items,
        total,
        page: query.page,
        pageSize: query.pageSize,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      }
    },

    async searchExercises(query, viewer) {
      const scope = await requireScope()
      const empty = { items: [], total: 0, page: query.page, pageSize: query.pageSize, totalPages: 1 }
      const outlines = searchesOutlineExercises(query)
      const kinds = sharedKindsFor(query.source)
      if (!outlines && kinds.length === 0) return empty
      const em = emOf()
      const entries = await libraryRatingTotals(em, scope)
      const shared = await sharedExerciseRatingTotals(em, scope)
      const mean = meanRating({
        ratingSum: entries.ratingSum + shared.ratingSum,
        ratingCount: entries.ratingCount + shared.ratingCount,
      })
      const { items: found, total } = await searchLibraryExerciseItems(
        em,
        scope,
        {
          visibilities: visibilitiesFor(viewer),
          outlines,
          kinds,
          pattern: query.q ? likePattern(query.q) : null,
          part: query.part ?? null,
          ageCategory: query.ageCategory ?? null,
          ageCategoryLabels: query.ageCategory ? ageCategoryLabels(query.ageCategory, query.discipline) : null,
          topic: query.topic ?? null,
          equipment: query.equipment ?? null,
          players: query.players ?? null,
          discipline: query.discipline ?? null,
        },
        { sort: query.sort, mean, weight: RANKING_PRIOR_WEIGHT },
        { limit: query.pageSize, offset: (query.page - 1) * query.pageSize },
      )
      const entryIds = [...new Set(found.flatMap((item) => (item.source === 'outline' ? [item.entryId] : [])))]
      const sharedIds = found.flatMap((item) => (item.source === 'outline' ? [] : [item.exerciseId]))
      const rows = entryIds.length > 0 ? await em.find(LibraryEntry, { id: { $in: entryIds }, ...scope }) : []
      const byId = new Map(rows.map((row) => [row.id, { row, parts: readLibraryParts(row.parts) }]))
      const sharedRows = sharedIds.length > 0 ? await em.find(SharedExercise, { id: { $in: sharedIds }, ...scope }) : []
      const sharedById = new Map(sharedRows.map((row) => [row.id, row]))
      const items = found.flatMap((item): LibraryExerciseView[] => {
        if (item.source !== 'outline') {
          const row = sharedById.get(item.exerciseId)
          return row ? [sharedViewOf(row, viewer)] : []
        }
        const entry = byId.get(item.entryId)
        const part = item.part as OutlinePart
        const exercise = entry?.parts[part].at(item.index)
        return entry && exercise ? [exerciseViewOf(entry.row, { part, index: item.index }, exercise, viewer)] : []
      })
      return {
        items,
        total,
        page: query.page,
        pageSize: query.pageSize,
        totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      }
    },

    async outlineExercise(ref, viewer, em) {
      const parsed = parseOutlineExerciseRef(ref)
      if (!parsed) return { status: 'not_found' }
      const row = await visibleEntry(emOf(em), parsed.entryId, viewer)
      if (!row) return { status: 'not_found' }
      const found = lookupOutlineExercise(readLibraryParts(row.parts), parsed)
      if (found.status !== 'ok') return found
      const credit = readCredit(row.credit) ?? { clubName: '', authorName: null, adaptedFrom: null }
      return {
        status: 'ok',
        ref: parsed,
        entry: row,
        exercise: found.exercise,
        clubName: outlineExerciseClub(found.exercise, credit),
      }
    },

    async viewExercise(ref, viewer) {
      if (isSharedExerciseRef(ref)) {
        const view = await this.viewSharedExercise(ref, viewer)
        return view ? { status: 'ok', view } : { status: 'not_found' }
      }
      const found = await this.outlineExercise(ref, viewer)
      if (found.status !== 'ok') return found
      return { status: 'ok', view: exerciseViewOf(found.entry, found.ref, found.exercise, viewer) }
    },

    async readExerciseImage(ref, viewer) {
      if (isSharedExerciseRef(ref)) {
        const scope = await requireScope()
        const row = await visibleShared(emOf(), ref, viewer)
        const service = attachments(container)
        if (!row?.image || !service) return null
        try {
          const file = await service.readScoped({
            attachmentId: row.image.attachmentId,
            auth: { sub: 'training:library', tenantId: scope.tenantId, orgId: scope.organizationId, roles: [] },
            ...imageOwner(row.id, LIBRARY_EXERCISE_IMAGE_OWNER_ENTITY),
            requirePrivatePartition: true,
          })
          return { buffer: file.buffer, mimeType: file.mimeType, fileName: file.fileName }
        } catch {
          return null
        }
      }
      const found = await this.outlineExercise(ref, viewer)
      if (found.status !== 'ok' || found.exercise.image === null) return null
      return this.readImage(found.entry.id, found.exercise.image, viewer)
    },

    async sharedExercise(id, viewer, em) {
      return visibleShared(emOf(em), id, viewer)
    },

    async publishedSharedExercise(em, club, exerciseId) {
      const scope = await requireScope()
      return em.findOne(SharedExercise, {
        ...scope,
        kind: 'shared',
        sourceOrganizationId: club.organizationId,
        sourceExerciseId: exerciseId,
        deletedAt: null,
      })
    },

    async viewSharedExercise(id, viewer) {
      const scope = await requireScope()
      const em = emOf()
      const row = await visibleShared(em, id, viewer)
      if (!row) return null
      return sharedViewOf(row, viewer, await mineOf(em, scope, row.id, viewer, 'exercise'))
    },

    async view(entryId, viewer) {
      const scope = await requireScope()
      const em = emOf()
      const row = await visibleEntry(em, entryId, viewer)
      if (!row) return null
      const card = cardOf(row, viewer)
      const images = Array.isArray(row.images) ? row.images : []
      return {
        ...card,
        goal: row.goal,
        specificGoals: row.specificGoals,
        playersCount: row.playersCount ?? null,
        equipment: row.equipment,
        parts: readLibraryParts(row.parts),
        images: images.map((_id, index) => libraryImageUrl(row.id, index, viewer)),
        licence: row.licence,
        licenceUrl: LIBRARY_LICENCE_URL,
        mine: await mineOf(em, scope, row.id, viewer),
      }
    },

    async snapshotOf(entryId, viewer, em) {
      const row = await visibleEntry(emOf(em), entryId, viewer)
      if (!row) return null
      const credit = readCredit(row.credit) ?? { clubName: '', authorName: null, adaptedFrom: null }
      return { entry: row, parts: readLibraryParts(row.parts), credit }
    },

    async readImage(entryId, index, viewer) {
      const scope = await requireScope()
      const row = await visibleEntry(emOf(), entryId, viewer)
      const images = row && Array.isArray(row.images) ? row.images : []
      const attachmentId = images[index]
      const service = attachments(container)
      if (!row || typeof attachmentId !== 'string' || !service) return null
      try {
        const file = await service.readScoped({
          attachmentId,
          auth: { sub: 'training:library', tenantId: scope.tenantId, orgId: scope.organizationId, roles: [] },
          ...imageOwner(row.id),
          requirePrivatePartition: true,
        })
        return { buffer: file.buffer, mimeType: file.mimeType, fileName: file.fileName }
      } catch {
        return null
      }
    },

    async publishedEntry(em, club, outlineId) {
      const scope = await requireScope()
      return em.findOne(LibraryEntry, {
        ...scope,
        sourceOrganizationId: club.organizationId,
        sourceOutlineId: outlineId,
        deletedAt: null,
      })
    },

    async uploadImages(entryId, files) {
      const scope = await requireScope()
      const service = attachments(container)
      const ids: (string | null)[] = []
      for (const file of files) {
        const bytes = file ? new Uint8Array(file.buffer) : null
        const format = bytes ? detectFileFormat(bytes) : null
        const clean = bytes && format ? stripImageMetadata(bytes, format) : null
        if (!service || !file || !format || !clean) {
          ids.push(null)
          continue
        }
        const created = await service.createScoped({
          ...scope,
          entityId: LIBRARY_IMAGE_OWNER_ENTITY,
          recordId: entryId,
          partitionCode: LIBRARY_IMAGE_PARTITION,
          fileName: file.fileName,
          declaredMimeType: FORMAT_MIME_TYPES[format],
          buffer: Buffer.from(clean),
        })
        ids.push(created.id)
      }
      return ids
    },

    async releaseImages(entryId, attachmentIds) {
      const scope = scopeOrNull()
      const service = attachments(container)
      if (!scope || !service?.releaseScoped) return
      for (const attachmentId of attachmentIds) {
        try {
          await service.releaseScoped({ attachmentId, ...scope, ...imageOwner(entryId) })
        } catch {
          // The file stays; an operator can remove it with the entry's tenant.
        }
      }
    },

    async uploadExerciseImage(exerciseId, file) {
      const scope = await requireScope()
      const service = attachments(container)
      const bytes = file ? new Uint8Array(file.buffer) : null
      const format = bytes ? detectFileFormat(bytes) : null
      const clean = bytes && format ? stripImageMetadata(bytes, format) : null
      if (!service || !file || !format || !clean) return null
      const created = await service.createScoped({
        ...scope,
        entityId: LIBRARY_EXERCISE_IMAGE_OWNER_ENTITY,
        recordId: exerciseId,
        partitionCode: LIBRARY_IMAGE_PARTITION,
        fileName: file.fileName,
        declaredMimeType: FORMAT_MIME_TYPES[format],
        buffer: Buffer.from(clean),
      })
      return created.id
    },

    async releaseExerciseImages(images) {
      const scope = scopeOrNull()
      const service = attachments(container)
      if (!scope || !service?.releaseScoped) return
      for (const [exerciseId, ids] of images) {
        for (const attachmentId of ids) {
          try {
            await service.releaseScoped({
              attachmentId,
              ...scope,
              ...imageOwner(exerciseId, LIBRARY_EXERCISE_IMAGE_OWNER_ENTITY),
            })
          } catch {
            // The file stays; an operator can remove it with the library tenant.
          }
        }
      }
    },

    async publishExercise(em, input, exerciseId) {
      const scope = await requireScope()
      const existing = await this.publishedSharedExercise(em, input.club, input.exerciseId)
      const now = new Date()
      const content = {
        visibility: input.visibility,
        discipline: input.discipline,
        language: input.language,
        name: input.content.name,
        minutes: input.content.minutes,
        organisation: input.content.organisation,
        coachingPoints: input.content.coachingPoints,
        image: input.image ? { attachmentId: input.image } : null,
        parts: [...input.tags.parts],
        ageCategories: [...input.tags.ageCategories],
        topics: [...input.tags.topics],
        equipment: [...input.tags.equipment],
        playersMin: input.tags.playersMin,
        playersMax: input.tags.playersMax,
        credit: input.credit as unknown as Record<string, unknown>,
        licence: LIBRARY_LICENCE,
      }
      if (existing) {
        const replacedImage = existing.image?.attachmentId ?? null
        // A re-publication keeps the row, its ratings, uses and moderation state, and raises the version (DD-EX09).
        Object.assign(existing, content, { version: existing.version + 1, updatedAt: now })
        await em.flush()
        return { row: existing, replacedImage }
      }
      const row = em.create(SharedExercise, {
        id: exerciseId,
        ...scope,
        kind: 'shared',
        sourceOrganizationId: input.club.organizationId,
        sourceExerciseId: input.exerciseId,
        starterKey: null,
        status: 'listed',
        version: 1,
        ...content,
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
      })
      em.persist(row)
      await em.flush()
      return { row, replacedImage: null }
    },

    deleteSharedExercises,

    async sharedExercisesAboveLevel(em, club, level) {
      const scope = await requireScope()
      const rows = await em.find(SharedExercise, {
        ...scope,
        kind: 'shared',
        sourceOrganizationId: club.organizationId,
        deletedAt: null,
      })
      return rows.filter((row) => aboveLevel(row.visibility, level))
    },

    async stripExerciseAuthorName(em, club, exerciseIds) {
      const scope = await requireScope()
      if (exerciseIds.length === 0) return 0
      const rows = await em.find(SharedExercise, {
        ...scope,
        kind: 'shared',
        sourceOrganizationId: club.organizationId,
        sourceExerciseId: { $in: [...exerciseIds] },
      })
      let changed = 0
      for (const row of rows) {
        const credit = readCredit(row.credit)
        if (!credit?.authorName) continue
        row.credit = { ...row.credit, authorName: null }
        row.updatedAt = new Date()
        changed += 1
      }
      await em.flush()
      return changed
    },

    async recordExerciseUses(em, exerciseId, club, personIds) {
      const scope = await requireScope()
      const row = await em.findOne(SharedExercise, { ...scope, id: exerciseId, deletedAt: null })
      if (!row || row.status === 'removed') return 0
      const recorded = await recordUsesOf(em, 'exercise', exerciseId, club, personIds)
      await recomputeSharedExerciseAggregates(em, scope, [exerciseId])
      return recorded
    },

    async rateExercise(em, exerciseId, club, personId, stars) {
      const scope = await requireScope()
      const viewer: LibraryViewer = { kind: 'club', organizationId: club.organizationId, personId }
      const row = await visibleShared(em, exerciseId, viewer)
      if (!row) return trainingErrors.throw('exercise_not_found')
      await rateOf(em, 'exercise', exerciseId, club, personId, stars)
      await recomputeSharedExerciseAggregates(em, scope, [exerciseId])
      await em.refresh(row)
      return row
    },

    async reportExercise(em, exerciseId, reporter, input, viewer) {
      const scope = await requireScope()
      const row = await visibleShared(em, exerciseId, viewer)
      if (!row) return trainingErrors.throw('exercise_not_found')
      const clubs = await reportOf(em, 'exercise', exerciseId, reporter, input)
      const hidden = hiddenByReports(row.status as 'listed', clubs)
      if (hidden) {
        row.status = 'hidden_reported'
        row.updatedAt = new Date()
        await em.flush()
      }
      await recomputeSharedExerciseAggregates(em, scope, [exerciseId])
      return { row, hidden }
    },

    async reportExerciseAsGuest(id, address, input) {
      await requireScope()
      await emOf().transactional(async (tx) => {
        await this.reportExercise(tx, id, { address }, input, { kind: 'public' })
      })
    },

    async publish(em, input, entryId) {
      const scope = await requireScope()
      const existing = await em.findOne(LibraryEntry, {
        ...scope,
        sourceOrganizationId: input.club.organizationId,
        sourceOutlineId: input.outlineId,
        deletedAt: null,
      })
      const now = new Date()
      const content = {
        visibility: input.visibility,
        language: input.snapshot.language,
        topic: input.snapshot.topic,
        goal: input.snapshot.goal,
        specificGoals: input.snapshot.specificGoals,
        ageCategory: input.snapshot.ageCategory,
        durationMinutes: input.snapshot.durationMinutes,
        playersCount: input.snapshot.playersCount,
        equipment: input.snapshot.equipment,
        discipline: input.discipline,
        parts: input.snapshot.parts as unknown as Record<string, unknown>,
        images: [...input.images],
        credit: input.credit as unknown as Record<string, unknown>,
        licence: LIBRARY_LICENCE,
      }
      if (existing) {
        const replacedImages = Array.isArray(existing.images) ? [...existing.images] : []
        // A re-publication keeps the entry, its ratings and uses, and its moderation state.
        Object.assign(existing, content, { updatedAt: now })
        await em.flush()
        return { entry: existing, replacedImages }
      }
      const entry = em.create(LibraryEntry, {
        id: entryId,
        ...scope,
        sourceOrganizationId: input.club.organizationId,
        sourceOutlineId: input.outlineId,
        status: 'listed',
        ...content,
        publishedAt: now,
        createdAt: now,
        updatedAt: now,
      })
      em.persist(entry)
      await em.flush()
      return { entry, replacedImages: [] }
    },

    deleteEntries,

    async setDisciplines(em, club, disciplines) {
      const scope = await requireScope()
      if (disciplines.length === 0) return 0
      const wanted = new Map(disciplines.map((item) => [item.outlineId, item.discipline]))
      const rows = await em.find(LibraryEntry, {
        ...scope,
        sourceOrganizationId: club.organizationId,
        sourceOutlineId: { $in: [...wanted.keys()] },
        deletedAt: null,
      })
      let changed = 0
      for (const row of rows) {
        const discipline = wanted.get(row.sourceOutlineId)
        if (!discipline || row.discipline === discipline) continue
        // The discipline is no content of the outline: the entry's `updated_at` stays as it is.
        row.discipline = discipline
        changed += 1
      }
      await em.flush()
      return changed
    },

    async entriesAboveLevel(em, club, level) {
      const scope = await requireScope()
      const rows = await em.find(LibraryEntry, {
        ...scope,
        sourceOrganizationId: club.organizationId,
        deletedAt: null,
      })
      return rows.filter((row) => aboveLevel(row.visibility, level))
    },

    async recordUses(em, entryId, club, personIds) {
      const scope = await requireScope()
      if (!config || personIds.length === 0) return 0
      const entry = await em.findOne(LibraryEntry, { ...scope, id: entryId, deletedAt: null })
      if (!entry || entry.status === 'removed') return 0
      const recorded = await recordUsesOf(em, 'outline', entryId, club, personIds)
      await recomputeLibraryAggregates(em, scope, [entryId])
      return recorded
    },

    async rate(em, entryId, club, personId, stars) {
      const scope = await requireScope()
      if (!config) return trainingErrors.throw('library_not_configured')
      const viewer: LibraryViewer = { kind: 'club', organizationId: club.organizationId, personId }
      const entry = await visibleEntry(em, entryId, viewer)
      if (!entry) return trainingErrors.throw('library_entry_not_found')
      await rateOf(em, 'outline', entryId, club, personId, stars)
      await recomputeLibraryAggregates(em, scope, [entryId])
      await em.refresh(entry)
      return entry
    },

    async report(em, entryId, reporter, input, viewer) {
      const scope = await requireScope()
      if (!config) return trainingErrors.throw('library_not_configured')
      const entry = await visibleEntry(em, entryId, viewer)
      if (!entry) return trainingErrors.throw('library_entry_not_found')
      const clubs = await reportOf(em, 'outline', entryId, reporter, input)
      const hidden = hiddenByReports(entry.status as 'listed', clubs)
      if (hidden) {
        entry.status = 'hidden_reported'
        entry.updatedAt = new Date()
        await em.flush()
      }
      await recomputeLibraryAggregates(em, scope, [entryId])
      return { entry, hidden }
    },

    async stripAuthorName(em, entryIds) {
      const scope = await requireScope()
      if (entryIds.length === 0) return 0
      const own = new Set(entryIds)
      const adapted = await entriesAdaptedFrom(em, scope, entryIds)
      const rows = await em.find(LibraryEntry, { ...scope, id: { $in: [...new Set([...entryIds, ...adapted])] } })
      let changed = 0
      for (const row of rows) {
        const credit = readCredit(row.credit)
        if (!credit) continue
        const next = withoutAuthorName(credit, { own: own.has(row.id), adaptedFromEntryIds: own })
        if (JSON.stringify(next) === JSON.stringify(credit)) continue
        row.credit = next
        row.updatedAt = new Date()
        changed += 1
      }
      await em.flush()
      return changed
    },

    async eraseRater(em, club, personId) {
      const scope = await requireScope()
      if (!config) return 0
      const keys = allRaterKeys(config, club.organizationId, personId)
      // Both subjects (DD-EX06): an erasure deletes the person's rows of outlines and of shared exercises.
      const where = { ...scope, raterKey: { $in: keys } }
      const touched = await touchedBy(em, where)
      let rows = 0
      rows += await em.nativeDelete(LibraryRating, where)
      rows += await em.nativeDelete(LibraryUse, where)
      rows += await em.nativeDelete(LibraryReport, where)
      await recomputeLibraryAggregates(em, scope, touched.entries)
      await recomputeSharedExerciseAggregates(em, scope, touched.exercises)
      return rows
    },

    async eraseClub(em, club) {
      const scope = await requireScope()
      const own = await em.find(LibraryEntry, { ...scope, sourceOrganizationId: club.organizationId })
      const ownIds = own.map((row) => row.id)
      const shared = await em.find(SharedExercise, { ...scope, sourceOrganizationId: club.organizationId })
      const sharedIds = shared.map((row) => row.id)
      const where = { ...scope, raterOrganizationId: club.organizationId }
      const touched = await touchedBy(em, where)
      const counts = {
        training_library_ratings: await em.nativeDelete(LibraryRating, where),
        training_library_uses: await em.nativeDelete(LibraryUse, where),
        training_library_reports: await em.nativeDelete(LibraryReport, where),
      }
      const images = await deleteEntries(em, ownIds)
      const exerciseImages = await deleteSharedExercises(em, sharedIds)
      await recomputeLibraryAggregates(
        em,
        scope,
        touched.entries.filter((id) => !ownIds.includes(id)),
      )
      await recomputeSharedExerciseAggregates(
        em,
        scope,
        touched.exercises.filter((id) => !sharedIds.includes(id)),
      )
      return {
        tables: [
          { table: 'training_library_entries', rows: ownIds.length },
          { table: 'training_library_exercises', rows: sharedIds.length },
          ...Object.entries(counts).map(([table, rows]) => ({ table, rows })),
        ],
        images,
        exerciseImages,
      }
    },

    async countClub(em, club) {
      const scope = scopeOrNull()
      if (!scope) return []
      const where = { ...scope, raterOrganizationId: club.organizationId }
      return [
        {
          table: 'training_library_entries',
          rows: await em.count(LibraryEntry, { ...scope, sourceOrganizationId: club.organizationId }),
        },
        {
          table: 'training_library_exercises',
          rows: await em.count(SharedExercise, { ...scope, sourceOrganizationId: club.organizationId }),
        },
        { table: 'training_library_ratings', rows: await em.count(LibraryRating, where) },
        { table: 'training_library_uses', rows: await em.count(LibraryUse, where) },
        { table: 'training_library_reports', rows: await em.count(LibraryReport, where) },
      ]
    },

    async reportAsGuest(entryId, address, input) {
      await requireScope()
      await emOf().transactional(async (tx) => {
        await this.report(tx, entryId, { address }, input, { kind: 'public' })
      })
    },

    async moderateNow(entryId, action) {
      await requireScope()
      return emOf().transactional((tx) => this.moderate(tx, entryId, action))
    },

    async moderation(em) {
      const scope = await requireScope()
      return emOf(em).find(
        LibraryEntry,
        { ...scope, deletedAt: null, $or: [{ status: 'hidden_reported' }, { reportCount: { $gt: 0 } }] },
        { orderBy: { reportCount: 'desc', publishedAt: 'desc' } },
      )
    },

    async moderate(em, entryId, action) {
      const scope = await requireScope()
      const row = await em.findOne(LibraryEntry, { ...scope, id: entryId, deletedAt: null })
      if (!row) return null
      if (action === 'restore') {
        // The operator decided the entry stays: its reports are settled and no longer count towards hiding it.
        row.status = 'listed'
        await em.nativeDelete(LibraryReport, { ...scope, subject: 'outline', entryId })
      } else {
        row.status = 'removed'
      }
      row.updatedAt = new Date()
      await em.flush()
      await recomputeLibraryAggregates(em, scope, [entryId])
      await em.refresh(row)
      return row
    },

    async exerciseModeration(em) {
      const scope = await requireScope()
      return emOf(em).find(
        SharedExercise,
        { ...scope, deletedAt: null, $or: [{ status: 'hidden_reported' }, { reportCount: { $gt: 0 } }] },
        { orderBy: { reportCount: 'desc', publishedAt: 'desc' } },
      )
    },

    async moderateExerciseNow(id, action) {
      const scope = await requireScope()
      return emOf().transactional(async (tx) => {
        const row = await tx.findOne(SharedExercise, { ...scope, id, deletedAt: null })
        if (!row) return null
        if (action === 'restore') {
          // The operator decided the exercise stays: its reports are settled and no longer count towards hiding it.
          row.status = 'listed'
          await tx.nativeDelete(LibraryReport, { ...scope, subject: 'exercise', entryId: id })
        } else {
          row.status = 'removed'
        }
        row.updatedAt = new Date()
        await tx.flush()
        await recomputeSharedExerciseAggregates(tx, scope, [id])
        await tx.refresh(row)
        return row
      })
    },

    async syncStarter(set, options) {
      const scope = await requireScope()
      return emOf().transactional(async (tx) => {
        const keys = set.rows.map((row) => row.key)
        // A key is unique per language across disciplines (`training_library_exercises_starter_unique`).
        const elsewhere = await tx.find(SharedExercise, {
          ...scope,
          kind: 'starter',
          language: set.language,
          starterKey: { $in: keys },
          discipline: { $ne: set.discipline },
        })
        if (elsewhere.length > 0) {
          throw new Error(
            `[internal] starter keys of another discipline: ${elsewhere.map((row) => String(row.starterKey)).join(', ')}`,
          )
        }
        const stored = await tx.find(SharedExercise, {
          ...scope,
          kind: 'starter',
          discipline: set.discipline,
          language: set.language,
          deletedAt: null,
        })
        const byKey = new Map(stored.map((row) => [String(row.starterKey), row]))
        const plan = planStarterSync(
          set.rows,
          stored.map((row) => ({
            key: String(row.starterKey),
            status: row.status,
            hash: starterHash(starterRowOf(row)),
          })),
        )
        if (options.dryRun) return plan
        const now = new Date()
        const contentOf = (row: StarterRow) => ({
          name: row.name,
          minutes: row.minutes,
          organisation: row.organisation,
          coachingPoints: row.coachingPoints,
          parts: [...row.parts],
          ageCategories: [...row.ageCategories],
          topics: [...row.topics],
          equipment: [...row.equipment],
          playersMin: row.playersMin,
          playersMax: row.playersMax,
          credit: starterCredit(row) as unknown as Record<string, unknown>,
          licence: STARTER_LICENCE,
        })
        const added = new Set(plan.add)
        const changed = new Set(plan.change)
        const restored = new Set(plan.restore)
        for (const row of set.rows) {
          if (added.has(row.key)) {
            tx.persist(
              tx.create(SharedExercise, {
                id: randomUUID(),
                ...scope,
                kind: 'starter',
                sourceOrganizationId: null,
                sourceExerciseId: null,
                starterKey: row.key,
                visibility: STARTER_VISIBILITY,
                status: 'listed',
                discipline: set.discipline,
                language: set.language,
                image: null,
                version: 1,
                ...contentOf(row),
                publishedAt: now,
                createdAt: now,
                updatedAt: now,
              }),
            )
            continue
          }
          const current = byKey.get(row.key)
          if (!current) continue
          if (changed.has(row.key)) {
            Object.assign(current, contentOf(row), { version: current.version + 1, updatedAt: now })
          }
          if (restored.has(row.key)) Object.assign(current, { status: 'listed', updatedAt: now })
        }
        for (const key of plan.remove) {
          const current = byKey.get(key)
          if (current) Object.assign(current, { status: 'removed', updatedAt: now })
        }
        await tx.flush()
        return plan
      })
    },
  }
}

/** A stored starter row read back as the content its file gave (its hash tells a changed text, DD-EX09). */
function starterRowOf(row: SharedExercise): StarterRow {
  const note = (row.credit as { sourceNote?: unknown } | null)?.sourceNote
  return {
    key: String(row.starterKey),
    name: row.name,
    minutes: row.minutes,
    organisation: row.organisation,
    coachingPoints: row.coachingPoints,
    parts: [...row.parts],
    ageCategories: [...row.ageCategories],
    topics: [...row.topics],
    equipment: [...row.equipment],
    playersMin: row.playersMin ?? 0,
    playersMax: row.playersMax ?? 0,
    sourceNote: typeof note === 'string' ? note : '',
  }
}
