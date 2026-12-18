// The `/club` menu entries other modules declare (#1700, D-067 PC-4): one `GET /api/people/member-destinations` per
// page load, shared by every member frame like the nav features, so every frame lists the same module entries in More.
// The snapshot is `null` until the first answer; a failed read answers an empty list (the bar shows the fixed entries
// only, no error) and the next frame that mounts asks again. Authorization stays on the routes: the answer only decides
// which entries to show.
import * as React from 'react'
import { OWN_FORBIDDEN_HEADERS } from '#src/admin/forbidden-read'
import type { MemberApiCall } from '#src/member/member-nav-features'
import type { MemberModuleItem } from '#src/member/member-nav'

export const MEMBER_DESTINATIONS_API = '/api/people/member-destinations'

/** One entry as the route returns it; `labelKey` is in the declaring module's catalogue. */
export type MemberDestinationEntry = { id: string; href: string; labelKey: string }

function isEntry(value: unknown): value is MemberDestinationEntry {
  if (value === null || typeof value !== 'object') return false
  const { id, href, labelKey } = value as Record<string, unknown>
  return typeof id === 'string' && typeof href === 'string' && href.startsWith('/club/') && typeof labelKey === 'string'
}

/** The entries of a route answer; a malformed answer or entry is dropped. */
export function parseMemberDestinations(result: unknown): MemberDestinationEntry[] {
  const items = (result as { items?: unknown } | null | undefined)?.items
  return Array.isArray(items) ? items.filter(isEntry) : []
}

/** The entries as `memberNav`'s `moduleItems`, labelled in the reader's language. */
export function memberModuleItems(
  entries: readonly MemberDestinationEntry[] | null,
  t: (key: string) => string,
): MemberModuleItem[] {
  return (entries ?? []).map((entry) => ({ href: entry.href, label: t(entry.labelKey) }))
}

export type MemberDestinationsStore = {
  /** The entries, or `null` until the first answer. A stable reference between changes. */
  snapshot: () => readonly MemberDestinationEntry[] | null
  subscribe: (listener: () => void) => () => void
  /** Starts a read unless one is running or an answer is cached. */
  load: () => void
}

export function createMemberDestinationsStore(read: () => Promise<MemberDestinationEntry[]>): MemberDestinationsStore {
  const listeners = new Set<() => void>()
  let entries: readonly MemberDestinationEntry[] | null = null
  let cached = false
  let running = false

  const settle = (value: readonly MemberDestinationEntry[], ok: boolean) => {
    running = false
    cached = ok
    entries = value
    for (const listener of listeners) listener()
  }

  return {
    snapshot: () => entries,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    load: () => {
      if (running || cached) return
      running = true
      void Promise.resolve()
        .then(read)
        .then(
          (value) => {
            settle(value, true)
          },
          () => {
            settle([], false)
          },
        )
    },
  }
}

/** The read over the `people` route; a refused answer is an empty list. */
export function memberDestinationsOver(call: MemberApiCall): () => Promise<MemberDestinationEntry[]> {
  return async () => {
    // A refusal (the club access state of a lapsed club, #1727) is handled here: no platform "Access denied" flash.
    const answer = await call(MEMBER_DESTINATIONS_API, { method: 'GET', headers: { ...OWN_FORBIDDEN_HEADERS } })
    return answer.ok ? parseMemberDestinations(answer.result) : []
  }
}

// One store per browser session (a full page load); on the server it is never loaded (no effects).
let sharedStore: MemberDestinationsStore | null = null

export function sharedMemberDestinationsStore(call: MemberApiCall): MemberDestinationsStore {
  sharedStore ??= createMemberDestinationsStore(memberDestinationsOver(call))
  return sharedStore
}

const serverSnapshot = () => null

/** The `useEffect` callback: loads the entries on mount. */
export function memberDestinationsEffect(store: MemberDestinationsStore): () => void {
  return () => {
    store.load()
  }
}

/** The module entries the user may see; `null` until the first answer. */
export function useMemberDestinations(
  call: MemberApiCall,
  store: MemberDestinationsStore = sharedMemberDestinationsStore(call),
): readonly MemberDestinationEntry[] | null {
  React.useEffect(memberDestinationsEffect(store), [store])
  return React.useSyncExternalStore(store.subscribe, store.snapshot, serverSnapshot)
}
