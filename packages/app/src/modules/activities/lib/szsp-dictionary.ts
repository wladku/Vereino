// The SZSP event type and subtype dictionary (SZSP copy view spec phase 2, REQ-SZ05, REQ-SZ06; owner decision on #1021,
// 2026-12-02, which resolves Q-SZ01): PZPN's SZSP files every session under an event type and subtype, and a wrong one
// loses the coach-pay hours. Each certified club keeps its own dictionary (`activities_szsp_event_types`), edited by the
// club administrator and seeded from the default below. The types follow the legend of SZSP's calendar (owner decision
// on #1016, 2026-12-06); the subtypes are the official table of SZSP's "Dodaj wydarzenie" dialog from PZPN's
// certification manuals (#1342, 2026-12-08), confirmed by a certified club's SZSP screenshots of 2026-12-10, which add
// "Turniej" under the camp type (#1526). Which entries count for coach pay is still unseen, so the billable flags stay
// Vereino's provisional guess.
//
// Pure and safe for the client bundle: the forms and the view share the effective type, the proposed topic, the
// billable flag and the rejection warnings.

/**
 * The version of the default; bump it when the default set changes (seasonal recheck, risk row). Codes of an earlier
 * version are never reused with another meaning: series and sessions store them. A club seeded earlier keeps its rows
 * until "update to the new default" (#1306), which soft-deletes only unused, unchanged old default entries (owner
 * decision on #1342, 2026-12-09).
 */
export const SZSP_DICTIONARY_VERSION = '2026-12-12-camp-tournament'

/** How SZSP treats an entry: a training (counts for coach pay when billable) or a match. */
export const SZSP_EVENT_KINDS = ['training', 'match'] as const
export type SzspEventKind = (typeof SZSP_EVENT_KINDS)[number]

/** A dictionary code: lower-case letters, digits and `_`, 1–40 characters; stored on series and sessions. */
export const SZSP_CODE_PATTERN = /^[a-z0-9_]{1,40}$/

/** SZSP rejects sessions longer than this (D-050: at most 2 hours per session count). */
export const SZSP_MAX_SESSION_MINUTES = 120

/** One dictionary entry: a type (`parentCode` null) or a subtype of a type. */
export type SzspEntry = {
  code: string
  label: string
  parentCode: string | null
  billable: boolean
  kind: SzspEventKind
  /** The topic SZSP expects for the entry, proposed when the session has no outline topic (REQ-SZ05). */
  topic: string | null
  isActive: boolean
  position: number
}

/**
 * The default every club is seeded with when it turns certification on. The types are the event types of SZSP's
 * calendar legend, in its order and wording (Q-SZ01, #1016); the legend's other entries ("Wydarzenie z uwagami",
 * "Wydarzenie zablokowane", "Wydarzenie się nie odbyło / zostało odwołane") are states of an entry, not types. The
 * subtypes of "Trening", "Mecz" and "Obóz sportowy (zgrupowanie)" are the table "Typ wydarzenia / Podtyp wydarzenia" of
 * PZPN's manuals *Instruktaż Grassroots – poziom zielony* and *Instruktaż Elite – poziom złoty* (October 2025, section
 * "Dodawanie wydarzeń do harmonogramu"; #1342), in its order and wording, plus "Turniej" under the camp, seen in a
 * certified club's SZSP on 2026-12-10 (`oboz_turniej`, #1526; SZSP's list may hold more). A training abroad is a location in SZSP, not
 * a type. New codes where the meaning moved (a subtype under another type, a type turned subtype): `trening_regularny`,
 * `trening_mecz` and `mecz_ligowy` of the earlier default are not in this one, and `turniej` (a type in 2026-12-02)
 * is not reused for the subtype. The billable flags are still Vereino's guess: Trening subtypes count for coach pay,
 * Mecz and Obóz entries do not (the 2026-09-01 criteria, 7.13.9: an internal game cannot replace a training unit).
 */
