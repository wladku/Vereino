// The push allow-list with its registration seam (#1700, D-067 PC-3). The built-in entries are `PUSH_ALLOW_LIST`
// (`lib/categories.ts`); any module may add a notification type from its `di.ts` by registering a
// `RegisteredAllowListEntry` under `pushAllowListToken(type)` (`web_push.allowList.<type>`) — with
// `registerPushAllowListEntry`, which checks it at once, or with a plain `asValue`, so a module need not import
// `web_push`. The entry chooses one of the closed categories, its template text lives in the module's own catalogue
// (`<template.key>.title` / `.body`), and it names the closed list of variables the text may read. The outbox checks a
// registered entry again before every use and never pushes a type whose entry is invalid (fail closed); a built-in
// type can never be registered over.
import { asValue, type AwilixContainer } from 'awilix'
import {
  allowListEntry,
  pushAllowListToken,
  registeredAllowListEntry,
  registeredEntryProblem,
  type AllowListEntry,
  type RegisteredAllowListEntry,
} from '../lib/categories'

/** Registers an allow-list entry in a module's `di.ts`; throws on an invalid entry so the mistake shows at boot. */
export function registerPushAllowListEntry(container: AwilixContainer, entry: RegisteredAllowListEntry): void {
  const problem = registeredEntryProblem(entry)
  if (problem) throw new Error(`[internal] push allow-list entry ${String(entry?.type)}: ${problem}`)
  container.register({ [pushAllowListToken(entry.type)]: asValue(entry) })
}

/** The allow-list entry of a notification type: built-in first, else a valid registered one, else null (not pushed). */
export function resolveAllowListEntry(container: AwilixContainer, type: string): AllowListEntry | null {
  const builtIn = allowListEntry(type)
  if (builtIn) return builtIn
  const token = pushAllowListToken(type)
  if (!container.hasRegistration(token)) return null
  const registered: unknown = container.resolve(token)
  if (registeredEntryProblem(registered)) return null
  const entry = registered as RegisteredAllowListEntry
  return entry.type === type ? registeredAllowListEntry(entry) : null
}
