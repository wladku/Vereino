// Platform `translations` records of the cross-club isolation guard (#1061): the administrator stores a translation
// for the person without an account. A real club administrator holds the platform `admin` role
// (`CLUB_ADMIN_PLATFORM_ROLE`, club onboarding), whose defaults grant `translations.*`; the test club's administrator
// holds a test role instead, so the seed adds the same grant to it (club B shares club A's role). The rows live in
// `entity_translations`, narrowed by tenant and organization. The translated text is a marker of the club, and the
// after-probe check proves club A's writes keyed by club B's id left club B's row alone.
import { call, uniqueSuffix } from '../club'
import type { ModuleCheck, ModuleSeed } from './seed'

const ENTITY_TYPE = 'people:person'

type TranslationRow = { translations?: Record<string, Record<string, string | null>> }

type RoleAcl = { features?: string[]; organizations?: string[] | null }

/** Adds `translations.*` (the platform `admin` default) to the club administrator's role, keeping its other grants. */
async function grantTranslations(api: Parameters<ModuleSeed>[0]['api'], superToken: string, roleId: string) {
  const acl = await api<RoleAcl>('GET', `/api/auth/roles/acl?roleId=${roleId}`, { token: superToken })
  const features = acl.body?.features ?? []
  if (features.includes('translations.*')) return
  await api('PUT', '/api/auth/roles/acl', {
    token: superToken,
    data: { roleId, features: [...features, 'translations.*'], organizations: acl.body?.organizations ?? null },
  })
}

export const seedTranslations: ModuleSeed = async ({ seeded, api }) => {
  const { refs, club } = seeded
  await grantTranslations(api, club.superToken, club.tenant.roleId)
  refs.translatedPerson = refs.plainPerson
  refs.translationText = `Tłumaczenie klubu ${seeded.label} ${uniqueSuffix()}`
  await api('PUT', `/api/translations/${ENTITY_TYPE}/${refs.translatedPerson}`, {
    data: { pl: { note: refs.translationText } },
  })
}

/** Club B's translation still holds its seeded text after club A's PUT and DELETE probes named club B's id. */
export const checkTranslations: ModuleCheck = async ({ request, clubs }) => {
  const { B } = clubs
  const url = `/api/translations/${ENTITY_TYPE}/${B.refs.translatedPerson}`
  const result = await call<TranslationRow>(request, 'GET', url, B.tokens.admin)
  const text = result.body?.translations?.pl?.note
  if (result.status === 200 && text === B.refs.translationText) return []
  return [
    `translations: club B's own row ${url} answered ${String(result.status)} ${JSON.stringify(result.body)} after club A's probes (expected its text "${B.refs.translationText}")`,
  ]
}
