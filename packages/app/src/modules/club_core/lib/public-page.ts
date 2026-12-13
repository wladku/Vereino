// The `club_core` blocks of the public pages (club spec DD-28, DD-29, glossary *Publication*; REQ-025): what a guest
// gets for the club and for one public section. Pure: a block the club disabled is left out of the result (absent from
// the API response, not hidden by the page), and an enabled block with nothing to show is left out as well. Blocks of
// later modules (groups, schedule, prices, places) come from optional DI providers and are merged by the service.
import { isBlockPublished, isPublicLinkUrl, type Publication, type PublicationBlock } from './publication'

/** Section content written for publication (glossary *Section*: "for publication" fields, never people records). */
export type SectionPublicContent = {
  publicDescription: string | null
  publicConditions: string | null
  publicContactName: string | null
  publicContactEmail: string | null
  publicContactPhone: string | null
}

export type SectionMaterialRow = {
  id: string
  title: string
  fileName: string
  mimeType: string
  fileSize: number
  isPublic: boolean
}

export type PublicMaterial = {
  id: string
  title: string
  fileName: string
  mimeType: string
  fileSize: number
  url: string
}

export type PublicContact = { name: string | null; email: string | null; phone: string | null }

/** The `club_core` blocks of a section page; `description` is the description half of `description_schedule`. */
export type ClubCoreSectionBlocks = {
  description?: { text: string }
  conditions?: { text: string }
  materials?: { items: PublicMaterial[] }
  contact?: PublicContact
}

/** Response keys `club_core` owns; a block provider of another module never overwrites them. */
export const CLUB_CORE_BLOCK_KEYS = ['description', 'conditions', 'materials', 'contact'] as const

const filled = (value: string | null | undefined): value is string => typeof value === 'string' && value.trim() !== ''

/** The section's `club_core` blocks for a guest, in page order. */
export function sectionBlocks(
  publication: Publication,
  content: SectionPublicContent,
  materials: readonly SectionMaterialRow[],
  materialUrl: (materialId: string) => string,
): ClubCoreSectionBlocks {
  const blocks: ClubCoreSectionBlocks = {}
  if (isBlockPublished(publication, 'description_schedule') && filled(content.publicDescription)) {
    blocks.description = { text: content.publicDescription }
  }
  if (isBlockPublished(publication, 'conditions') && filled(content.publicConditions)) {
    blocks.conditions = { text: content.publicConditions }
  }
  const published = materials.filter((material) => material.isPublic)
  if (isBlockPublished(publication, 'materials') && published.length > 0) {
    blocks.materials = {
      items: published.map(({ id, title, fileName, mimeType, fileSize }) => ({
        id,
        title,
        fileName,
        mimeType,
        fileSize,
        url: materialUrl(id),
      })),
    }
  }
  const contact: PublicContact = {
    name: filled(content.publicContactName) ? content.publicContactName : null,
    email: filled(content.publicContactEmail) ? content.publicContactEmail : null,
    phone: filled(content.publicContactPhone) ? content.publicContactPhone : null,
  }
  if (isBlockPublished(publication, 'contact') && (contact.name || contact.email || contact.phone)) {
    blocks.contact = contact
  }
  return blocks
}

/** The club's own contact on its page: the club phone, only with the `contact` block. */
export function clubContact(publication: Publication, contactPhone: string | null): { phone: string } | null {
  return isBlockPublished(publication, 'contact') && filled(contactPhone) ? { phone: contactPhone } : null
}

/** The club's own documents in the page footer (README 3.1, #195): each URL, or null when the club has none. */
export type PublicClubLinks = { rules: string | null; privacyPolicy: string | null }

const publishedLink = (url: string | null): string | null => (url !== null && isPublicLinkUrl(url) ? url : null)

/**
 * The footer links of every public page: the rules and the privacy policy, each only when the club filled it in. No
 * block gates them (owner decision on #195); a stored value that is not an http(s) URL is left out.
 */
export function clubLinks(rulesUrl: string | null, privacyPolicyUrl: string | null): PublicClubLinks {
  return { rules: publishedLink(rulesUrl), privacyPolicy: publishedLink(privacyPolicyUrl) }
}

/**
 * Which optional links the public header shows (navigation spec REQ-N09; E09-S07 #261): "Facilities" while the club
 * publishes its facility calendars (`places_calendar`); "Events" while it publishes its events page P-06 (the `events`
 * block, REQ-N13, #263).
 */
export type PublicClubNav = { facilities: boolean; events: boolean }