export const SZSP_DEFAULT_DICTIONARY: readonly SzspEntry[] = [
  entry('trening', 'Trening', null, true, 'training', null, 10),
  entry('trening_zwykly', 'Trening zwykły', 'trening', true, 'training', null, 12),
  entry('trening_motoryczny', 'Trening motoryczny/uzupełniający', 'trening', true, 'training', null, 14),
  entry('trening_dodatkowy', 'Trening dodatkowy', 'trening', true, 'training', null, 16),
  entry('trening_bramkarski', 'Trening bramkarski', 'trening', true, 'training', null, 18),
  entry('trening_pelny_obszar', 'Trening na pełnym obszarze (Junior C)', null, true, 'training', null, 35),
  entry('mecz', 'Mecz', null, false, 'match', null, 40),
  entry('mecz_mistrzowski', 'Mecz mistrzowski', 'mecz', false, 'match', null, 60),
  entry('mecz_kontrolny', 'Mecz kontrolny', 'mecz', false, 'match', 'mecz kontrolny', 62),
  entry('mecz_turniej', 'Turniej', 'mecz', false, 'match', null, 64),
  entry(
    'mecz_gra_wewnetrzna',
    'Jednostka treningowa w formie meczu (gra wewnętrzna)',
    'mecz',
    false,
    'match',
    'gra wewnętrzna',
    66,
  ),
  entry('mecz_dodatkowy', 'Mecz dodatkowy', 'mecz', false, 'match', 'mecz dodatkowy', 68),
  entry('oboz', 'Obóz sportowy (zgrupowanie)', null, false, 'training', null, 80),
  entry('oboz_trening_druzynowy', 'Trening drużynowy', 'oboz', false, 'training', null, 82),
  entry('oboz_trening_motoryczny', 'Trening motoryczny/uzupełniający', 'oboz', false, 'training', null, 84),
  entry('oboz_trening_grupy', 'Trening grupy obozowej', 'oboz', false, 'training', null, 86),
  entry('oboz_mecz_kontrolny', 'Mecz kontrolny', 'oboz', false, 'match', 'mecz kontrolny', 88),
  entry('oboz_turniej', 'Turniej', 'oboz', false, 'match', null, 89),
  entry('wydarzenie_zagraniczne', 'Wydarzenie zagraniczne', null, false, 'match', null, 90),
]

/** One published version of the default, as clubs were seeded with it. */
export type SzspDefaultVersion = { version: string; entries: readonly SzspEntry[] }

/**
 * Every published default, oldest first, the current one last (#1306). A club's seeded version is inferred from its
 * rows, never stored: an entry whose fields still equal one of these is the unchanged default, one that equals none is
 * the club's own change. Append a version here whenever `SZSP_DEFAULT_DICTIONARY` changes; never edit a published one.
 */
