// The preferences of the session user as the routes show them (web push spec *Data Models* → `web_push_preferences`;
// REQ-WP04; #1123): the stored row, or the defaults (all categories on, quiet hours 21:00–07:00) before the first save.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { PushPreference } from '../data/entities'
import { defaultCategories, storedCategories } from '../lib/categories'
import { DEFAULT_QUIET_HOURS } from '../lib/quiet-hours'

export type PreferencesView = {
  categories: Record<string, boolean>
  quietEnabled: boolean
  quietStart: string
  quietEnd: string
  offerDismissedAt: string | null
  updatedAt: string | null
}

/** The stored fields a view is built from (a row, or the values a conditional update just wrote). */
export type PreferenceFields = Pick<
  PushPreference,
  'categories' | 'quietEnabled' | 'quietStart' | 'quietEnd' | 'offerDismissedAt' | 'updatedAt'
>

export function preferencesView(row: PreferenceFields | null): PreferencesView {
  if (!row) {
    return {
      categories: defaultCategories(),
      quietEnabled: DEFAULT_QUIET_HOURS.enabled,
      quietStart: DEFAULT_QUIET_HOURS.start,
      quietEnd: DEFAULT_QUIET_HOURS.end,
      offerDismissedAt: null,
      updatedAt: null,
    }
  }
  return {
    categories: storedCategories(row.categories),
    quietEnabled: row.quietEnabled,
    quietStart: row.quietStart,
    quietEnd: row.quietEnd,
    offerDismissedAt: row.offerDismissedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }
}

export async function readPreferences(
  container: AwilixContainer,
  scope: { tenantId: string; organizationId: string },
  userId: string,
): Promise<PreferencesView> {
  const em = container.resolve<EntityManager>('em').fork()
  return preferencesView(await em.findOne(PushPreference, { ...scope, userId }))
}
