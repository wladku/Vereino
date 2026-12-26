// The `training` data export contributor (training outlines spec *Security* → *Export and anonymisation*, REQ-O04;
// person data export spec DD-X01; #1638): `people` declares the contract (`people/services/data-export.ts`) and reads
// it with `hasRegistration`; `training` registers it in `di.ts` under `people.dataExport.training`, an optional module
// outside `DATA_EXPORT_CONTRIBUTOR_MODULES` (#1409), so its sections carry the module id `training`. Every read is
// narrowed to the subject's tenant and organization; the library tenant is never read (its entries are snapshots the
// library service alone touches). The name consent itself is `people`'s (`publishNameConsentAt` of the subject record).
// Every section is always present, empty for a person who wrote no outline; the exercise library (#1690) adds the
// exercises the person saved, the season plan (#2027) the weeks they wrote.
import type { DataExportRow, PersonDataExportContributor } from '../../people/services/data-export'
import { Exercise, Outline, OutlineAuthor, PlanWeek } from '../data/entities'
import {
  TRAINING_EXPORT_ACTIVITY,
  TRAINING_EXPORT_MODULE,
  authorTermsExportRow,
  exerciseExportRow,
  outlineExportRow,
  planWeekExportRow,
} from '../lib/data-export'

/** The token `people` reads (`dataExportContributorToken('training')`). */
export const TRAINING_DATA_EXPORT_CONTRIBUTOR = 'people.dataExport.training'

export function createDataExportContribution(): PersonDataExportContributor {
  return {
    async export(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      const outlines = await em.find(
        Outline,
        { ...scope, authorPersonId: subject.personId, deletedAt: null },
        { orderBy: { createdAt: 'asc', id: 'asc' } },
      )
      const terms = await em.find(
        OutlineAuthor,
        { ...scope, personId: subject.personId, deletedAt: null },
        { orderBy: { acceptedAt: 'asc', id: 'asc' } },
      )
      const exercises = await em.find(
        Exercise,
        { ...scope, authorPersonId: subject.personId, deletedAt: null },
        { orderBy: { createdAt: 'asc', id: 'asc' } },
      )
      const weeks = await em.find(
        PlanWeek,
        { ...scope, createdByPersonId: subject.personId, deletedAt: null },
        { orderBy: { weekStart: 'asc', id: 'asc' } },
      )
      const section = (table: string, rows: object[]) => ({
        module: TRAINING_EXPORT_MODULE,
        table,
        activity: TRAINING_EXPORT_ACTIVITY,
        portable: true,
        rows: rows as unknown as DataExportRow[],
      })
      return {
        sections: [
          section(
            'training_outlines',
            outlines.map((row) =>
              outlineExportRow({
                id: row.id,
                language: row.language,
                topic: row.topic,
                goal: row.goal,
                specificGoals: row.specificGoals,
                ageCategory: row.ageCategory,
                durationMinutes: row.durationMinutes,
                playersCount: row.playersCount ?? null,
                equipment: row.equipment,
                parts: row.parts,
                files: row.files,
                sectionId: row.sectionId ?? null,
                groupId: row.groupId ?? null,
                activityId: row.activityId ?? null,
                occurrenceId: row.occurrenceId ?? null,
                sourceOutlineId: row.sourceOutlineId ?? null,
                originEntryId: row.originEntryId ?? null,
                publishedEntryId: row.publishedEntryId ?? null,
                publishedVisibility: row.publishedVisibility ?? null,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
              }),
            ),
          ),
          section('training_authors', terms.map(authorTermsExportRow)),
          section(
            'training_exercises',
            exercises.map((row) =>
              exerciseExportRow({
                id: row.id,
                visibility: row.visibility,
                discipline: row.discipline,
                language: row.language,
                name: row.name,
                minutes: row.minutes,
                organisation: row.organisation,
                coachingPoints: row.coachingPoints,
                parts: row.parts,
                ageCategories: row.ageCategories,
                topics: row.topics,
                equipment: row.equipment,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
                sectionId: row.sectionId ?? null,
                image: row.image ?? null,
                playersMin: row.playersMin ?? null,
                playersMax: row.playersMax ?? null,
                origin: row.origin ?? null,
              }),
            ),
          ),
          section(
            'training_plan_weeks',
            weeks.map((row) =>
              planWeekExportRow({
                id: row.id,
                groupId: row.groupId,
                weekStart: row.weekStart,
                theme: row.theme,
                goal: row.goal,
                note: row.note,
                outlineId: row.outlineId ?? null,
                createdAt: row.createdAt,
                updatedAt: row.updatedAt,
              }),
            ),
          ),
        ],
        actorCounts: [],
      }
    },
  }
}
