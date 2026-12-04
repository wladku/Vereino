import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `account_links` injection table (guardian account spec *Reuse and Ownership Map*; #1139): "I already have an
 * account in another club" on `people`'s invitation page, the club switcher on `people`'s member header and — phase 2,
 * #1140 — the linked clubs' password state on `/club/profile`, so `people` never imports this module.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:invitation:actions': [{ widgetId: 'account_links.injection.invitation-link', priority: 100 }],
  'vereino:club:shell:header': [{ widgetId: 'account_links.injection.club-switcher', priority: 100 }],
  // Phase 2 (#1140): the password state of the other linked clubs on `/club/profile`.
  'vereino:club:profile:sections': [{ widgetId: 'account_links.injection.profile-clubs', priority: 90 }],
}

export default injectionTable
