// Raw SQL of `training` (engineering standards S5.8: raw SQL lives in a module's data/queries.ts and takes the
// organization explicitly).
import type { EntityManager } from '@mikro-orm/postgresql'

/**
 * How many live outlines of the organization reference the attachment, as an exercise image in `parts` or as a file in
 * `files` (training outline attachments spec DD-OA02, BR-OA4; #1732): a series outline and its session copies share
 * their files, so a file is released only when this is zero. Matched by JSON path on the stored values (lax mode, so a
 * malformed row matches nothing instead of failing), never by text: `jsonb::text` writes `"key": "value"` with a space.
 */
export async function outlineFileReferences(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  attachmentId: string,
): Promise<number> {
  const rows = await em.execute<{ count: string }[]>(
    `select count(*)::text as count from training_outlines o
      where o.tenant_id = ? and o.organization_id = ? and o.deleted_at is null
        and (exists (select 1 from jsonb_path_query(o.parts, 'lax $.*[*].image.attachmentId') v where v #>> '{}' = ?)
          or exists (select 1 from jsonb_path_query(o.files, 'lax $[*].attachmentId') f where f #>> '{}' = ?))`,
    [scope.tenantId, scope.organizationId, attachmentId, attachmentId],
  )
  return Number(rows[0]?.count ?? 0)
}

/**
 * The live outlines of the organization with at least one exercise in `part` (`warm_up`, `main`, `cool_down`; validated
 * by the caller): the outline list's part filter (training outlines spec M-O5, #847). The caller narrows them further by
 * the record scope.
 */
export async function outlineIdsWithPart(
  em: EntityManager,
  scope: { tenantId: string; organizationId: string },
  part: string,
): Promise<string[]> {
  const rows = await em.execute<{ id: string }[]>(
    "select id from training_outlines where tenant_id = ? and organization_id = ? and deleted_at is null and jsonb_array_length(coalesce(parts -> ?, '[]'::jsonb)) > 0",
    [scope.tenantId, scope.organizationId, part],
  )
  return rows.map((row) => row.id)
}

/** The library tenant and organization (the configured scope, DD-O10): every library query names both. */
export type LibraryQueryScope = { tenantId: string; organizationId: string }

/** The rating totals of every listed entry: the ranking's mean `m` (DD-O13). */
export async function libraryRatingTotals(
  em: EntityManager,
  scope: LibraryQueryScope,
): Promise<{ ratingSum: number; ratingCount: number }> {
  const rows = await em.execute<{ sum: string; count: string }[]>(
    `select coalesce(sum(rating_sum), 0)::text as sum, coalesce(sum(rating_count), 0)::text as count
       from training_library_entries
      where tenant_id = ? and organization_id = ? and status = 'listed' and deleted_at is null`,
    [scope.tenantId, scope.organizationId],
  )
  return { ratingSum: Number(rows[0]?.sum ?? 0), ratingCount: Number(rows[0]?.count ?? 0) }
}

export type LibrarySearchFilter = {
  /** The visibilities the viewer may see: `public` only without a session, both for a signed-in club user. */
  visibilities: readonly string[]
  /** `ILIKE` pattern over the topic and the goal (already escaped, `likePattern`). */
  pattern: string | null
  ageCategory: string | null
  /** A part that must hold at least one exercise (`warm_up`, `main`, `cool_down`; validated by the caller). */
  part: string | null
}

/**
 * One page of listed entries' ids in the chosen order (training outlines spec M-O8, DD-O13): `ranking` by the Bayesian
 * average `(5 × m + Σ) ÷ (5 + n)`, `used` by distinct users, `newest` by publication; ties by users, then newest, then
 * id. Returns the ids of the page and the total.
 */