export const SZSP_DEFAULT_HISTORY: readonly SzspDefaultVersion[] = [
  {
    // The first provisional default (#1029), before SZSP's calendar legend was seen.
    version: '2026-12-02-provisional',
    entries: [
      entry('trening', 'Trening', null, true, 'training', null, 10),
      entry('trening_regularny', 'Trening regularny', 'trening', true, 'training', null, 20),
      entry('trening_mecz', 'Trening w formie meczu', 'trening', true, 'training', 'gra wewnętrzna', 30),
      entry('mecz', 'Mecz', null, false, 'match', null, 40),
      entry('mecz_ligowy', 'Mecz ligowy', 'mecz', false, 'match', null, 50),
      entry('mecz_mistrzowski', 'Mecz mistrzowski', 'mecz', false, 'match', null, 60),
      entry('turniej', 'Turniej', null, false, 'match', null, 70),
      entry('oboz', 'Obóz', null, false, 'training', null, 80),
      entry('inne', 'Inne', null, false, 'training', null, 90),
    ],
  },
  {
    // The types of SZSP's calendar legend (#1016) with provisional subtypes, before PZPN's manuals were seen (#1342).
    version: '2026-12-06-provisional',
    entries: [
      entry('trening', 'Trening', null, true, 'training', null, 10),
      entry('trening_regularny', 'Trening regularny', 'trening', true, 'training', null, 20),
      entry('trening_mecz', 'Trening w formie meczu', 'trening', true, 'training', 'gra wewnętrzna', 30),
      entry('trening_pelny_obszar', 'Trening na pełnym obszarze (Junior C)', null, true, 'training', null, 35),
      entry('mecz', 'Mecz', null, false, 'match', null, 40),
      entry('mecz_ligowy', 'Mecz ligowy', 'mecz', false, 'match', null, 50),
      entry('mecz_mistrzowski', 'Mecz mistrzowski', 'mecz', false, 'match', null, 60),
      entry('oboz', 'Obóz sportowy', null, false, 'training', null, 80),
      entry('wydarzenie_zagraniczne', 'Wydarzenie zagraniczne', null, false, 'match', null, 90),
    ],
  },
  {
    // PZPN's manual table (#1342), before the SZSP screenshots added "Turniej" under the camp (#1526).
    version: '2026-12-08-pzpn-manual',
    entries: [
      entry('trening', 'Trening', null, true, 'training', null, 10),
      entry('trening_zwykly', 'Trening zwykły', 'trening', true, 'training', null, 12),
      entry('trening_motoryczny', 'Trening motoryczny/uzupełniający', 'trening', true, 'training', null, 14),
      entry('trening_dodatkowy', 'Trening dodatkowy', 'trening', true, 'training', null, 16),
      entry('trening_bramkarski', 'Trening bramkarski', 'trening', true, 'training', null, 18),
      entry('trening_pelny_obszar', 'Trening na pełnym obszarze (Junior C)', null, true, 'training', null, 35),
      entry('mecz', 'Mecz', null, false, 'match', null, 40),
      entry('mecz_mistrzowski', 'Mecz mistrzowski', 'mecz', false, 'match', null, 60),
      entry('mecz_kontrolny', 'Mecz kontrolny', 'mecz', false, 'match', 'mecz kontrolny', 62),
      entry('mecz_turniej', 'Turniej', 'mecz', false, 'match', null, 64),
      entry(
        'mecz_gra_wewnetrzna',
        'Jednostka treningowa w formie meczu (gra wewnętrzna)',
        'mecz',
        false,
        'match',
        'gra wewnętrzna',
        66,
      ),
      entry('mecz_dodatkowy', 'Mecz dodatkowy', 'mecz', false, 'match', 'mecz dodatkowy', 68),
      entry('oboz', 'Obóz sportowy (zgrupowanie)', null, false, 'training', null, 80),
      entry('oboz_trening_druzynowy', 'Trening drużynowy', 'oboz', false, 'training', null, 82),
      entry('oboz_trening_motoryczny', 'Trening motoryczny/uzupełniający', 'oboz', false, 'training', null, 84),
      entry('oboz_trening_grupy', 'Trening grupy obozowej', 'oboz', false, 'training', null, 86),
      entry('oboz_mecz_kontrolny', 'Mecz kontrolny', 'oboz', false, 'match', 'mecz kontrolny', 88),
      entry('wydarzenie_zagraniczne', 'Wydarzenie zagraniczne', null, false, 'match', null, 90),
    ],
  },
  { version: SZSP_DICTIONARY_VERSION, entries: SZSP_DEFAULT_DICTIONARY },
]

function entry(
  code: string,
  label: string,
  parentCode: string | null,
  billable: boolean,
  kind: SzspEventKind,
  topic: string | null,
  position: number,
): SzspEntry {
  return { code, label, parentCode, billable, kind, topic, isActive: true, position }
}

/** A type and subtype pair as stored (null = not set, inherit). */
export type SzspSelection = { type: string | null; subtype: string | null }

/**
 * The type and subtype the session kind proposes (REQ-SZ05, #1342): a training proposes "Trening zwykły", a sparring
 * "Mecz kontrolny", a tournament "Turniej"; a match proposes "Mecz" without a subtype (the coach chooses "Mecz
 * mistrzowski" or "Mecz kontrolny") and a camp "Obóz sportowy" without one. Applied only while the codes are active in
 * the club's dictionary; the kind `other` proposes nothing (the coach chooses the type).
 */
export const SZSP_KIND_DEFAULTS: Readonly<Record<string, SzspSelection>> = {
  training: { type: 'trening', subtype: 'trening_zwykly' },
  sparring: { type: 'mecz', subtype: 'mecz_kontrolny' },
  match: { type: 'mecz', subtype: null },
  tournament: { type: 'mecz', subtype: 'mecz_turniej' },
  camp: { type: 'oboz', subtype: null },
}

/**
 * The kind's topic replacing an entry's own topic (D-050 §2: "sparing"). Only a sparring has one: a match is now filed
 * under "Mecz", whose subtypes carry their own topic ("mecz kontrolny", "gra wewnętrzna", "mecz dodatkowy").
 */
export const SZSP_KIND_TOPICS: Readonly<Record<string, string>> = {
  sparring: 'sparing',
}

/** The session kinds SZSP rejects when they are entered with a training type (REQ-SZ06). */
const MATCH_KINDS = new Set(['match', 'tournament'])

export type SzspIndex = ReadonlyMap<string, SzspEntry>

