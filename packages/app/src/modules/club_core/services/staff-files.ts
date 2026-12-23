// Staff reads of club_core's files (#1930): the club logo, a section's logo and materials, a place's photos and
// regulations. Open Mercato 0.11.0 refuses Vereino's files on its attachment routes (`attachments.view` and an owner
// policy), so the links the staff pages get point here. The attachment id is looked up in the club_core records of the
// session's organization only — a file of another club, or no club_core file at all, answers 404 like an unknown id.
// The caller is authorized on the owning record first, with the rule of the list that hands out the link: the logos
// for any signed-in user of the club (they also show on the public page), the materials for the kinds of the section
// list, the place files for the club administrator; then the bytes are read as that record's own file
// (`readOwnedFile`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AttachmentService } from '@open-mercato/core/modules/attachments'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { notFound } from '@open-mercato/shared/lib/crud/errors'
import {
  assertInScope,
  readOwnedFile,
  scopeContract,
  trustedScopeOf,
  type OwnedFileRef,
} from '@/modules/foundation'
import { SECTION_READ_KINDS, STRUCTURE_READ_KINDS } from '../api/shared'
import { ClubSettings, PlaceFile, Section, SectionMaterial } from '../data/entities'
import {
  CLUB_CORE_FILE_PARTITION,
  CLUB_LOGO_FILE,
  PLACE_FILE_ASSIGNMENT,
  PLACE_FILE_OWNER_ENTITY,
  SECTION_LOGO_FILE,
  SECTION_MATERIAL_FILE,
} from '../lib/files'

export type StaffFile = { buffer: Buffer; contentType: string; contentDisposition: string }

type Owned = Omit<OwnedFileRef, 'attachmentId' | 'expectedPartitionCode' | 'rendition'>

/** The owner of a club_core file in the caller's organization, after the caller was authorized on it; or null. */
async function ownerOfFile(ctx: CommandRuntimeContext, em: EntityManager, attachmentId: string): Promise<Owned | null> {
  const trusted = trustedScopeOf(ctx)
  if (!trusted) return null
  const settings = await em.findOne(ClubSettings, { ...trusted, logoAttachmentId: attachmentId, deletedAt: null })
  if (settings) {
    return {
      expectedOwner: { entityId: CLUB_LOGO_FILE.entityId, recordId: settings.id },
      expectedAssignment: { type: CLUB_LOGO_FILE.assignment, id: settings.id },
    }
  }
  const section = await em.findOne(Section, { ...trusted, logoAttachmentId: attachmentId, deletedAt: null })
  if (section) {
    return {
      expectedOwner: { entityId: SECTION_LOGO_FILE.entityId, recordId: section.id },
      expectedAssignment: { type: SECTION_LOGO_FILE.assignment, id: section.id },
    }
  }
  const material = await em.findOne(SectionMaterial, { ...trusted, attachmentId, deletedAt: null })
  if (material) {
    const materialSection = await em.findOne(Section, { ...trusted, id: material.sectionId, deletedAt: null })
    if (!materialSection) return null
    await assertInScope(await scopeContract.resolve(ctx), SECTION_READ_KINDS, {
      id: materialSection.id,
      ...trusted,
      sectionId: materialSection.id,
    })
    return {
      expectedOwner: { entityId: SECTION_MATERIAL_FILE.entityId, recordId: materialSection.id },
      expectedAssignment: { type: SECTION_MATERIAL_FILE.assignment, id: material.id },
    }
  }
  const placeFile = await em.findOne(PlaceFile, { ...trusted, attachmentId, deletedAt: null })
  if (placeFile) {
    await assertInScope(await scopeContract.resolve(ctx), STRUCTURE_READ_KINDS, { id: placeFile.placeId, ...trusted })
    return {
      expectedOwner: { entityId: PLACE_FILE_OWNER_ENTITY, recordId: placeFile.placeId },
      expectedAssignment: { type: PLACE_FILE_ASSIGNMENT, id: placeFile.id },
    }
  }
  return null
}

/**
 * The bytes of a club_core file for the signed-in caller, or a square rendition of at most `size` px for an image.
 * Throws 404 for an id no live club_core record of the organization names, 403 `scope_denied` outside the caller's
 * grants.
 */
export async function readStaffFile(
  ctx: CommandRuntimeContext,
  attachmentId: string,
  size: number | null,
): Promise<StaffFile> {
  const trusted = trustedScopeOf(ctx)
  if (!trusted || !ctx.container.hasRegistration('attachmentService')) throw notFound('Not found')
  const owned = await ownerOfFile(ctx, ctx.container.resolve<EntityManager>('em').fork(), attachmentId)
  if (!owned) throw notFound('Not found')
  const file = await readOwnedFile(ctx.container.resolve<AttachmentService>('attachmentService'), trusted, {
    attachmentId,
    ...owned,
    expectedPartitionCode: CLUB_CORE_FILE_PARTITION,
    ...(size === null ? {} : { rendition: { width: size, height: size, cropType: 'contain' as const } }),
  })
  return { buffer: file.buffer, contentType: file.contentType, contentDisposition: file.contentDisposition }
}
