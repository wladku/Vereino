import type { ModuleInjectionTable } from '@open-mercato/shared/modules/widgets/injection'

/**
 * `account_links` injection table (guardian account spec *Reuse and Ownership Map*; #1139): "I already have an
 * account in another club" on `people`'s invitation page, the club switcher on `people`'s member header, the "Other
 * clubs" tile on Today (#1141), "Accounts in other clubs" on the member profile (phase 2, #1140: the linked clubs'
 * password state; phase 4, #1142: merge and unlink) and the club switcher in the admin panel's top bar (E39-S07,
 * #1148), so `people` never imports this module.
 */
export const injectionTable: ModuleInjectionTable = {
  'vereino:club:invitation:actions': [{ widgetId: 'account_links.injection.invitation-link', priority: 100 }],
  'vereino:club:shell:header': [{ widgetId: 'account_links.injection.club-switcher', priority: 100 }],
  // The same switcher in the admin panel's top bar, for staff linked to several clubs (E39-S07, #1148).
  'backend:topbar:actions': [{ widgetId: 'account_links.injection.panel-club-switcher', priority: 100 }],
  // "Accounts in other clubs" among the profile sections: the linked clubs' password state (phase 2, #1140), merge
  // and unlink (phase 4, #1142).
  'vereino:club:profile:sections': [{ widgetId: 'account_links.injection.profile-accounts', priority: 90 }],
  // "Other clubs" on Today, for a linked account only (#1141).
  'vereino:club:today:sections': [{ widgetId: 'account_links.injection.all-clubs-today', priority: 95 }],
}

export default injectionTable
