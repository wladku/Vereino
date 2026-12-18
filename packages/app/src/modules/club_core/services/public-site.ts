// The sessionless public pages of a club (club spec DD-23, DD-28, DD-29, DD-35, REQ-025, REQ-028; #29), registered in
// DI as `clubCorePublicSite`. Every read starts with the one approved system-scope operation — the read-only,
// index-backed lookup of the globally unique `public_slug` (`lookupClubByPublicSlug`, AGENTS.md exception D-024/D-026)
// — and every later query carries the tenant and organization it found. An unknown slug, a section that is not public
// (or inactive, deleted, without a slug, or of another club) and a file that is not published all answer the same
// `not_found`; a club whose page is off answers `disabled` and nothing else about it. The public places (#124) need the
// `places_calendar` block too (`disabled` without it) and `is_public_schedule` on an active, live place with a slug
// (DD-29); a place's photos and regulations PDF are served under its public slug. The Events page P-06 (#263) needs the
// `events` block (`disabled` without it) and reads its lists from the optional `activities.publicEvents` contribution;
// so does the tournament page P-T1 of a published club event and its poster and funder logos (club events spec DD-T11;
// #381), read by the event's slug inside the club found by its own slug — no other system-scope lookup.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Organization } from '@open-mercato/core/modules/directory/data/entities'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { clubAccent, type ClubAccent, type VocabularyId } from '@vereino/core'
import { ClubSettings, Place, PlaceFile, Section, SectionMaterial } from '../data/entities'
import { lookupClubByPublicSlug } from '../data/queries'
import { effectiveLogo, nameInitial, type LogoSource } from '../lib/files'
import { sectionVocabularyOf } from '../lib/vocabulary'
import {
  clubContact,
  clubLinks,
  clubNav,
  isMaterialPublished,
  providerMayContribute,
  sectionBlocks,
  type ClubCoreSectionBlocks,
  type PublicClubLinks,
  type PublicClubNav,
} from '../lib/public-page'
import { PLACE_FILE_ASSIGNMENT, PLACE_FILE_OWNER_ENTITY } from '../lib/files'
import {
  isPublicSlug,
  publishedBlocks,
  resolvePublication,
  type Publication,
  type PublicationBlock,
} from '../lib/publication'
import {
  PUBLIC_BLOCK_PROVIDER_TOKENS,
  PUBLIC_EVENTS_PROVIDER_TOKEN,
  PUBLIC_SIGN_UP_PROVIDER_TOKEN,
  type PublicBlockContext,
  type PublicBlockProvider,
  type PublicClubBlockContext,
  type PublicClubEvent,
  type PublicClubEventPart,
  type PublicEventEntry,
  type PublicEventsContext,
  type PublicEventsProvider,
  type PublicSectionBlockContext,
  type PublicSignUpProvider,
  type PublicSignUpSection,
} from './public-blocks'

const logger = createLogger('club_core').child({ component: 'public-site' })

/**
 * A public read's answer. `frame` on `not_found` / `disabled` is the header of a club that publishes its page while the
 * thing asked for is not public (its places calendar, one place; #289), so that page still renders inside the club's
 * frame; absent for an unknown club or one whose page is off.
 */
export type PublicSiteResult<T> =
  | { status: 'not_found'; frame?: PublicClubFrame }
  | { status: 'disabled'; frame?: PublicClubFrame }
  | { status: 'ok'; value: T }

export type PublicLogo = { url: string | null; source: LogoSource; initial: string }

export type PublicClubPage = {
  club: {
    name: string
    slug: string
    description: string | null
    logo: PublicLogo
    contact: PublicClubContact
    links: PublicClubLinks
    /** The club's colour and the text colour on it (#486); null uses the default, `--primary`. */
    accent: ClubAccent | null
    nav: PublicClubNav
  }
  /** The tiles of the public sections; `shortDescription` is the section's tile text (UX parity spec REQ-U02). */
  sections: { name: string; slug: string; logo: PublicLogo; shortDescription: string | null }[]
  /**
   * Blocks of optional providers (group counts, the places link, the open sign-up forms `signUp` of #1447); absent
   * while none contributes. Events: P-06 (#263).
   */
  blocks: Record<string, unknown>
}

/** The club's own contact in the page footer: the club phone, only with the `contact` block (E06-S07, #89). */
export type PublicClubContact = { phone: string } | null

export type PublicSectionPage = {
  club: {
    name: string
    slug: string
    logo: PublicLogo
    contact: PublicClubContact
    links: PublicClubLinks
    /** The club's colour and the text colour on it (#486); null uses the default, `--primary`. */
    accent: ClubAccent | null
    nav: PublicClubNav
  }
  /**
   * `vocabulary`: the words for people of the section (section vocabulary spec REQ-SV08, #1683), so the page speaks
   * them without a session; absent from older servers.
   */
  section: { name: string; slug: string; logo: PublicLogo; vocabulary: VocabularyId }
  blocks: ClubCoreSectionBlocks & Record<string, unknown>
}

/** A published file and the exact attachment owner and assignment the read must match. */
export type PublicFileRef = {
  tenantId: string
  organizationId: string
  attachmentId: string
  owner: { entityId: string; recordId: string }
  assignment: { type: string; id: string }
  /** The type checked by its bytes at upload (materials); the platform serves non-inline types as octet-stream. */
  mimeType?: string
  /** Served `private, no-store` (a club event picture, event photos spec DD-I11). */
  noStore?: boolean
}

