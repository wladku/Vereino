// The duty templates of a section (volunteer duty spec S-D3, REQ-VD09, *Users, Permissions, and Scope*; phase 2,
// #1127): a coordinator of the section or the club administrator writes them; staff of a session of the section (its
// coach or assistant, a coordinator, the administrator) read them to apply one. A section the caller may not use reads
// as unknown (404), so another club's section id answers like an unknown one (D-034).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { Scope } from '@vereino/core'
import { dutiesErrors } from '../api/errors'
import { DutyTemplate } from '../data/entities'
import { pageOf, type Page } from '../lib/my-duties'
import { parseItems, templatePeople, type TemplateItem } from '../lib/templates'
import { findGroups, listSections, type DutiesScope, type SectionDirectoryEntry } from './directory'
import { isSectionCoordinator, isSessionStaff, loadSession, type DutiesOn } from './session'

export const TEMPLATES_PAGE_SIZE_DEFAULT = 50
export const TEMPLATES_PAGE_SIZE_MAX = 100

/** A coordinator grant of the section, or the club administrator: may write its templates. */
export function coordinatesSection(grants: Scope, scope: DutiesScope, sectionId: string): boolean {
  return isSectionCoordinator(grants, scope, { id: sectionId, groupId: '', sectionId })
}

/** The sections whose templates the caller writes: every live section for the administrator, else the coordinator's. */
export async function editableSections(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  em?: EntityManager,
): Promise<SectionDirectoryEntry[]> {
  if (grants.some((grant) => grant.kind === 'club_admin')) return listSections(container, scope, null, em)
  const ids = grants.filter((grant) => grant.kind === 'coordinator').flatMap((grant) => [...(grant.ids ?? [])])
  return listSections(container, scope, [...new Set(ids)], em)
}

/** Whether the caller reads the section's templates: they coordinate it, or coach one of its groups. */
async function readsSection(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  sectionId: string,
  em: EntityManager,
): Promise<boolean> {
  if (coordinatesSection(grants, scope, sectionId)) return true
  const coachIds = grants.filter((grant) => grant.kind === 'coach').flatMap((grant) => [...(grant.ids ?? [])])
  const groups = await findGroups(container, scope, [...new Set(coachIds)], em)
  return [...groups.values()].some((group) => group.sectionId === sectionId)
}

export type TemplateView = {
  id: string
  sectionId: string
  sectionName: string | null
  name: string
  items: TemplateItem[]
  /** The people the template asks for in total. */
  people: number
  canEdit: boolean
  updatedAt: string
}

export type TemplatesQuery = { sectionId?: string; occurrenceId?: string; page: number; pageSize: number }

export type TemplatesList = Page<TemplateView> & {
  /** The sections the caller writes templates for (the section picker of S-D3). */
  sections: { id: string; name: string }[]
}

function viewOf(row: DutyTemplate, sectionName: string | null, canEdit: boolean): TemplateView {
  const items = parseItems(row.items)
  return {
    id: row.id,
    sectionId: row.sectionId,
    sectionName,
    name: row.name,
    items,
    people: templatePeople(items),
    canEdit,
    updatedAt: row.updatedAt.toISOString(),
  }
}

/**
 * The templates the caller may see: of one session's section (`occurrenceId`, staff of the session — the "From a
 * template" sheet), of one section (`sectionId`), or of every section they coordinate (S-D3). Sorted by section, name.
 */
export async function readTemplates(
  container: AwilixContainer,
  scope: DutiesScope,
  grants: Scope,
  personId: string | null,
  on: DutiesOn,
  query: TemplatesQuery,
): Promise<TemplatesList> {
  const em = container.resolve<EntityManager>('em').fork()
  const editable = await editableSections(container, scope, grants, em)
  let sectionIds: string[]
  if (query.occurrenceId) {
    const context = await loadSession(container, scope, query.occurrenceId, on, em)
    if (!context || !isSessionStaff(grants, scope, context, personId)) {
      return dutiesErrors.throw('duties_session_not_found')
    }
    sectionIds = [context.session.sectionId]
  } else if (query.sectionId) {
    if (!(await readsSection(container, scope, grants, query.sectionId, em))) {
      return dutiesErrors.throw('duties_template_not_found')
    }
    sectionIds = [query.sectionId]
  } else {
    sectionIds = editable.map((section) => section.id)
  }
  const rows =
    sectionIds.length === 0
      ? []
      : await findWithDecryption(
          em,
          DutyTemplate,
          { ...scope, sectionId: { $in: sectionIds }, deletedAt: null },
          { orderBy: { nameKey: 'asc', id: 'asc' } },
          scope,
        )
  const names = new Map(
    (await listSections(container, scope, [...new Set(rows.map((row) => row.sectionId))], em)).map((section) => [
      section.id,
      section.name,
    ]),
  )
  const views = rows
    .map((row) => viewOf(row, names.get(row.sectionId) ?? null, coordinatesSection(grants, scope, row.sectionId)))
    .sort((a, b) => (a.sectionName ?? '').localeCompare(b.sectionName ?? '', 'pl'))
  return {
    ...pageOf(views, query.page, query.pageSize),
    sections: editable.map((section) => ({ id: section.id, name: section.name })),
  }
}

/** One live template of the club, decrypted, or null. */
export async function findTemplate(em: EntityManager, scope: DutiesScope, id: string): Promise<DutyTemplate | null> {
  const rows = await findWithDecryption(em, DutyTemplate, { id, ...scope, deletedAt: null }, { limit: 1 }, scope)
  return rows.at(0) ?? null
}
