// The `club_documents` contributions to `people` (participation declarations spec REQ-PD12, *Reuse* rows "Person data
// export" and "Departure, erasure", Q-PD11; #1697): `people` reads both contracts with `hasRegistration`;
// `club_documents` registers them in `di.ts`.
// - export: the subject's confirmations with the document title and version;
// - departure: `preview` lists nothing, `apply`, `undo` and `afterCommit` do nothing (confirmations stay after leaving),
//   `hasHistory` is false (a person created by mistake can still be deleted);
// - erasure: deletes the rows whose subject is the person (`nativeDelete`, as the consent events); the rows where the
//   person only confirmed for a ward stay, and the print shows "guardian (data deleted)".
import type { PersonDataExportContributor } from '../../people/services/data-export'
import type { DepartureContributor } from '../../people/services/departure'
import { ClubDocument, ClubDocumentConfirmation } from '../data/entities'
import { CLUB_DOCUMENTS_EXPORT_ACTIVITY, CLUB_DOCUMENTS_EXPORT_MODULE, confirmationExportRow } from '../lib/data-export'

/** The tokens `people` reads (`dataExportContributorToken('club_documents')`, `departureContributorToken(…)`). */
export const CLUB_DOCUMENTS_DATA_EXPORT_CONTRIBUTOR = 'people.dataExport.club_documents'
export const CLUB_DOCUMENTS_DEPARTURE_CONTRIBUTOR = 'people.departure.club_documents'

export function createDataExportContribution(): PersonDataExportContributor {
  return {
    async export(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      const rows = await em.find(
        ClubDocumentConfirmation,
        { ...scope, subjectPersonId: subject.personId },
        { orderBy: { confirmedAt: 'asc', id: 'asc' } },
      )
      const documentIds = [...new Set(rows.map((row) => row.documentId))]
      const documents = documentIds.length
        ? await em.find(ClubDocument, { ...scope, id: { $in: documentIds } }, { fields: ['id', 'title'] })
        : []
      const titles = new Map(documents.map((row) => [row.id, row.title]))
      return {
        sections:
          rows.length > 0
            ? [
                {
                  module: CLUB_DOCUMENTS_EXPORT_MODULE,
                  table: 'club_documents_confirmations',
                  activity: CLUB_DOCUMENTS_EXPORT_ACTIVITY,
                  portable: true,
                  rows: rows.map((row) => confirmationExportRow(row, titles.get(row.documentId) ?? null)),
                },
              ]
            : [],
        actorCounts: [],
      }
    },
  }
}

export function createDepartureContribution(): DepartureContributor {
  return {
    preview: () => Promise.resolve({ items: [], warnings: [], blockers: [] }),
    apply: () => Promise.resolve({ snapshot: null, changes: [] }),
    undo: () => Promise.resolve([]),
    afterCommit: () => Promise.resolve(),
    hasHistory: () => Promise.resolve(false),
    async erase(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      const rows = await em.nativeDelete(ClubDocumentConfirmation, { ...scope, subjectPersonId: subject.personId })
      const keptForWards = await em.count(ClubDocumentConfirmation, {
        ...scope,
        byPersonId: subject.personId,
        subjectPersonId: { $ne: subject.personId },
      })
      return {
        touched: rows > 0 ? [{ table: 'club_documents_confirmations', rows }] : [],
        kept:
          keptForWards > 0
            ? [
                {
                  category: 'club_documents.confirmations_given_for_wards',
                  basis:
                    'art. 6(1)(b) and 6(1)(f): the ward’s membership agreement and the club’s proof of it (Q-PD14)',
                  retention: 'R3',
                  tables: ['club_documents_confirmations'],
                },
              ]
            : [],
      }
    },
  }
}