/** The trusted scope of a club found by its public slug and the header of its public pages. */
export type PublicClubFrame = {
  tenantId: string
  organizationId: string
  club: {
    name: string
    slug: string
    logo: PublicLogo
    contact: PublicClubContact
    links: PublicClubLinks
    /** The club's colour and the text colour on it (#486); null uses the default, `--primary`. */
    accent: ClubAccent | null
    nav: PublicClubNav
  }
  /** Every block the club publishes (e.g. `online_requests` for the public places, #124). */
  publishedBlocks: readonly PublicationBlock[]
}

/**
 * A place with a public calendar (P-03, #124). `id` is for the module that serves the calendar (`facilities`), which
 * must not put it in a public response. `acceptsOnlineRequests` is the place's switch AND the club's `online_requests`
 * block.
 */
export type PublicPlace = {
  id: string
  slug: string
  name: string
  kind: string
  surface: string | null
  address: string | null
  /** The first photo, or null. */
  photoUrl: string | null
  acceptsOnlineRequests: boolean
}

/** One public place in full (P-04): its photos, its rules and the URL of its regulations PDF. */
export type PublicPlaceDetail = PublicPlace & {
  photoUrls: string[]
  regulationsText: string | null
  regulationsUrl: string | null
}

/**
 * An entry of P-06 (#263): the `activities.publicEvents` entry with its public section's name and logo; a club event
 * (#381) also with its poster's URL, and without a section (null, the club's logo) when it is a whole-club event or its
 * section is not public.
 */
export type PublicEvent = Omit<PublicEventEntry, 'sectionSlug' | 'posterFileId'> & {
  section: { name: string; slug: string } | null
  sectionLogo: PublicLogo
  posterUrl: string | null
}

/** Our team of a part on P-T1: a public group with its public section, the club's name, or none (an open part). */
export type PublicClubEventOurTeam =
  { groupName: string; section: { name: string; slug: string } } | { clubName: string } | null

/** The tournament page P-T1 (club events spec REQ-T09, DD-T11; #381): the club header and the published event. */
export type PublicClubEventPage = {
  club: {
    name: string
    slug: string
    logo: PublicLogo
    contact: PublicClubContact
    links: PublicClubLinks
    /** The club's colour and the text colour on it (#486); null uses the default, `--primary`. */
    accent: ClubAccent | null
    nav: PublicClubNav
  }
  event: Omit<PublicClubEvent, 'posterFileId' | 'funders' | 'days' | 'pictures'> & {
    poster: { url: string } | null
    funders: { name: string; logoUrl: string }[]
    /** The pictures BR-I01 allows now (event photos spec REQ-I05; #872); `description` is the alternative text. */
    pictures: { id: string; description: string; kind: 'photo' | 'graphic'; url: string }[]
    days: {
      date: string
      parts: (Omit<PublicClubEventPart, 'ourTeam'> & { ourTeam: PublicClubEventOurTeam })[]
    }[]
  }
}

/**
 * The public Events page P-06 (navigation spec REQ-N13; #263): the club header, the public sections for the filter
 * chips, the section the page is filtered to (null: all; an unknown slug shows all) and the two lists.
 */
export type PublicEventsPage = {
  club: {
    name: string
    slug: string
    logo: PublicLogo
    contact: PublicClubContact
    links: PublicClubLinks
    /** The club's colour and the text colour on it (#486); null uses the default, `--primary`. */
    accent: ClubAccent | null
    nav: PublicClubNav
  }
  sections: { name: string; slug: string }[]
  section: string | null
  upcoming: PublicEvent[]
  past: PublicEvent[]
}

/** A public section as the sign-up form reads it (#799): the id stays on the server, never in a public response. */
export type PublicApplicationSection = {
  frame: PublicClubFrame
  section: { id: string; name: string; slug: string; acceptsApplications: boolean }
}

export type PublicPlacesPage = { frame: PublicClubFrame; places: PublicPlace[] }

export type PublicPlacePage = { frame: PublicClubFrame; place: PublicPlaceDetail }

