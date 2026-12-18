// `yarn mercato training library-disciplines` (exercise library spec phase 2, *Data Models* →
// `training_library_entries`, Q-EX10, Q-EX13; E52-S03, #1723): sets the discipline of the library entries published
// before the column existed. Shell only. It walks the clubs through the club list service (`clubCoreClubList`, shell
// caller) and, in each club's own scope, reads the discipline of its published outlines' sections and sets it on their
// entries through `trainingLibrary` (only entries that club published). Idempotent; `dryRun` counts without writing.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { ClubCoreClubList } from '../../club_core/services/club-list'
import { Outline } from '../data/entities'
import { exerciseDiscipline } from '../lib/exercises'
import { sectionDiscipline } from './directory'
import { TRAINING_LIBRARY, type TrainingLibrary } from './library'

const CLUB_CORE_CLUB_LIST = 'clubCoreClubList'

export type LibraryDisciplinesResult = { clubs: number; published: number; changed: number; dryRun: boolean }

export async function syncLibraryDisciplines(
  container: AwilixContainer,
  options: { dryRun: boolean },
): Promise<LibraryDisciplinesResult> {
  const library = container.resolve<TrainingLibrary>(TRAINING_LIBRARY)
  await library.requireScope()
  const clubs = await container.resolve<ClubCoreClubList>(CLUB_CORE_CLUB_LIST).listClubs({ kind: 'shell' })
  const result: LibraryDisciplinesResult = { clubs: clubs.length, published: 0, changed: 0, dryRun: options.dryRun }
  const em = container.resolve<EntityManager>('em').fork()
  for (const entry of clubs) {
    const club = { tenantId: entry.tenantId, organizationId: entry.organizationId }
    await em.transactional(async (tx) => {
      const outlines = await tx.find(Outline, { ...club, publishedEntryId: { $ne: null }, deletedAt: null })
      if (outlines.length === 0) return
      const sections = new Map<string, string | null>()
      const disciplines: { outlineId: string; discipline: string }[] = []
      for (const outline of outlines) {
        const key = outline.sectionId ?? ''
        if (!sections.has(key)) sections.set(key, await sectionDiscipline(container, club, outline.sectionId, tx))
        disciplines.push({
          outlineId: outline.id,
          discipline: exerciseDiscipline(sections.get(key) ?? null, undefined),
        })
      }
      result.published += disciplines.length
      if (options.dryRun) return
      result.changed += await library.setDisciplines(tx, club, disciplines)
    })
  }
  return result
}