export async function searchLibraryEntryIds(
  em: EntityManager,
  scope: LibraryQueryScope,
  filter: LibrarySearchFilter,
  order: { sort: 'ranking' | 'used' | 'newest'; mean: number; weight: number },
  page: { limit: number; offset: number },
): Promise<{ ids: string[]; total: number }> {
  const where: string[] = [
    'tenant_id = ?',
    'organization_id = ?',
    "status = 'listed'",
    'deleted_at is null',
    'visibility = any(?::text[])',
  ]
  const params: unknown[] = [scope.tenantId, scope.organizationId, `{${filter.visibilities.join(',')}}`]
  if (filter.pattern) {
    where.push("(topic ilike ? escape '\\' or goal ilike ? escape '\\')")
    params.push(filter.pattern, filter.pattern)
  }
  if (filter.ageCategory) {
    where.push('age_category = ?')
    params.push(filter.ageCategory)
  }
  if (filter.part) {
    where.push("jsonb_array_length(coalesce(parts -> ?, '[]'::jsonb)) > 0")
    params.push(filter.part)
  }
  const clause = where.join(' and ')
  const orderBy =
    order.sort === 'ranking'
      ? '((? * ?) + rating_sum)::float8 / (? + rating_count) desc, user_count desc, published_at desc, id asc'
      : order.sort === 'used'
        ? 'user_count desc, published_at desc, id asc'
        : 'published_at desc, id asc'
  const orderParams = order.sort === 'ranking' ? [order.weight, order.mean, order.weight] : []
  const rows = await em.execute<{ id: string }[]>(
    `select id from training_library_entries where ${clause} order by ${orderBy} limit ? offset ?`,
    [...params, ...orderParams, page.limit, page.offset],
  )
  const counted = await em.execute<{ count: string }[]>(
    `select count(*)::text as count from training_library_entries where ${clause}`,
    params,
  )
  return { ids: rows.map((row) => row.id), total: Number(counted[0]?.count ?? 0) }
}

/**
 * Recomputes the aggregates of `entryIds` from their rating, use and report rows (every write that changes them). Only
 * rows of `subject = 'outline'` count (exercise library spec DD-EX06: the same tables hold shared exercises' rows).
 */
export async function recomputeLibraryAggregates(
  em: EntityManager,
  scope: LibraryQueryScope,
  entryIds: readonly string[],
): Promise<void> {
  await recomputeAggregates(em, scope, entryIds, { table: 'training_library_entries', subject: 'outline' })
}

/** Recomputes the aggregates of shared and starter exercises from their rows of `subject = 'exercise'` (DD-EX06). */
export async function recomputeSharedExerciseAggregates(
  em: EntityManager,
  scope: LibraryQueryScope,
  exerciseIds: readonly string[],
): Promise<void> {
  await recomputeAggregates(em, scope, exerciseIds, { table: 'training_library_exercises', subject: 'exercise' })
}

async function recomputeAggregates(
  em: EntityManager,
  scope: LibraryQueryScope,
  ids: readonly string[],
  target: { table: 'training_library_entries' | 'training_library_exercises'; subject: 'outline' | 'exercise' },
): Promise<void> {
  const unique = [...new Set(ids)]
  if (unique.length === 0) return
  const rows = (alias: string) =>
    `${alias}.tenant_id = e.tenant_id and ${alias}.subject = '${target.subject}' and ${alias}.entry_id = e.id`
  await em.execute(
    `update ${target.table} e set
        rating_sum = coalesce((select sum(r.stars) from training_library_ratings r where ${rows('r')}), 0),
        rating_count = (select count(*) from training_library_ratings r where ${rows('r')}),
        user_count = (select count(*) from training_library_uses u where ${rows('u')}),
        report_count = (select count(*) from training_library_reports p where ${rows('p')}),
        updated_at = now()
      where e.tenant_id = ? and e.organization_id = ? and e.id = any(?::uuid[])`,
    [scope.tenantId, scope.organizationId, `{${unique.join(',')}}`],
  )
}

/**
 * The number of different clubs that reported an entry or a shared exercise (`subject`; public reports, which have no
 * club, do not count).
 */
export async function reportingClubs(
  em: EntityManager,
  scope: LibraryQueryScope,
  entryId: string,
  subject: 'outline' | 'exercise' = 'outline',
): Promise<number> {
  const rows = await em.execute<{ count: string }[]>(
    `select count(distinct rater_organization_id)::text as count from training_library_reports
      where tenant_id = ? and organization_id = ? and subject = ? and entry_id = ? and rater_organization_id is not null`,
    [scope.tenantId, scope.organizationId, subject, entryId],
  )
  return Number(rows[0]?.count ?? 0)
}

