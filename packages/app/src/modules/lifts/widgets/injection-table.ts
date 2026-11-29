import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `lifts` injection table (parent lifts spec M-P1, M-P4; #922): the "Lifts" section on `activities`' session page
 * (spot `vereino:club:occurrence:member-sections`) and the lifts tile on `people`'s Today page, so neither module
 * imports `lifts`.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:occurrence:member-sections': [{ widgetId: 'lifts.injection.session-lifts', priority: 100 }],
  'vereino:club:today:sections': [{ widgetId: 'lifts.injection.club-today', priority: 90 }],
}

export default injectionTable
