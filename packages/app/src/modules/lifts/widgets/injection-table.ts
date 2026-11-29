import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `lifts` injection table (parent lifts spec M-P1, M-P4; #922): the "Lifts" section on `activities`' session page
 * (spot `vereino:club:occurrence:member-sections`) and the lifts tile on `people`'s Today page, so neither module
 * imports `lifts`.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:occurrence:member-sections': [{ widgetId: 'lifts.injection.session-lifts', priority: 100 }],
  'vereino:club:today:sections': [{ widgetId: 'lifts.injection.club-today', priority: 90 }],
  // #923 (M-P5, REQ-LF15): the staff Transport section of the session page and the badge of a staff calendar card.
  'vereino:club:occurrence:sections': [{ widgetId: 'lifts.injection.session-transport', priority: 90 }],
  'vereino:club:sessions:row-badges': [{ widgetId: 'lifts.injection.session-row-badge', priority: 100 }],
}

export default injectionTable
