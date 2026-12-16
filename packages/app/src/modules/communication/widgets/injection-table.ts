import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `communication` injection table (#35): the "Messages" tile of the member "Today" page, mounted on the spot
 * `vereino:club:today:sections` that `people`'s `/club` page renders, so `people` never imports `communication`; and
 * the notification bell (#1665) on the member header spot `vereino:club:shell:header` that every member frame renders.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:today:sections': [{ widgetId: 'communication.injection.club-messages', priority: 90 }],
  'vereino:club:shell:header': [{ widgetId: 'communication.injection.club-notifications', priority: 50 }],
}

export default injectionTable
