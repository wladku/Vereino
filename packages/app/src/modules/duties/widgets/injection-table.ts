import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `duties` injection table (volunteer duty spec M-D1, S-D1; #1126): the member and the staff "Duties" sections on
 * `activities`' session page, and the Today tile on `people`'s `/club` (M-D3, #1127), so neither module imports
 * anything of `duties`.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:occurrence:member-sections': [{ widgetId: 'duties.injection.session-duties', priority: 80 }],
  'vereino:club:occurrence:sections': [{ widgetId: 'duties.injection.session-duties-staff', priority: 80 }],
  'vereino:club:today:sections': [{ widgetId: 'duties.injection.club-today', priority: 85 }],
}

export default injectionTable
