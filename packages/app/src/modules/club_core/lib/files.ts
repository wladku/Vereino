// Files the club publishes (club spec glossary *Logo*, REQ-025, REQ-028; engineering standards S8.11): the club and
// section logos, the section materials, and a place's photos and regulations PDF (UX parity spec, REQ-U03). Pure: the
// format is read from the file's magic bytes, never from its name or declared type, so an SVG or HTML file renamed to
// `.png` is still refused. The byte checks live in `@vereino/core` (`file-format.ts`, shared with the incident photos
// of `facilities`, #126) and are re-exported here.
import { checkFileBytes } from '@vereino/core'

export {
  FORMAT_MIME_TYPES,
  detectFileFormat,
  storedFileName,
  type CheckedFile,
  type FileFormat,
  type FileProblem,
} from '@vereino/core'

/** Formats a logo may have: PNG, JPEG, WebP — no SVG (script risk). */
export const LOGO_FORMATS = ['png', 'jpeg', 'webp'] as const
/** Formats a section material may have: PDF and the logo image formats. */
export const MATERIAL_FORMATS = ['pdf', 'png', 'jpeg', 'webp'] as const

/** 2 MB (glossary *Logo*). */
export const LOGO_MAX_BYTES = 2 * 1024 * 1024
/** 10 MB: a scanned regulation or declaration form. */
export const MATERIAL_MAX_BYTES = 10 * 1024 * 1024

/** A logo upload: PNG, JPEG or WebP up to 2 MB. */
export function checkLogo(bytes: Uint8Array) {
  return checkFileBytes(bytes, LOGO_FORMATS, LOGO_MAX_BYTES)
}

/** A section material upload: PDF, PNG, JPEG or WebP up to 10 MB. */
export function checkMaterial(bytes: Uint8Array) {
  return checkFileBytes(bytes, MATERIAL_FORMATS, MATERIAL_MAX_BYTES)
}

/** The kinds of a place file (UX parity spec, REQ-U03): photos, and the one regulations PDF. */
export const PLACE_FILE_KINDS = ['photo', 'regulations'] as const

/** Attachment owner (the place) and assignment (the file link) of a place file (the upload and the public read). */
export const PLACE_FILE_OWNER_ENTITY = 'club_core:place'
export const PLACE_FILE_ASSIGNMENT = 'club_core:place_file'
/** Attachment owner and assignment of the club logo (the club settings row) and of a section's logo and materials. */
export const CLUB_LOGO_FILE = { entityId: 'club_core:club_settings', assignment: 'club_core:club_logo' } as const
export const SECTION_LOGO_FILE = { entityId: 'club_core:section', assignment: 'club_core:section_logo' } as const
export const SECTION_MATERIAL_FILE = {
  entityId: 'club_core:section',
  assignment: 'club_core:section_material',
} as const
/** The private partition of the platform `attachments` module every club_core file is stored in. */
export const CLUB_CORE_FILE_PARTITION = 'privateAttachments'
export type PlaceFileKind = (typeof PLACE_FILE_KINDS)[number]

/** Formats of a place photo: the logo image formats (no SVG). */
export const PLACE_PHOTO_FORMATS = LOGO_FORMATS
/** 5 MB: a phone photo of a pitch or a hall. */
export const PLACE_PHOTO_MAX_BYTES = 5 * 1024 * 1024
/** A place holds at most 10 live photos. */
export const PLACE_PHOTOS_MAX = 10
/** 10 MB, like a section material. */
export const PLACE_REGULATIONS_MAX_BYTES = MATERIAL_MAX_BYTES

/** A place file upload: a PNG, JPEG or WebP photo up to 5 MB, or a regulations PDF up to 10 MB. */
export function checkPlaceFile(bytes: Uint8Array, kind: PlaceFileKind) {
  return kind === 'photo'
    ? checkFileBytes(bytes, PLACE_PHOTO_FORMATS, PLACE_PHOTO_MAX_BYTES)
    : checkFileBytes(bytes, ['pdf'], PLACE_REGULATIONS_MAX_BYTES)
}