/** The rating totals of every listed shared and starter exercise: with the entries', the exercise search's mean. */
export async function sharedExerciseRatingTotals(
  em: EntityManager,
  scope: LibraryQueryScope,
): Promise<{ ratingSum: number; ratingCount: number }> {
  const rows = await em.execute<{ sum: string; count: string }[]>(
    `select coalesce(sum(rating_sum), 0)::text as sum, coalesce(sum(rating_count), 0)::text as count
       from training_library_exercises
      where tenant_id = ? and organization_id = ? and status = 'listed' and deleted_at is null`,
    [scope.tenantId, scope.organizationId],
  )
  return { ratingSum: Number(rows[0]?.sum ?? 0), ratingCount: Number(rows[0]?.count ?? 0) }
}

/** Entry ids whose credit names one of `entryIds` as the origin (`credit.adaptedFrom.entryId`). */
export async function entriesAdaptedFrom(
  em: EntityManager,
  scope: LibraryQueryScope,
  entryIds: readonly string[],
): Promise<string[]> {
  if (entryIds.length === 0) return []
  const rows = await em.execute<{ id: string }[]>(
    `select id from training_library_entries
      where tenant_id = ? and organization_id = ? and deleted_at is null
        and (credit -> 'adaptedFrom' ->> 'entryId') = any(?::text[])`,
    [scope.tenantId, scope.organizationId, `{${entryIds.join(',')}}`],
  )
  return rows.map((row) => row.id)
}

export type LibraryExerciseFilter = {
  /** The visibilities the viewer may see (as for entries). */
  visibilities: readonly string[]
  /** Whether the exercises of listed outlines take part (BR-EX2a: no tag filter they cannot match). */
  outlines: boolean
  /** The kinds of library exercise rows that take part (`shared`, `starter`); empty for none. */
  kinds: readonly string[]
  /** `ILIKE` pattern over an exercise's name, organisation and coaching points (already escaped, `likePattern`). */
  pattern: string | null
  /** The part the exercise is in or fits (`warm_up`, `main`, `cool_down`; validated by the caller). */
  part: string | null
  /** An age category value of a discipline template: a shared exercise's tag. */
  ageCategory: string | null
  /** The entry labels that value matches (BR-EX2a); null for no filter, empty for "no outline matches". */
  ageCategoryLabels: readonly string[] | null
  topic: string | null
  equipment: string | null
  players: number | null
  discipline: string | null
}

/** One item of the exercise search: an exercise of a listed entry (by position) or a shared or starter row. */
export type LibraryExerciseItem =
  | { source: 'outline'; entryId: string; part: string; index: number }
  | { source: 'shared' | 'starter'; exerciseId: string }

/**
 * One page of the library's exercises (exercise library spec DD-EX04, DD-EX12, BR-EX2, BR-EX2a; #1723, #1690): the
 * exercises of listed entries — each entry's parts expanded (`jsonb_array_elements`), so a withdrawn, hidden or removed
 * outline's exercises are gone on the next request — and the listed shared and starter rows, at a visibility the viewer
 * may see. Ordered together by ranking (an outline's exercises share its rating and uses, DD-EX05; a shared row has its
 * own), most used or newest, then by id, part order and position.
 */
