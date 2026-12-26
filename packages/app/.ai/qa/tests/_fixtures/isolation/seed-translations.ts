// Platform `translations` records of the cross-club isolation guard (#1061): the administrator stores a translation
// for the age category the club added (a `dictionaries:dictionary_entry`; since Open Mercato 0.11.0 the route accepts
// only an entity type with registered translatable fields and a record of the caller's own scope, #1930). A real club
// administrator holds the platform `admin` role (`CLUB_ADMIN_PLATFORM_ROLE`, club onboarding), whose defaults grant
// `translations.*` and `dictionaries.*`; the test club's administrator holds a test role instead, so the seed adds the
// same grants to it (club B shares club A's role). The rows live in `entity_translations`, narrowed by tenant and
// organization. The translated text is a marker of the club, and the after-probe check proves club A's calls keyed by
// club B's id left club B's row alone.
import { call, uniqueSuffix } from '../club'
import type { ModuleCheck, ModuleSeed } from './seed'

const ENTITY_TYPE = 'dictionaries:dictionary_entry'
const GRANTS = ['translations.*', 'dictionaries.view', 'dictionaries.manage']

type TranslationRow = { translations?: Record<string, Record<string, string | null>> }

type RoleAcl = { features?: string[]; organizations?: string[] | null }

/** Adds the platform `admin` defaults the route needs (`GRANTS`) to the club administrator's role, keeping its other grants. */
async function grantTranslations(api: Parameters<ModuleSeed>[0]['api'], superToken: string, roleId: string) {
  const acl = await api<RoleAcl>('GET', `/api/auth/roles/acl?roleId=${roleId}`, { token: superToken })
  const features = acl.body?.features ?? []
  const missing = GRANTS.filter((grant) => !features.includes(grant))
  if (missing.length === 0) return
  await api('PUT', '/api/auth/roles/acl', {
    token: superToken,
    data: { roleId, features: [...features, ...missing], organizations: acl.body?.organizations ?? null },
  })
}

export const seedTranslations: ModuleSeed = async ({ seeded, api }) => {
  const { refs, club } = seeded
  await grantTranslations(api, club.superToken, club.tenant.roleId)
  refs.translatedEntry = refs.ageCategoryEntry
  refs.translationText = `Tłumaczenie klubu ${seeded.label} ${uniqueSuffix()}`
  await api('PUT', `/api/translations/${ENTITY_TYPE}/${refs.translatedEntry}`, {
    data: { pl: { label: refs.translationText } },
  })
}

/** Club B's translation still holds its seeded text after club A's PUT and DELETE probes named club B's id. */
export const checkTranslations: ModuleCheck = async ({ request, clubs }) => {
  const { B } = clubs
  const url = `/api/translations/${ENTITY_TYPE}/${B.refs.translatedEntry}`
  const result = await call<TranslationRow>(request, 'GET', url, B.tokens.admin)
  const text = result.body?.translations?.pl?.label
  if (result.status === 200 && text === B.refs.translationText) return []
  return [
    `translations: club B's own row ${url} answered ${String(result.status)} ${JSON.stringify(result.body)} after club A's probes (expected its text "${B.refs.translationText}")`,
  ]
}