/** Attachment owner (the contract) and assignment of a contract's signed PDF (people life-cycle spec REQ-L12; #312). */
export const CONTRACT_ATTACHMENT_OWNER_ENTITY = 'club_core:contract'
export const CONTRACT_ATTACHMENT_ASSIGNMENT = 'club_core:contract_attachment'
/** 10 MB, like a section material (spec L *Data Models* → `club_core_contracts.attachment_id`). */
export const CONTRACT_ATTACHMENT_MAX_BYTES = MATERIAL_MAX_BYTES

/** A contract attachment upload: one PDF up to 10 MB. */
export function checkContractAttachment(bytes: Uint8Array) {
  return checkFileBytes(bytes, ['pdf'], CONTRACT_ATTACHMENT_MAX_BYTES)
}

/** The position of the next photo: one after the highest live position, 0 for the first photo. */
export function nextPhotoPosition(positions: readonly number[]): number {
  return positions.length === 0 ? 0 : Math.max(...positions) + 1
}

export type LogoSource = 'section' | 'club' | 'initial'

/**
 * The effective logo (glossary *Logo*): the section's own logo, else the club logo, else the initial of the club
 * name (never an empty image). Without a section only the club logo counts.
 */
export function effectiveLogo(input: { sectionLogoId?: string | null; clubLogoId: string | null }): {
  attachmentId: string | null
  source: LogoSource
} {
  if (input.sectionLogoId) return { attachmentId: input.sectionLogoId, source: 'section' }
  if (input.clubLogoId) return { attachmentId: input.clubLogoId, source: 'club' }
  return { attachmentId: null, source: 'initial' }
}

/** The initial shown instead of a missing logo: the first letter or digit of the name, upper-cased. */
export function nameInitial(name: string | null | undefined): string {
  const match = (name ?? '').match(/[\p{L}\p{N}]/u)
  return match ? match[0].toLocaleUpperCase() : '?'
}

/**
 * The authenticated URL of a club_core file for staff (`GET /api/club_core/files/{attachmentId}`; since Open Mercato
 * 0.11.0 the platform attachment routes refuse Vereino's files, #1930).
 */
export function staffFileUrl(attachmentId: string): string {
  return `/api/club_core/files/${encodeURIComponent(attachmentId)}`
}

/** The authenticated URL of a logo or photo image, scaled to fit a `size` px square. */
export function staffLogoUrl(attachmentId: string | null, size = 128): string | null {
  return attachmentId ? `${staffFileUrl(attachmentId)}?size=${String(size)}` : null
}

/**
 * `url` made absolute on the request's own origin, for the platform `AppShell` logo: the shell renders a relative URL
 * through the `next/image` optimizer (which throws on a query string and would cache an authenticated image for
 * everyone) and passes only `http(s)://` and platform attachment URLs through unchanged (#1930). The browser then
 * fetches it from the same origin with the staff session. The scheme is the proxy's `X-Forwarded-Proto`, else the
 * scheme of `APP_URL`, else https. Returns `url` unchanged when it is not a root-relative path or the host is unknown.
 */
export function sameOriginUrl(
  url: string,
  request: { host?: string | null; forwardedProto?: string | null; appUrl?: string | null },
): string {
  const name = (request.host ?? '').trim()
  if (!url.startsWith('/') || url.startsWith('//') || name === '' || /[\s/\\@?#]/.test(name)) return url
  const forwarded = (request.forwardedProto ?? '').split(',')[0].trim().toLowerCase()
  const configured = /^(https?):/i.exec((request.appUrl ?? '').trim())?.[1]?.toLowerCase()
  const proto = forwarded === 'http' || forwarded === 'https' ? forwarded : (configured ?? 'https')
  return `${proto}://${name}${url}`
}