export function clubNav(publication: Publication): PublicClubNav {
  return {
    facilities: isBlockPublished(publication, 'places_calendar'),
    events: isBlockPublished(publication, 'events'),
  }
}

/** A material a guest may download: public, of a public section, with the `materials` block on. */
export function isMaterialPublished(publication: Publication, material: Pick<SectionMaterialRow, 'isPublic'>): boolean {
  return isBlockPublished(publication, 'materials') && material.isPublic
}

/**
 * Whether a block provider of another module may contribute: the club publishes its block and the provider's key does
 * not collide with a `club_core` key.
 */
export function providerMayContribute(
  publication: Publication,
  provider: { block: PublicationBlock; key: string },
): boolean {
  return (
    isBlockPublished(publication, provider.block) && !(CLUB_CORE_BLOCK_KEYS as readonly string[]).includes(provider.key)
  )
}

/** The CLDR plural forms the public page catalogs carry for counted text (en: one, other; pl: one, few, many). */
export type PluralForm = 'one' | 'few' | 'many' | 'other'

/** The catalog form of a count in a locale, e.g. "2 grupy" (`few`) vs "5 grup" (`many`); `zero`/`two` fall to `other`. */
export function pluralForm(locale: string, count: number): PluralForm {
  const form = new Intl.PluralRules(locale).select(count)
  return form === 'one' || form === 'few' || form === 'many' ? form : 'other'
}

/** The translate function the public page labels take (`useT()` of the page). */
export type PublicTranslate = (key: string, params?: Record<string, string | number>) => string

/**
 * The age line of a public group card: "Age 7–9", "Age 7+", "Age up to 9", or one age with its plural form when both
 * ends are the same year ("Wiek 9 lat", "Age 9"; #1451); null without an age rule.
 */
export function groupAgeLabel(
  t: PublicTranslate,
  locale: string,
  ageFrom: number | null,
  ageTo: number | null,
): string | null {
  if (ageFrom !== null && ageTo !== null) {
    if (ageFrom === ageTo) {
      return t(`club_core.public.classes.ageExact.${pluralForm(locale, ageFrom)}`, { age: ageFrom })
    }
    return t('club_core.public.classes.ageRange', { from: ageFrom, to: ageTo })
  }
  if (ageFrom !== null) return t('club_core.public.classes.ageFrom', { from: ageFrom })
  if (ageTo !== null) return t('club_core.public.classes.ageTo', { to: ageTo })
  return null
}

/** The `tel:` link of a published phone: the digits and `+` only, so "+48 600 100 200" dials. */
export function phoneHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

/** The club page's sign-up sections (`blocks.signUp`, #1447): the open forms, as `enrolment.publicSignUp` answers. */
export type PublicSignUpBlock = { sections: readonly { sectionSlug: string; path: string }[] }

/** Where the club page's one "Sign up a child" action leads; null shows no action (no dead end). */
export type SignUpTarget = { kind: 'form'; href: string } | { kind: 'sections'; href: string }

/**
 * The target of the club page's sign-up action (#1447): the one open form itself, the section list when several
 * sections take sign-ups, and no action when none does or the block is missing or malformed.
 */
export function signUpTarget(block: unknown): SignUpTarget | null {
  if (!block || typeof block !== 'object') return null
  const sections = (block as { sections?: unknown }).sections
  if (!Array.isArray(sections) || sections.length === 0) return null
  if (sections.length > 1) return { kind: 'sections', href: '#sections' }
  const path = (sections[0] as { path?: unknown } | null)?.path
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//')
    ? { kind: 'form', href: path }
    : null
}

/** A public group card as the level filter reads it (`groups.publicCatalog`, #1502). */
type LevelledCard = { readonly levelName?: string | null }

/**
 * The level filter of a section's public classes (any-discipline spec REQ-AD05, #1502): the distinct level names of the
 * cards in the order they first appear, or none while fewer than two levels differ (a filter with one choice filters
 * nothing).
 */
export function publicLevels(cards: readonly LevelledCard[]): string[] {
  const levels = [...new Set(cards.flatMap((card) => (card.levelName ? [card.levelName] : [])))]
  return levels.length > 1 ? levels : []
}

/** The cards at `level` (every card for null, or for a level no card has any more). */
export function cardsAtLevel<T extends LevelledCard>(cards: readonly T[], level: string | null): T[] {
  if (level === null || !cards.some((card) => card.levelName === level)) return [...cards]
  return cards.filter((card) => card.levelName === level)
}
