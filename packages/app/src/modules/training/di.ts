import { asFunction } from 'awilix'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import {
  registerClubDataContributor,
  registerClubDeleteBeyondTenant,
  registerEmailTemplate,
  registerPilotSeedContributor,
} from '@/modules/foundation'
import { outlineReturnedTemplate } from './emails/templates'
import notificationTypes from './notifications'
import { TRAINING_CLUB_TABLES } from './lib/club-tables'
import { TRAINING_DATA_EXPORT_CONTRIBUTOR, createDataExportContribution } from './services/data-export-contribution'
import { TRAINING_DEPARTURE_CONTRIBUTOR, createDepartureContribution } from './services/departure-contribution'
import { TRAINING_LIBRARY, createTrainingLibrary, type TrainingLibrary } from './services/library'
import { trainingPilotSeedContributor } from './services/pilot-seed-contributor'
import { TRAINING_OUTLINE_PRESENCE, createOutlinePresence } from './services/outline-presence'
import { TRAINING_OUTLINE_TOPICS, createOutlineTopics } from './services/outline-topics'

/**
 * `trainingOutlineTopics` (training outlines spec DD-O06, #683): the outline topic of each session, which the PZPN
 * schedule export of `activities` reads with `hasRegistration`. The club data contributor names the module's tables for
 * `club_core export-club` and `delete-club` (many clubs spec DD-M09). Phase 4 (#685): `trainingLibrary`, the only code
 * that reads or writes the library tenant (DD-O10); the departure contributor `people.departure.training` (erasure of
 * the person's name and rater rows in the library); and the club deletion's part outside the club's tenant (the club's
 * library entries and shared exercises (exercise library phase 3, #1690) and its coaches' ratings, uses and reports;
 * many-clubs BR-M4, Q-O08). `trainingOutlinePresence`
 * (SZSP copy view spec DD-SZ13, #1023): which sessions have an outline, for the SZSP outline reminder of `activities`.
 * `people.dataExport.training` (REQ-O04, #1638): the outlines a person authored and their library terms, for the
 * art. 15/20 file (an optional contributor outside `people`'s list, #1409).
 */
export function register(container: AppContainer) {
  registerClubDataContributor(container, 'training', TRAINING_CLUB_TABLES)
  // `club_core.pilotSeed.training` (pilot club seed spec PL-D04, #968): the two outlines and the series copies.
  registerPilotSeedContributor(container, trainingPilotSeedContributor)
  // The returned-outline notice (season plan and inspection pack spec phase 3, AF-4; #2028), delivered in-app only.
  // The worker resolves the in-app type from the registry, which only the module's own registration fills there.
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, outlineReturnedTemplate)
  container.register({
    [TRAINING_OUTLINE_TOPICS]: asFunction(() => createOutlineTopics(container)).scoped(),
    [TRAINING_OUTLINE_PRESENCE]: asFunction(() => createOutlinePresence(container)).scoped(),
    [TRAINING_LIBRARY]: asFunction(() => createTrainingLibrary(container)).scoped(),
    [TRAINING_DEPARTURE_CONTRIBUTOR]: asFunction(() => createDepartureContribution(container)).scoped(),
    [TRAINING_DATA_EXPORT_CONTRIBUTOR]: asFunction(() => createDataExportContribution()).scoped(),
  })
  const library = () => container.resolve<TrainingLibrary>(TRAINING_LIBRARY)
  registerClubDeleteBeyondTenant(container, {
    module: 'training',
    count: (em, scope) => library().countClub(em, scope),
    async delete(em, scope) {
      const service = library()
      if (!service.config()) return { tables: [] }
      const { tables, images, exerciseImages } = await service.eraseClub(em, scope)
      return {
        tables,
        afterCommit: async () => {
          for (const [entryId, ids] of images) await service.releaseImages(entryId, ids)
          await service.releaseExerciseImages(exerciseImages)
        },
      }
    },
  })
}
