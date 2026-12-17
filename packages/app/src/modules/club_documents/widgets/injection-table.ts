import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `club_documents` injection table (participation declarations spec *Reuse* rows Today card, Ward and profile pages;
 * #1697): the "Documents to confirm" card on `people`'s Today page, and "Documents" of a ward (`/club/wards/[personId]`,
 * the spot `vereino:club:ward:sections`) and of the member themself (`/club/profile`), so `people` imports nothing of
 * `club_documents`.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:today:sections': [{ widgetId: 'club_documents.injection.club-today', priority: 95 }],
  'vereino:club:ward:sections': [{ widgetId: 'club_documents.injection.club-ward-documents', priority: 100 }],
  'vereino:club:profile:sections': [{ widgetId: 'club_documents.injection.club-own-documents', priority: 120 }],
}

export default injectionTable
