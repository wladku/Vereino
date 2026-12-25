import { createModuleEvents } from '@open-mercato/shared/modules/events'

/**
 * Events of `account_links` (guardian account spec *API* → Events; #1139): payloads carry one club's ids only (S4.6),
 * emitted in the scope of the club whose row changed, never another club's ids. Phase 1 emits `.linked` when an
 * invitation links a club account; `.unlinked` when a club deletion, a departure or the cleanup removes a row. Phase 4
 * (#1142) emits `.merged` for both rows of a merge and `.unlinked` for the rows a person's own unlink removes.
 * `.password.copied` (#1954) follows each copy of a person's own new password into their linked account in one club
 * (`account_links.password.copy`, outcome `copied`): that account's sessions ended, and `activities` ends its calendar
 * feeds (calendar subscription feed spec REQ-CF09). Its payload names the club's user (`userId`).
 */
const events = [
  {
    id: 'account_links.membership.linked',
    label: 'Club account linked',
    entity: 'membership',
    category: 'lifecycle',
  },
  {
    id: 'account_links.membership.merged',
    label: 'Club account merged into an account',
    entity: 'membership',
    category: 'lifecycle',
  },
  {
    id: 'account_links.membership.unlinked',
    label: 'Club account unlinked',
    entity: 'membership',
    category: 'lifecycle',
  },
  {
    id: 'account_links.password.copied',
    label: 'Own password copied into a linked club account',
    entity: 'membership',
    category: 'lifecycle',
  },
] as const

export const eventsConfig = createModuleEvents({ moduleId: 'account_links', events })

/** Type-safe emitter for `account_links` events. */
export const emitAccountLinksEvent = eventsConfig.emit

export type AccountLinksEventId = (typeof events)[number]['id']

export default eventsConfig