export type ClubCorePublicSite = {
  clubPage(clubSlug: string): Promise<PublicSiteResult<PublicClubPage>>
  sectionPage(clubSlug: string, sectionSlug: string): Promise<PublicSiteResult<PublicSectionPage>>
  /**
   * The Events page P-06 (#263), optionally filtered to one public section: `disabled` while the club does not publish
   * its page or the `events` block, `not_found` for an unknown club.
   */
  publicEvents(clubSlug: string, sectionSlug: string | null): Promise<PublicSiteResult<PublicEventsPage>>
  /**
   * The tournament page P-T1 of a published club event (#381): `disabled` while the club does not publish its page or
   * the `events` block; `not_found` with the club's `frame` while the event is unknown, not public or without a live
   * part (or the contribution is missing or fails); `not_found` alone for an unknown club.
   */
  publicClubEvent(clubSlug: string, eventSlug: string): Promise<PublicSiteResult<PublicClubEventPage>>
  /** A poster or funder logo of a published club event; `not_found` for anything else. */
  clubEventFile(clubSlug: string, eventSlug: string, fileId: string): Promise<PublicSiteResult<PublicFileRef>>
  clubLogo(clubSlug: string): Promise<PublicSiteResult<PublicFileRef>>
  /**
   * The club behind a public slug — its trusted tenant and organization and the header of its public pages — for a
   * sessionless page another module serves under `/p/[clubSlug]` (the DD-17 session page of `activities`, foundation
   * III DD-M14). The same lookup and the same `not_found` / `disabled` answers as the club page.
   */
  clubFrame(clubSlug: string): Promise<PublicSiteResult<PublicClubFrame>>
  /**
   * The club and one public, active section behind the slugs, for the section sign-up form of `enrolment` (sign-up form
   * spec DD-J06, P-J2; #799): the club's frame (its trusted tenant and organization) and the section's id, name and
   * switch "accepts online applications". The same slug lookup and answers as the section page.
   */
  applicationSection(clubSlug: string, sectionSlug: string): Promise<PublicSiteResult<PublicApplicationSection>>
  /**
   * The club a request's host names (many clubs spec phase 3, DD-M02; #631): its trusted tenant and organization and
   * whether its page is published, or null for a slug that names no club. The same slug lookup as every public read
   * (D-024/D-026; the spec's *System scope* list) — answered for an unpublished club too, because its sign-in page and
   * member pages live at its address whether or not it publishes a page. Nothing else about the club leaves here.
   */
  clubForHost(clubSlug: string): Promise<{ tenantId: string; organizationId: string; published: boolean } | null>
  /**
   * Whether `clubSlug` names a live club, for the TLS gate (VPS spec DD-H04, BR-H1; #944): Caddy obtains a certificate
   * for `<slug>.<club domain>` only when this is true. The same slug lookup as every public read (D-024/D-026; its
   * caller approved as Q-H05 on 2026-11-29), answered for an unpublished club too, because its sign-in page lives at
   * its address. Only a yes or no leaves here: no tenant, no further query. A failing lookup throws (the route answers
   * 503, which Caddy treats as no).
   */
  isKnownHost(clubSlug: string): Promise<boolean>
  /**
   * The header of the public pages of a club whose tenant and organization are already trusted — a sessionless page
   * whose token record named the club (the request confirmation of `facilities`, #261). No slug lookup: the settings
   * row is read inside that scope; `not_found` without a public slug, `disabled` while the page is off.
   */
  clubFrameForScope(scope: { tenantId: string; organizationId: string }): Promise<PublicSiteResult<PublicClubFrame>>
  /**
   * The public slug of a place of a trusted club while the place has a public calendar (the way back to it from the
   * request confirmation of `facilities`, #289), else null. No slug lookup: the place is read inside that scope.
   */
  /**
   * The public slug of a place with a public calendar, or null; read with `em` when given (the caller's write
   * transaction, #836), otherwise on a fork of the request's EntityManager.
   */
  publicPlaceSlug(
    scope: { tenantId: string; organizationId: string },
    placeId: string,
    em?: EntityManager,
  ): Promise<string | null>
  sectionLogo(clubSlug: string, sectionSlug: string): Promise<PublicSiteResult<PublicFileRef>>
  material(clubSlug: string, sectionSlug: string, materialId: string): Promise<PublicSiteResult<PublicFileRef>>
  /**
   * The club's places with a public calendar, by name (P-03, #124): `disabled` while the club does not publish its page
   * or its `places_calendar` block.
   */
  publicPlaces(clubSlug: string): Promise<PublicSiteResult<PublicPlacesPage>>
  /** One place with a public calendar by its slug (P-04); `not_found` for an unknown or non-public place. */
  publicPlace(clubSlug: string, placeSlug: string): Promise<PublicSiteResult<PublicPlacePage>>
  /** A photo or the regulations PDF of a place with a public calendar. */
  placeFile(clubSlug: string, placeSlug: string, fileId: string): Promise<PublicSiteResult<PublicFileRef>>
}

/** The attachment owners and assignments the logo and material commands write (`commands/logos.ts`, `materials.ts`). */
const CLUB_LOGO = { entityId: 'club_core:club_settings', assignment: 'club_core:club_logo' }
const SECTION_LOGO = { entityId: 'club_core:section', assignment: 'club_core:section_logo' }
const MATERIAL = { entityId: 'club_core:section', assignment: 'club_core:section_material' }

/** The columns a public place read needs: never the encrypted contacts or the internal description. */
const PUBLIC_PLACE_FIELDS = [
  'id',
  'name',
  'kind',
  'surface',
  'address',
  'publicSlug',
  'acceptsOnlineRequests',
  'regulationsText',
] as const

type PublicPlaceRow = Pick<Place, (typeof PUBLIC_PLACE_FIELDS)[number]>

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

type FoundClub = {
  tenantId: string
  organizationId: string
  slug: string
  settings: ClubSettings
  publication: Publication
}

const NOT_FOUND = { status: 'not_found' } as const
const DISABLED = { status: 'disabled' } as const

/** A short cache-busting version of a logo URL: changes with the file, reveals nothing usable. */
const version = (attachmentId: string): string => attachmentId.slice(0, 8)

export const publicClubPath = (clubSlug: string): string => `/api/club_core/public/${encodeURIComponent(clubSlug)}`

export const publicSectionPath = (clubSlug: string, sectionSlug: string): string =>
  `${publicClubPath(clubSlug)}/sections/${encodeURIComponent(sectionSlug)}`

