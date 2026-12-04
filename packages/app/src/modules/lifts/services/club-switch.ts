// `lifts.clubSwitch` (web push spec phase 2, *Reuse and Ownership Map*; #1124): whether lifts are on for the caller's
// club, for a module that must show or hide something of lifts without reading `club_core` itself — `web_push` shows the
// push category "Lifts" only while it answers true. Read only, in the caller's tenant and organization. The consumer
// resolves the token with `hasRegistration`, so `lifts` stays optional for it: without the module there is no switch.
import type { AwilixContainer } from 'awilix'
import { clubLiftsSettings, type LiftsScope } from './directory'

/** The DI token a consumer resolves (`web_push/services/directory.ts`). */
export const LIFTS_CLUB_SWITCH = 'lifts.clubSwitch'

export type LiftsClubSwitch = { enabled(scope: LiftsScope): Promise<boolean> }

export function createClubSwitch(container: AwilixContainer): LiftsClubSwitch {
  return {
    async enabled(scope) {
      return (await clubLiftsSettings(container, scope)).enabled
    },
  }
}