export function szspIndex(entries: readonly SzspEntry[]): SzspIndex {
  return new Map(entries.map((item) => [item.code, item]))
}

/** Types first by position, each followed by its subtypes by position; orphans (none expected) last. */
export function sortedSzspEntries(entries: readonly SzspEntry[]): SzspEntry[] {
  const byPosition = (a: SzspEntry, b: SzspEntry) => a.position - b.position || a.code.localeCompare(b.code)
  const types = entries.filter((item) => item.parentCode === null).sort(byPosition)
  const sorted: SzspEntry[] = []
  for (const type of types) {
    sorted.push(type, ...entries.filter((item) => item.parentCode === type.code).sort(byPosition))
  }
  return [...sorted, ...entries.filter((item) => !sorted.includes(item)).sort(byPosition)]
}

export type SzspSource = 'session' | 'series' | 'default'

export type SzspEffective = SzspSelection & {
  /** Where the pair comes from; null when nothing applies (no type). */
  source: SzspSource | null
  /** The topic proposed by the entry (REQ-SZ05), used when the session has no outline topic. */
  proposedTopic: string | null
}

function activeEntry(index: SzspIndex, code: string | null): SzspEntry | null {
  const found = code ? index.get(code) : undefined
  return found?.isActive ? found : null
}

/** The kind's default pair, when its type is an active type of the dictionary (its subtype only when active too). */
export function szspKindDefault(index: SzspIndex, kind: string): SzspSelection | null {
  const proposed = SZSP_KIND_DEFAULTS[kind]
  const type = activeEntry(index, proposed?.type ?? null)
  if (!proposed || !type || type.parentCode !== null) return null
  const subtype = activeEntry(index, proposed.subtype)
  return { type: type.code, subtype: subtype?.parentCode === type.code ? subtype.code : null }
}

/**
 * The effective pair (spec *Effective PZPN type / subtype*, DD-SZ05): the session's, else the series', else the kind's
 * default. The pair travels together — a session that sets its type sets its subtype too — so a subtype never comes
 * from another level than its type.
 */
export function effectiveSzspSelection(
  index: SzspIndex,
  input: { session: SzspSelection; series: SzspSelection; kind: string },
): SzspEffective {
  let pair: SzspSelection | null = null
  let source: SzspSource | null = null
  if (input.session.type) {
    pair = input.session
    source = 'session'
  } else if (input.series.type) {
    pair = input.series
    source = 'series'
  } else {
    pair = szspKindDefault(index, input.kind)
    source = pair ? 'default' : null
  }
  const type = pair?.type ?? null
  const subtype = type ? (pair?.subtype ?? null) : null
  return { type, subtype, source, proposedTopic: szspProposedTopic(index, { type, subtype }, input.kind) }
}

/** The topic the entry proposes: the subtype's, else the type's; the kind's own topic replaces an entry's generic one. */
export function szspProposedTopic(index: SzspIndex, pair: SzspSelection, kind: string): string | null {
  const own = (pair.subtype ? index.get(pair.subtype)?.topic : null) ?? (pair.type ? index.get(pair.type)?.topic : null)
  if (!own) return null
  return SZSP_KIND_TOPICS[kind] ?? own
}

/** Whether the pair counts for coach pay: the subtype's flag, else the type's; null without a known type. */
export function szspBillable(index: SzspIndex, pair: SzspSelection): boolean | null {
  const type = pair.type ? index.get(pair.type) : undefined
  if (!type) return null
  const subtype = pair.subtype ? index.get(pair.subtype) : undefined
  return (subtype ?? type).billable
}

export const SZSP_WARNINGS = ['match_as_training', 'over_two_hours', 'unknown_type'] as const
export type SzspWarning = (typeof SZSP_WARNINGS)[number]

/** Whether a stored pair is in the dictionary: a type, and a subtype of that type. */
export function isKnownSzspSelection(index: SzspIndex, pair: SzspSelection): boolean {
  const type = pair.type ? index.get(pair.type) : undefined
  if (pair.type && (!type || type.parentCode !== null)) return false
  if (!pair.subtype) return true
  return Boolean(type) && index.get(pair.subtype)?.parentCode === pair.type
}

/**
 * The rejection warnings of a school session (spec *Rejection warnings*, REQ-SZ06): `match_as_training` for a match or
 * tournament filed under a training entry, `over_two_hours`, `unknown_type` for a stored code the dictionary does not
 * hold. Warnings only: saving is never blocked.
 */
