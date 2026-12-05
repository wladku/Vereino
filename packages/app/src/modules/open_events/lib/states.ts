// The life cycle of an entry (open tournaments spec *Domain Vocabulary* → State, DD-OE08; #1112): `unconfirmed` until
// the entrant confirms the e-mail, then `new` (or `waiting` for a full category, Q-OE05), `waiting`, `accepted` (open
// until the event ends) and the closed states `rejected`, `withdrawn` and `cancelled`. Pure and client-safe: the commands
// ask `assertTransition` with this table.
import { defineTransitions } from '@vereino/core'

export const ENTRY_STATES = ['unconfirmed', 'new', 'waiting', 'accepted', 'rejected', 'withdrawn', 'cancelled'] as const

export type EntryState = (typeof ENTRY_STATES)[number]

export const ENTRY_KINDS = ['team', 'individual'] as const

export type EntryKind = (typeof ENTRY_KINDS)[number]

export const ENTRY_SOURCES = ['form', 'organiser'] as const

export type EntrySource = (typeof ENTRY_SOURCES)[number]

/** BR-OE3: the states the duplicate rule counts — an open or accepted entry. */
export const LIVE_STATES = ['unconfirmed', 'new', 'waiting', 'accepted'] as const satisfies readonly EntryState[]

/** The organiser decides an entry in these states (REQ-OE07). */
export const DECIDABLE_STATES = ['new', 'waiting'] as const satisfies readonly EntryState[]

/** The entrant may withdraw an entry in these states, while the event has not started (BR-OE8). */
export const WITHDRAWABLE_STATES = ['new', 'waiting', 'accepted'] as const satisfies readonly EntryState[]

/** Closed states: kept until 30 days after the event ends (R28). */
export const CLOSED_STATES = ['rejected', 'withdrawn', 'cancelled'] as const satisfies readonly EntryState[]

export const entryTransitions = defineTransitions({
  states: ENTRY_STATES,
  entry: ['unconfirmed', 'accepted'],
  transitions: [
    ['unconfirmed', 'new'],
    ['unconfirmed', 'waiting'],
    ['new', 'accepted'],
    ['new', 'waiting'],
    ['new', 'rejected'],
    ['new', 'withdrawn'],
    ['new', 'cancelled'],
    ['waiting', 'accepted'],
    ['waiting', 'new'],
    ['waiting', 'rejected'],
    ['waiting', 'withdrawn'],
    ['waiting', 'cancelled'],
    ['accepted', 'withdrawn'],
    ['accepted', 'cancelled'],
  ],
  terminal: ['rejected', 'withdrawn', 'cancelled'],
})

const includes = (list: readonly string[], state: string): boolean => list.includes(state)

export function isLiveState(state: string): boolean {
  return includes(LIVE_STATES, state)
}

export function isDecidableState(state: string): boolean {
  return includes(DECIDABLE_STATES, state)
}

export function isWithdrawableState(state: string): boolean {
  return includes(WITHDRAWABLE_STATES, state)
}

export function isClosedState(state: string): boolean {
  return includes(CLOSED_STATES, state)
}

export const ENTRY_TABS = ['new', 'waiting', 'accepted', 'closed'] as const

export type EntryTab = (typeof ENTRY_TABS)[number]

/** The states each tab of M-OE3 lists. */
export function tabStates(tab: EntryTab): EntryState[] {
  if (tab === 'closed') return [...CLOSED_STATES]
  return [tab]
}

/** The tab an entry shows in; null while unconfirmed (the organiser never sees it). */
export function tabOf(state: string): EntryTab | null {
  if (state === 'unconfirmed') return null
  if (state === 'new' || state === 'waiting' || state === 'accepted') return state
  return 'closed'
}