export async function searchLibraryExerciseItems(
  em: EntityManager,
  scope: LibraryQueryScope,
  filter: LibraryExerciseFilter,
  order: { sort: 'ranking' | 'used' | 'newest'; mean: number; weight: number },
  page: { limit: number; offset: number },
): Promise<{ items: LibraryExerciseItem[]; total: number }> {
  const selects: string[] = []
  const params: unknown[] = []
  const visibilities = `{${filter.visibilities.join(',')}}`
  if (filter.outlines && filter.ageCategoryLabels?.length !== 0) {
    const where: string[] = [
      'e.tenant_id = ?',
      'e.organization_id = ?',
      "e.status = 'listed'",
      'e.deleted_at is null',
      'e.visibility = any(?::text[])',
    ]
    params.push(scope.tenantId, scope.organizationId, visibilities)
    if (filter.discipline) {
      where.push('e.discipline = ?')
      params.push(filter.discipline)
    }
    if (filter.ageCategoryLabels) {
      where.push(`e.age_category in (${filter.ageCategoryLabels.map(() => '?').join(', ')})`)
      params.push(...filter.ageCategoryLabels)
    }
    if (filter.part) {
      where.push('p.part = ?')
      params.push(filter.part)
    }
    if (filter.pattern) {
      where.push(
        "((x.exercise ->> 'name') ilike ? escape '\\' or (x.exercise ->> 'organisation') ilike ? escape '\\' or (x.exercise ->> 'coachingPoints') ilike ? escape '\\')",
      )
      params.push(filter.pattern, filter.pattern, filter.pattern)
    }
    selects.push(`select 'outline'::text as source, e.id as id, p.part as part, p.part_order as part_order,
        x.position::int as position, e.rating_sum, e.rating_count, e.user_count, e.published_at
      from training_library_entries e
      cross join lateral (values ('warm_up', 0), ('main', 1), ('cool_down', 2)) as p(part, part_order)
      cross join lateral jsonb_array_elements(
        case when jsonb_typeof(e.parts -> p.part) = 'array' then e.parts -> p.part else '[]'::jsonb end
      ) with ordinality as x(exercise, position)
      where ${where.join(' and ')}`)
  }
  if (filter.kinds.length > 0) {
    const where: string[] = [
      's.tenant_id = ?',
      's.organization_id = ?',
      "s.status = 'listed'",
      's.deleted_at is null',
      's.visibility = any(?::text[])',
      's.kind = any(?::text[])',
    ]
    params.push(scope.tenantId, scope.organizationId, visibilities, `{${filter.kinds.join(',')}}`)
    const tag = (column: string, value: string | null) => {
      if (value === null) return
      where.push(`? = any(s.${column})`)
      params.push(value)
    }
    if (filter.discipline) {
      where.push('s.discipline = ?')
      params.push(filter.discipline)
    }
    tag('parts', filter.part)
    tag('age_categories', filter.ageCategory)
    tag('topics', filter.topic)
    tag('equipment', filter.equipment)
    if (filter.players !== null) {
      where.push('s.players_min <= ? and s.players_max >= ?')
      params.push(filter.players, filter.players)
    }
    if (filter.pattern) {
      where.push(
        "(s.name ilike ? escape '\\' or s.organisation ilike ? escape '\\' or s.coaching_points ilike ? escape '\\')",
      )
      params.push(filter.pattern, filter.pattern, filter.pattern)
    }
    selects.push(`select s.kind as source, s.id as id, null::text as part, null::int as part_order,
        null::int as position, s.rating_sum, s.rating_count, s.user_count, s.published_at
      from training_library_exercises s
      where ${where.join(' and ')}`)
  }
  if (selects.length === 0) return { items: [], total: 0 }
  const from = `from (${selects.join(' union all ')}) as items`
  const tail = 'id asc, part_order asc nulls first, position asc nulls first'
  const orderBy =
    order.sort === 'ranking'
      ? `((? * ?) + rating_sum)::float8 / (? + rating_count) desc, user_count desc, published_at desc, ${tail}`
      : order.sort === 'used'
        ? `user_count desc, published_at desc, ${tail}`
        : `published_at desc, ${tail}`
  const orderParams = order.sort === 'ranking' ? [order.weight, order.mean, order.weight] : []
  const rows = await em.execute<
    { source: string; id: string; part: string | null; position: string | number | null }[]
  >(`select source, id, part, position ${from} order by ${orderBy} limit ? offset ?`, [
    ...params,
    ...orderParams,
    page.limit,
    page.offset,
  ])
  const counted = await em.execute<{ count: string }[]>(`select count(*)::text as count ${from}`, params)
  return {
    items: rows.map((row): LibraryExerciseItem =>
      row.source === 'outline'
        ? { source: 'outline', entryId: row.id, part: String(row.part), index: Number(row.position) - 1 }
        : { source: row.source === 'starter' ? 'starter' : 'shared', exerciseId: row.id },
    ),
    total: Number(counted[0]?.count ?? 0),
  }
}