export function szspWarnings(
  index: SzspIndex,
  session: SzspSelection & { kind: string; startAt: Date; endAt: Date },
): SzspWarning[] {
  const warnings: SzspWarning[] = []
  const known = isKnownSzspSelection(index, session)
  if (known && session.type && MATCH_KINDS.has(session.kind)) {
    const filed = index.get(session.subtype ?? session.type) as SzspEntry
    if (filed.kind === 'training') warnings.push('match_as_training')
  }
  if (session.endAt.getTime() - session.startAt.getTime() > SZSP_MAX_SESSION_MINUTES * 60_000) {
    warnings.push('over_two_hours')
  }
  if (!known) warnings.push('unknown_type')
  return warnings
}

/**
 * Whether a series or session may store `next` (400 `szsp_type_unknown` otherwise): both null, or a type of the
 * dictionary with no subtype or one of its subtypes. A deactivated entry is accepted only where it is already stored
 * (`current`), so a record keeps its value while nobody picks it anew.
 */
export function isAllowedSzspSelection(index: SzspIndex, next: SzspSelection, current: SzspSelection): boolean {
  if (!next.type) return next.subtype === null
  const type = index.get(next.type)
  if (!type || type.parentCode !== null) return false
  if (!type.isActive && next.type !== current.type) return false
  if (next.subtype === null) return true
  const subtype = index.get(next.subtype)
  if (!subtype || subtype.parentCode !== next.type) return false
  return subtype.isActive || next.subtype === current.subtype
}

/** The types a picker offers: the active ones, and the current one even when deactivated. */
export function szspTypeChoices(entries: readonly SzspEntry[], current: string | null): SzspEntry[] {
  return sortedSzspEntries(entries).filter(
    (item) => item.parentCode === null && (item.isActive || item.code === current),
  )
}

/** The subtypes of `type` a picker offers: the active ones, and the current one even when deactivated. */
export function szspSubtypeChoices(
  entries: readonly SzspEntry[],
  type: string | null,
  current: string | null,
): SzspEntry[] {
  if (!type) return []
  return sortedSzspEntries(entries).filter(
    (item) => item.parentCode === type && (item.isActive || item.code === current),
  )
}

export type SzspEntryError = 'szsp_entry_code_invalid' | 'szsp_entry_duplicate' | 'szsp_entry_parent_invalid'

/**
 * Checks an entry the club administrator adds or edits against the club's dictionary (`entries`, without it when
 * edited): a valid new code, unique; a parent that is an existing type and not the entry itself; and a type with
 * subtypes stays a type. The code of an existing entry never changes (sessions store it).
 */
export function szspEntryError(
  entries: readonly SzspEntry[],
  candidate: Pick<SzspEntry, 'code' | 'parentCode'>,
  mode: 'create' | 'update',
): SzspEntryError | null {
  if (mode === 'create') {
    if (!SZSP_CODE_PATTERN.test(candidate.code)) return 'szsp_entry_code_invalid'
    if (entries.some((item) => item.code === candidate.code)) return 'szsp_entry_duplicate'
  }
  if (candidate.parentCode !== null) {
    const parent = entries.find((item) => item.code === candidate.parentCode)
    if (!parent || parent.parentCode !== null || candidate.parentCode === candidate.code) {
      return 'szsp_entry_parent_invalid'
    }
    if (entries.some((item) => item.parentCode === candidate.code)) return 'szsp_entry_parent_invalid'
  }
  return null
}

/** How many series and sessions of the club store a code (as type or subtype, cancelled and past ones included). */
export type SzspCodeUsage = { series: number; sessions: number }

/**
 * Whether the club administrator may delete the entry `code` for good (REQ-SZ12, SZ-AC-10; #1639): only while no series
 * or session of the club stores it (`usage`, cancelled and past sessions included) and no entry of the club's dictionary
 * (`entries`) is a subtype of it. Otherwise the answer is 409 `szsp_code_in_use` and the entry can only be deactivated.
 */
export function isSzspCodeInUse(
  entries: readonly Pick<SzspEntry, 'code' | 'parentCode'>[],
  code: string,
  usage: SzspCodeUsage | null | undefined,
): boolean {
  if (usage && usage.series + usage.sessions > 0) return true
  return entries.some((item) => item.parentCode === code)
}

