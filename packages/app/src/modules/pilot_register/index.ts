import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

export const metadata: ModuleInfo = {
  name: 'pilot_register',
  title: 'Pilot register',
  version: '0.1.0',
  description:
    "The operator's pilot register (pilot register spec, D-048; #993): one row per club in the operator scope with the start (captured at the club administrator's first sign-in on production), length, end date, status, first paid month and an audited history.",
  author: 'Vereino',
  license: 'AGPL-3.0-only',
  // The club's identifiers come from `club_core` (its settings, its `club_core.club.created`/`.deleted` events).
  requires: ['club_core'],
}
