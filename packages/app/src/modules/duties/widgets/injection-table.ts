import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `duties` injection table (volunteer duty spec M-D1, S-D1; #1126): the member and the staff "Duties" sections on
 * `activities`' session page, the Today tile on `people`'s `/club` (M-D3, #1127) and the free-places badge of the
 * staff session list (phase 3, #1128), so neither module imports anything of `duties`.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:occurrence:member-sections': [{ widgetId: 'duties.injection.session-duties', priority: 80 }],
  'vereino:club:occurrence:sections': [{ widgetId: 'duties.injection.session-duties-staff', priority: 80 }],
  'vereino:club:today:sections': [{ widgetId: 'duties.injection.club-today', priority: 85 }],
  // Phase 3 (#1128): "Duties: N free places" on the staff session list.
  'vereino:club:sessions:row-badges': [{ widgetId: 'duties.injection.session-row-badge', priority: 90 }],
}

export default injectionTable