export const publicPlaceFilePath = (clubSlug: string, placeSlug: string, fileId: string): string =>
  `${publicClubPath(clubSlug)}/places/${encodeURIComponent(placeSlug)}/files/${fileId}`

export const publicClubEventFilePath = (clubSlug: string, eventSlug: string, fileId: string): string =>
  `${publicClubPath(clubSlug)}/events/${encodeURIComponent(eventSlug)}/files/${fileId}`

export function createClubCorePublicSite(getEm: () => EntityManager, container: AwilixContainer): ClubCorePublicSite {
  const em = (): EntityManager => getEm().fork()

  /** The lookup (DD-35), then the settings row narrowed to the tenant and organization it found. */
  async function findClub(db: EntityManager, clubSlug: string): Promise<PublicSiteResult<FoundClub>> {
    if (!isPublicSlug(clubSlug)) return NOT_FOUND
    const found = await lookupClubByPublicSlug(db, clubSlug)
    if (!found) return NOT_FOUND
    const settings = await db.findOne(ClubSettings, {
      id: found.settingsId,
      tenantId: found.tenantId,
      organizationId: found.organizationId,
      deletedAt: null,
    })
    if (!settings) return NOT_FOUND
    const publication = resolvePublication(settings.publication)
    if (!publication.enabled) return DISABLED
    return {
      status: 'ok',
      value: { tenantId: found.tenantId, organizationId: found.organizationId, slug: clubSlug, settings, publication },
    }
  }

  async function findSection(db: EntityManager, club: FoundClub, sectionSlug: string): Promise<Section | null> {
    if (!isPublicSlug(sectionSlug)) return null
    return db.findOne(Section, {
      tenantId: club.tenantId,
      organizationId: club.organizationId,
      publicSlug: sectionSlug,
      isPublic: true,
      isActive: true,
      deletedAt: null,
    })
  }

  /** The club's short name, else the organization's name (read in the found tenant only). */
  async function clubName(db: EntityManager, club: FoundClub): Promise<string> {
    if (club.settings.shortName) return club.settings.shortName
    const organization = await findOneWithDecryption(
      db,
      Organization,
      { id: club.organizationId, tenant: club.tenantId, deletedAt: null },
      undefined,
      { tenantId: club.tenantId, organizationId: club.organizationId },
    )
    return organization?.name ?? club.slug
  }

  function clubLogoOf(club: FoundClub, name: string): PublicLogo {
    const logo = effectiveLogo({ clubLogoId: club.settings.logoAttachmentId ?? null })
    return {
      url: logo.attachmentId ? `${publicClubPath(club.slug)}/logo?v=${version(logo.attachmentId)}` : null,
      source: logo.source,
      initial: nameInitial(name),
    }
  }

  /** The footer contact of every public page: the club phone, only with the `contact` block. */
  function contactOf(club: FoundClub): PublicClubContact {
    return clubContact(club.publication, club.settings.contactPhone ?? null)
  }

  /** The footer links of every public page: the club's rules and privacy policy, each only when set (#195). */
  function linksOf(club: FoundClub): PublicClubLinks {
    return clubLinks(club.settings.rulesUrl ?? null, club.settings.privacyPolicyUrl ?? null)
  }

  /** Which optional links the public header shows (#261). */
  function navOf(club: FoundClub): PublicClubNav {
    return clubNav(club.publication)
  }

  /** The club's public sections: active, `is_public`, with a slug, by name. */
  function publicSections(db: EntityManager, club: FoundClub): Promise<Section[]> {
    return db.find(
      Section,
      {
        tenantId: club.tenantId,
        organizationId: club.organizationId,
        isPublic: true,
        isActive: true,
        deletedAt: null,
        publicSlug: { $ne: null },
      },
      { orderBy: { name: 'asc' } },
    )
  }

  /**
   * The `activities.publicEvents` lists; none without the registration, and none (logged) when it fails. Called also
   * without a public section: a published club event needs none (DD-T12).
   */
  async function eventLists(
    context: PublicEventsContext,
  ): Promise<{ upcoming: PublicEventEntry[]; past: PublicEventEntry[] }> {
    if (!container.hasRegistration(PUBLIC_EVENTS_PROVIDER_TOKEN)) return { upcoming: [], past: [] }
    try {
      return await container.resolve<PublicEventsProvider>(PUBLIC_EVENTS_PROVIDER_TOKEN).events(context)
    } catch (error: unknown) {
      logger.warn('The public events contribution failed; the page lists no events', { err: error })
      return { upcoming: [], past: [] }
    }
  }

  /**
   * Section logo ?? club logo ?? the initial of the section's own name (glossary *Logo*; #486: tiles of sections without
   * any logo must not all show the club's letter).
   */
  function sectionLogoOf(club: FoundClub, section: Section, clubLogo: PublicLogo): PublicLogo {
    const logo = effectiveLogo({
      sectionLogoId: section.logoAttachmentId ?? null,
      clubLogoId: club.settings.logoAttachmentId ?? null,
    })
    if (logo.source === 'section' && logo.attachmentId) {
      const slug = section.publicSlug as string
      return {
        url: `${publicSectionPath(club.slug, slug)}/logo?v=${version(logo.attachmentId)}`,
        source: 'section',
        initial: nameInitial(section.name),
      }
    }
    return clubLogo.url ? clubLogo : { url: null, source: 'initial', initial: nameInitial(section.name) }
  }

  /** The registered providers whose block the club publishes, in token order. */
  function providers(publication: Publication): PublicBlockProvider[] {
    const found: PublicBlockProvider[] = []
    for (const token of PUBLIC_BLOCK_PROVIDER_TOKENS) {
      if (!container.hasRegistration(token)) continue
      try {
        const provider = container.resolve<PublicBlockProvider>(token)
        if (providerMayContribute(publication, provider)) found.push(provider)
      } catch (error: unknown) {
        logger.warn('A public block provider could not be resolved; its block is left out', { token, err: error })
      }
    }
    return found
  }

  /** Each provider's block, keyed by the provider; a failing provider or a null result leaves its block out. */
  async function providerBlocks(
    publication: Publication,
    call: (provider: PublicBlockProvider) => Promise<unknown> | undefined,
  ): Promise<Record<string, unknown>> {
    const blocks: Record<string, unknown> = {}
    for (const provider of providers(publication)) {
      try {
        const block = await call(provider)
        if (block !== null && block !== undefined) blocks[provider.key] = block
      } catch (error: unknown) {
        logger.warn('A public block provider failed; its block is left out', { key: provider.key, err: error })
      }
    }
    return blocks
  }

  /** The club found by its slug, with its places calendar published (`disabled` otherwise). */
  async function findPlacesClub(db: EntityManager, clubSlug: string): Promise<PublicSiteResult<FoundClub>> {
    const found = await findClub(db, clubSlug)
    if (found.status !== 'ok') return found
    if (found.value.publication.blocks.places_calendar) return found
    return { status: 'disabled', frame: await frameOf(db, found.value) }
  }

  async function frameOf(db: EntityManager, club: FoundClub): Promise<PublicClubFrame> {
    const name = await clubName(db, club)
    return {
      tenantId: club.tenantId,
      organizationId: club.organizationId,
      club: {
        name,
        slug: club.slug,
        logo: clubLogoOf(club, name),
        contact: contactOf(club),
        links: linksOf(club),
        accent: clubAccent(club.settings.accentColor),
        nav: navOf(club),
      },
      publishedBlocks: publishedBlocks(club.publication),
    }
  }

  /** The live, active place with a public calendar behind a slug (DD-29), or null. */
  async function findPublicPlace(
    db: EntityManager,
    club: FoundClub,
    placeSlug: string,
  ): Promise<PublicPlaceRow | null> {
    if (!isPublicSlug(placeSlug)) return null
    return db.findOne(
      Place,
      {
        tenantId: club.tenantId,
        organizationId: club.organizationId,
        publicSlug: placeSlug,
        isPublicSchedule: true,
        isActive: true,
        deletedAt: null,
      },
      { fields: [...PUBLIC_PLACE_FIELDS] },
    )
  }

  async function placeFiles(db: EntityManager, club: FoundClub, placeIds: readonly string[]): Promise<PlaceFile[]> {
    if (placeIds.length === 0) return []
    return db.find(
      PlaceFile,
      {
        tenantId: club.tenantId,
        organizationId: club.organizationId,
        placeId: { $in: [...placeIds] },
        deletedAt: null,
      },
      { orderBy: { position: 'asc', createdAt: 'asc' } },
    )
  }

  function publicPlaceOf(club: FoundClub, place: PublicPlaceRow, files: readonly PlaceFile[]): PublicPlace {
    const slug = place.publicSlug as string
    const photo = files.find((file) => file.kind === 'photo' && file.placeId === place.id)
    return {
      id: place.id,
      slug,
      name: place.name,
      kind: place.kind,
      surface: place.surface ?? null,
      address: place.address ?? null,
      photoUrl: photo ? publicPlaceFilePath(club.slug, slug, photo.id) : null,
      acceptsOnlineRequests: place.acceptsOnlineRequests && club.publication.blocks.online_requests,
    }
  }

  function blockContext(club: FoundClub): PublicBlockContext {
    return {
      tenantId: club.tenantId,
      organizationId: club.organizationId,
      clubSlug: club.slug,
      publishedBlocks: publishedBlocks(club.publication),
    }
  }

  /** The club found by its slug, with its Events page published (`disabled` otherwise, as P-06). */
  async function findEventsClub(db: EntityManager, clubSlug: string): Promise<PublicSiteResult<FoundClub>> {
    const found = await findClub(db, clubSlug)
    if (found.status !== 'ok') return found
    if (found.value.publication.blocks.events) return found
    return DISABLED
  }

  /** The `activities.publicEvents` contribution when registered (`clubEvent` and `clubEventFile` are optional). */
  function eventsProvider(): PublicEventsProvider | null {
    return container.hasRegistration(PUBLIC_EVENTS_PROVIDER_TOKEN)
      ? container.resolve<PublicEventsProvider>(PUBLIC_EVENTS_PROVIDER_TOKEN)
      : null
  }

  /**
   * The public sections of the club page that offer a sign-up form (#1447): only those whose switch takes applications
   * go to the `enrolment.publicSignUp` contribution; none without it, and none (logged) when it fails.
   */
  async function signUpSections(context: PublicClubBlockContext, sections: Section[]): Promise<PublicSignUpSection[]> {
    if (!container.hasRegistration(PUBLIC_SIGN_UP_PROVIDER_TOKEN)) return []
    const accepting = new Set(sections.filter((section) => section.acceptsApplications).map((section) => section.id))
    if (accepting.size === 0) return []
    try {
      return await container
        .resolve<PublicSignUpProvider>(PUBLIC_SIGN_UP_PROVIDER_TOKEN)
        .signUpSections({ ...context, sections: context.sections.filter((section) => accepting.has(section.id)) })
    } catch (error: unknown) {
      logger.warn('The public sign-up contribution failed; the club page shows no sign-up action', { err: error })
      return []
    }
  }

  /** The context of the club event reads: the club's scope and all its public sections. */
  async function clubEventContext(
    db: EntityManager,
    club: FoundClub,
  ): Promise<{
    context: PublicClubBlockContext
    sections: Section[]
  }> {
    const sections = await publicSections(db, club)
    return {
      context: {
        ...blockContext(club),
        sections: sections.map((section) => ({
          id: section.id,
          name: section.name,
          slug: section.publicSlug as string,
        })),
      },
      sections,
    }
  }

  return {
    async clubPage(clubSlug) {
      const db = em()
      const found = await findClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const club = found.value
      const name = await clubName(db, club)
      const clubLogo = clubLogoOf(club, name)
      const sections = await publicSections(db, club)
      const context: PublicClubBlockContext = {
        ...blockContext(club),
        sections: sections.map((section) => ({
          id: section.id,
          name: section.name,
          slug: section.publicSlug as string,
          acceptsApplications: section.acceptsApplications,
        })),
      }
      const blocks = await providerBlocks(club.publication, (provider) => provider.clubBlock?.(context))
      const signUp = await signUpSections(context, sections)
      if (signUp.length > 0) blocks.signUp = { sections: signUp }
      return {
        status: 'ok',
        value: {
          club: {
            name,
            slug: club.slug,
            description: club.settings.publicDescription ?? null,
            logo: clubLogo,
            contact: contactOf(club),
            links: linksOf(club),
            accent: clubAccent(club.settings.accentColor),
            nav: navOf(club),
          },
          sections: sections.map((section) => ({
            name: section.name,
            slug: section.publicSlug as string,
            logo: sectionLogoOf(club, section, clubLogo),
            shortDescription: section.shortDescription ?? null,
          })),
          blocks,
        },
      }
    },

    async sectionPage(clubSlug, sectionSlug) {
      const db = em()
      const found = await findClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const club = found.value
      const section = await findSection(db, club, sectionSlug)
      if (!section) return NOT_FOUND
      const name = await clubName(db, club)
      const clubLogo = clubLogoOf(club, name)
      const materials = club.publication.blocks.materials
        ? await db.find(
            SectionMaterial,
            {
              tenantId: club.tenantId,
              organizationId: club.organizationId,
              sectionId: section.id,
              isPublic: true,
              deletedAt: null,
            },
            { orderBy: { title: 'asc' } },
          )
        : []
      const own = sectionBlocks(
        club.publication,
        {
          publicDescription: section.publicDescription ?? null,
          publicConditions: section.publicConditions ?? null,
          publicContactName: section.publicContactName ?? null,
          publicContactEmail: section.publicContactEmail ?? null,
          publicContactPhone: section.publicContactPhone ?? null,
        },
        materials,
        (materialId) => `${publicSectionPath(club.slug, sectionSlug)}/materials/${materialId}`,
      )
      const context: PublicSectionBlockContext = { ...blockContext(club), sectionId: section.id, sectionSlug }
      const extra = await providerBlocks(club.publication, (provider) => provider.sectionBlock?.(context))
      return {
        status: 'ok',
        value: {
          club: {
            name,
            slug: club.slug,
            logo: clubLogo,
            contact: contactOf(club),
            links: linksOf(club),
            accent: clubAccent(club.settings.accentColor),
            nav: navOf(club),
          },
          section: {
            name: section.name,
            slug: sectionSlug,
            logo: sectionLogoOf(club, section, clubLogo),
            vocabulary: sectionVocabularyOf({
              id: section.id,
              discipline: section.discipline,
              isPublic: true,
              vocabulary: section.vocabulary,
            }),
          },
          blocks: { ...extra, ...own },
        },
      }
    },

    async publicEvents(clubSlug, sectionSlug) {
      const db = em()
      const found = await findClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const club = found.value
      if (!club.publication.blocks.events) return DISABLED
      const name = await clubName(db, club)
      const clubLogo = clubLogoOf(club, name)
      const sections = await publicSections(db, club)
      const selected = sections.find((section) => section.publicSlug === sectionSlug) ?? null
      const shown = selected ? [selected] : sections
      const lists = await eventLists({
        ...blockContext(club),
        sections: shown.map((section) => ({
          id: section.id,
          name: section.name,
          slug: section.publicSlug as string,
        })),
        filtered: selected !== null,
      })
      const bySlug = new Map(shown.map((section) => [section.publicSlug as string, section]))
      const decorate = (entries: readonly PublicEventEntry[]): PublicEvent[] =>
        entries.flatMap(({ sectionSlug: slug, posterFileId, ...entry }): PublicEvent[] => {
          const posterUrl =
            posterFileId && entry.clubEventSlug
              ? publicClubEventFilePath(club.slug, entry.clubEventSlug, posterFileId)
              : null
          if (slug === null) return [{ ...entry, section: null, sectionLogo: clubLogo, posterUrl }]
          const section = bySlug.get(slug)
          if (!section) return []
          return [
            {
              ...entry,
              section: { name: section.name, slug },
              sectionLogo: sectionLogoOf(club, section, clubLogo),
              posterUrl,
            },
          ]
        })
      return {
        status: 'ok',
        value: {
          club: {
            name,
            slug: club.slug,
            logo: clubLogo,
            contact: contactOf(club),
            links: linksOf(club),
            accent: clubAccent(club.settings.accentColor),
            nav: navOf(club),
          },
          sections: sections.map((section) => ({ name: section.name, slug: section.publicSlug as string })),
          section: selected ? (selected.publicSlug as string) : null,
          upcoming: decorate(lists.upcoming),
          past: decorate(lists.past),
        },
      }
    },

    async publicClubEvent(clubSlug, eventSlug) {
      const db = em()
      const found = await findEventsClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const club = found.value
      const frame = await frameOf(db, club)
      const notFound = { status: 'not_found', frame } as const
      const provider = eventsProvider()
      if (!provider?.clubEvent) return notFound
      const { context, sections } = await clubEventContext(db, club)
      let event: PublicClubEvent | null
      try {
        event = await provider.clubEvent(context, eventSlug)
      } catch (error: unknown) {
        logger.error('The public club event contribution failed; the page answers 404', { err: error })
        return notFound
      }
      if (!event) return notFound
      const sectionNames = new Map(sections.map((section) => [section.publicSlug as string, section.name]))
      const fileUrl = (fileId: string) => publicClubEventFilePath(club.slug, event.slug, fileId)
      const { posterFileId, funders, days, pictures, ...facts } = event
      return {
        status: 'ok',
        value: {
          club: frame.club,
          event: {
            ...facts,
            poster: posterFileId ? { url: fileUrl(posterFileId) } : null,
            funders: funders.map((funder) => ({ name: funder.name, logoUrl: fileUrl(funder.fileId) })),
            pictures: (pictures ?? []).map((picture) => ({
              id: picture.fileId,
              description: picture.description,
              kind: picture.kind,
              url: fileUrl(picture.fileId),
            })),
            days: days.map((day) => ({
              date: day.date,
              parts: day.parts.map(({ ourTeam, ...part }) => {
                let team: PublicClubEventOurTeam = null
                if (ourTeam && 'club' in ourTeam) team = { clubName: frame.club.name }
                else if (ourTeam) {
                  const name = sectionNames.get(ourTeam.sectionSlug)
                  team =
                    name === undefined
                      ? { clubName: frame.club.name }
                      : { groupName: ourTeam.groupName, section: { name, slug: ourTeam.sectionSlug } }
                }
                return { ...part, ourTeam: team }
              }),
            })),
          },
        },
      }
    },

    async clubEventFile(clubSlug, eventSlug, fileId) {
      if (!UUID_PATTERN.test(fileId)) return NOT_FOUND
      const db = em()
      const found = await findEventsClub(db, clubSlug)
      if (found.status !== 'ok') return NOT_FOUND
      const club = found.value
      const provider = eventsProvider()
      if (!provider?.clubEventFile) return NOT_FOUND
      const { context } = await clubEventContext(db, club)
      try {
        const file = await provider.clubEventFile(context, eventSlug, fileId)
        if (!file) return NOT_FOUND
        return { status: 'ok', value: { tenantId: club.tenantId, organizationId: club.organizationId, ...file } }
      } catch (error: unknown) {
        logger.error('The public club event file contribution failed; the file answers 404', { err: error })
        return NOT_FOUND
      }
    },

    async clubFrame(clubSlug) {
      const db = em()
      const found = await findClub(db, clubSlug)
      if (found.status !== 'ok') return found
      return { status: 'ok', value: await frameOf(db, found.value) }
    },

    async applicationSection(clubSlug, sectionSlug) {
      const db = em()
      const found = await findClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const section = await findSection(db, found.value, sectionSlug)
      if (!section) return { status: 'not_found', frame: await frameOf(db, found.value) }
      return {
        status: 'ok',
        value: {
          frame: await frameOf(db, found.value),
          section: {
            id: section.id,
            name: section.name,
            slug: sectionSlug,
            acceptsApplications: section.acceptsApplications,
          },
        },
      }
    },

    async clubForHost(clubSlug) {
      const db = em()
      if (!isPublicSlug(clubSlug)) return null
      const found = await lookupClubByPublicSlug(db, clubSlug)
      if (!found) return null
      const settings = await db.findOne(
        ClubSettings,
        { id: found.settingsId, tenantId: found.tenantId, organizationId: found.organizationId, deletedAt: null },
        { fields: ['id', 'publication'] },
      )
      if (!settings) return null
      return {
        tenantId: found.tenantId,
        organizationId: found.organizationId,
        published: resolvePublication(settings.publication).enabled,
      }
    },

    async isKnownHost(clubSlug) {
      if (!isPublicSlug(clubSlug)) return false
      return (await lookupClubByPublicSlug(em(), clubSlug)) !== null
    },

    async clubFrameForScope(scope) {
      const db = em()
      const settings = await db.findOne(ClubSettings, {
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        deletedAt: null,
      })
      const slug = settings?.publicSlug
      if (!settings || !slug) return NOT_FOUND
      const publication = resolvePublication(settings.publication)
      if (!publication.enabled) return DISABLED
      const club: FoundClub = {
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        slug,
        settings,
        publication,
      }
      return { status: 'ok', value: await frameOf(db, club) }
    },

    async publicPlaceSlug(scope, placeId, txEm) {
      if (!UUID_PATTERN.test(placeId)) return null
      const place = await (txEm ? txEm.fork({ keepTransactionContext: true }) : em()).findOne(
        Place,
        {
          tenantId: scope.tenantId,
          organizationId: scope.organizationId,
          id: placeId,
          isPublicSchedule: true,
          isActive: true,
          deletedAt: null,
        },
        { fields: ['id', 'publicSlug'] },
      )
      return place?.publicSlug ?? null
    },

    async publicPlaces(clubSlug) {
      const db = em()
      const found = await findPlacesClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const club = found.value
      const places = await db.find(
        Place,
        {
          tenantId: club.tenantId,
          organizationId: club.organizationId,
          isPublicSchedule: true,
          isActive: true,
          deletedAt: null,
          publicSlug: { $ne: null },
        },
        { fields: [...PUBLIC_PLACE_FIELDS], orderBy: { name: 'asc' } },
      )
      const files = await placeFiles(
        db,
        club,
        places.map((place) => place.id),
      )
      return {
        status: 'ok',
        value: { frame: await frameOf(db, club), places: places.map((place) => publicPlaceOf(club, place, files)) },
      }
    },

    async publicPlace(clubSlug, placeSlug) {
      const db = em()
      const found = await findPlacesClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const club = found.value
      const place = await findPublicPlace(db, club, placeSlug)
      if (!place) return { status: 'not_found', frame: await frameOf(db, club) }
      const files = await placeFiles(db, club, [place.id])
      const regulations = files.find((file) => file.kind === 'regulations')
      return {
        status: 'ok',
        value: {
          frame: await frameOf(db, club),
          place: {
            ...publicPlaceOf(club, place, files),
            photoUrls: files
              .filter((file) => file.kind === 'photo')
              .map((file) => publicPlaceFilePath(club.slug, placeSlug, file.id)),
            regulationsText: place.regulationsText ?? null,
            regulationsUrl: regulations ? publicPlaceFilePath(club.slug, placeSlug, regulations.id) : null,
          },
        },
      }
    },

    async placeFile(clubSlug, placeSlug, fileId) {
      if (!UUID_PATTERN.test(fileId)) return NOT_FOUND
      const db = em()
      const found = await findPlacesClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const club = found.value
      const place = await findPublicPlace(db, club, placeSlug)
      if (!place) return NOT_FOUND
      const file = await db.findOne(PlaceFile, {
        id: fileId,
        tenantId: club.tenantId,
        organizationId: club.organizationId,
        placeId: place.id,
        deletedAt: null,
      })
      if (!file) return NOT_FOUND
      return {
        status: 'ok',
        value: {
          tenantId: club.tenantId,
          organizationId: club.organizationId,
          attachmentId: file.attachmentId,
          owner: { entityId: PLACE_FILE_OWNER_ENTITY, recordId: place.id },
          assignment: { type: PLACE_FILE_ASSIGNMENT, id: file.id },
          mimeType: file.mimeType,
        },
      }
    },

    async clubLogo(clubSlug) {
      const db = em()
      const found = await findClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const club = found.value
      const attachmentId = club.settings.logoAttachmentId
      if (!attachmentId) return NOT_FOUND
      return {
        status: 'ok',
        value: {
          tenantId: club.tenantId,
          organizationId: club.organizationId,
          attachmentId,
          owner: { entityId: CLUB_LOGO.entityId, recordId: club.settings.id },
          assignment: { type: CLUB_LOGO.assignment, id: club.settings.id },
        },
      }
    },

    async sectionLogo(clubSlug, sectionSlug) {
      const db = em()
      const found = await findClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const club = found.value
      const section = await findSection(db, club, sectionSlug)
      const attachmentId = section?.logoAttachmentId
      if (!section || !attachmentId) return NOT_FOUND
      return {
        status: 'ok',
        value: {
          tenantId: club.tenantId,
          organizationId: club.organizationId,
          attachmentId,
          owner: { entityId: SECTION_LOGO.entityId, recordId: section.id },
          assignment: { type: SECTION_LOGO.assignment, id: section.id },
        },
      }
    },

    async material(clubSlug, sectionSlug, materialId) {
      if (!UUID_PATTERN.test(materialId)) return NOT_FOUND
      const db = em()
      const found = await findClub(db, clubSlug)
      if (found.status !== 'ok') return found
      const club = found.value
      const section = await findSection(db, club, sectionSlug)
      if (!section) return NOT_FOUND
      const material = await db.findOne(SectionMaterial, {
        id: materialId,
        tenantId: club.tenantId,
        organizationId: club.organizationId,
        sectionId: section.id,
        deletedAt: null,
      })
      if (!material || !isMaterialPublished(club.publication, material)) return NOT_FOUND
      return {
        status: 'ok',
        value: {
          tenantId: club.tenantId,
          organizationId: club.organizationId,
          attachmentId: material.attachmentId,
          owner: { entityId: MATERIAL.entityId, recordId: section.id },
          assignment: { type: MATERIAL.assignment, id: material.id },
          mimeType: material.mimeType,
        },
      }
    },
  }
}