/** An entry the update leaves as it is although it differs from the current default. */
export type SzspKeptEntry = {
  entry: SzspEntry
  /** Whether the current default holds the code; false = marked "Not in the current default". */
  inCurrentDefault: boolean
  /** The club changed the entry: its fields equal no published default ("Your change kept"). */
  changedByClub: boolean
  /** The series and sessions that store the code; null when none does. */
  usage: SzspCodeUsage | null
  /** A type that keeps subtypes the update does not remove. */
  hasSubtypes: boolean
}

/** What "Update to the new default" would do to a club's dictionary (#1306, REQ-SZ12). */
export type SzspDefaultUpdatePlan = {
  /** Entries of the current default whose code the club lacks; inserted as the default has them. */
  added: SzspEntry[]
  /** Entries still equal to an earlier default that the current one changed; `to` replaces their fields. */
  changed: { from: SzspEntry; to: SzspEntry }[]
  /** Unused, unchanged entries of an earlier default that the current one dropped; soft-deleted. */
  removed: SzspEntry[]
  /** Entries that differ from the current default and stay as they are. */
  kept: SzspKeptEntry[]
}

/** The fields a default sets; `isActive` is the club's own switch and never makes an entry "changed". */
function sameDefinition(a: SzspEntry, b: SzspEntry): boolean {
  return (
    a.label === b.label &&
    a.parentCode === b.parentCode &&
    a.billable === b.billable &&
    a.kind === b.kind &&
    a.topic === b.topic &&
    a.position === b.position
  )
}

/**
 * The plan of "Update to the new default" (#1306): `club` is the club's live dictionary (sorted), `history` every
 * published default, `current` the target version and `usage` the series and sessions storing each code. The club's
 * own entries (codes no default ever held) are not listed; entries it changed and entries in use are kept; a type is
 * kept while subtypes the update does not remove still point to it.
 */
export function szspDefaultUpdatePlan(
  club: readonly SzspEntry[],
  history: readonly SzspDefaultVersion[],
  current: SzspDefaultVersion,
  usage: ReadonlyMap<string, SzspCodeUsage>,
): SzspDefaultUpdatePlan {
  const clubCodes = new Set(club.map((item) => item.code))
  const target = szspIndex(current.entries)
  const published = (code: string) => history.flatMap((version) => version.entries.filter((item) => item.code === code))
  const plan: SzspDefaultUpdatePlan = {
    added: current.entries.filter((item) => !clubCodes.has(item.code)),
    changed: [],
    removed: [],
    kept: [],
  }
  const keep = (item: SzspEntry, changedByClub: boolean, hasSubtypes = false) => {
    plan.kept.push({
      entry: item,
      inCurrentDefault: target.has(item.code),
      changedByClub,
      usage: usage.get(item.code) ?? null,
      hasSubtypes,
    })
  }
  for (const item of club) {
    const versions = published(item.code)
    if (versions.length === 0) continue
    const unchanged = versions.some((version) => sameDefinition(version, item))
    const next = target.get(item.code)
    if (next) {
      if (sameDefinition(next, item)) continue
      if (unchanged) plan.changed.push({ from: item, to: next })
      else keep(item, true)
    } else if (unchanged && !usage.has(item.code)) {
      plan.removed.push(item)
    } else {
      keep(item, !unchanged)
    }
  }
  const removedCodes = new Set(plan.removed.map((item) => item.code))
  const orphaning = plan.removed.filter((type) =>
    club.some((item) => item.parentCode === type.code && !removedCodes.has(item.code)),
  )
  for (const type of orphaning) keep(type, false, true)
  plan.removed = plan.removed.filter((item) => !orphaning.includes(item))
  return plan
}

/** Whether the update would change anything; kept entries alone never offer it again. */
export function szspDefaultUpdateOffered(plan: SzspDefaultUpdatePlan): boolean {
  return plan.added.length + plan.changed.length + plan.removed.length > 0
}

/**
 * The pair a write stores (DD-SZ05): unchanged without either field; a submitted type sets the pair (its subtype from
 * the input, else none); a subtype alone changes only the subtype.
 */
export function nextSzspSelection(
  current: SzspSelection,
  input: { szspEventType?: string | null; szspEventSubtype?: string | null },
): SzspSelection {
  if (input.szspEventType !== undefined) {
    return { type: input.szspEventType, subtype: input.szspEventType ? (input.szspEventSubtype ?? null) : null }
  }
  if (input.szspEventSubtype !== undefined) return { type: current.type, subtype: input.szspEventSubtype }
  return current
}
