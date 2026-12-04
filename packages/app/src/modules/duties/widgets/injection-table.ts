import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `duties` injection table (volunteer duty spec M-D1, S-D1; #1126): the member and the staff "Duties" sections on
 * `activities`' session page, so `activities` imports nothing of `duties`.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:occurrence:member-sections': [{ widgetId: 'duties.injection.session-duties', priority: 80 }],
  'vereino:club:occurrence:sections': [{ widgetId: 'duties.injection.session-duties-staff', priority: 80 }],
}

export default injectionTable
