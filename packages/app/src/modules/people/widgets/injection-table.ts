import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `people` injection table (people life-cycle spec REQ-L13; #305): the "First administrator" banner on top of every
 * backend page while the club has no administrator, for a user with `auth.users.create`; the "not linked to a person"
 * notice after the sign-in of an account linked to no person (#27, #352); "Copy text for the group chat" on the coach's
 * group page `/club/groups/[id]` (#2052).
 */
export const injectionTable: ModuleInjectionTable = {
  'backend:layout:top': [
    { widgetId: 'people.injection.not-linked-notice', priority: 110 },
    { widgetId: 'people.injection.first-administrator-banner', priority: 100 },
  ],
  'vereino:club:group:actions': [{ widgetId: 'people.injection.club-group-chat-text', priority: 90 }],
}

export default injectionTable
