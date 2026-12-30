// The match call-up's API (match call-up spec phase 1, #1927): the squad read and send of a session.
import type { APIRequestContext } from '@playwright/test'
import { call } from './club'

export type SquadBody = {
  squad: { personIds: string[]; sentAt: string; sentBy: { name: string | null }; updatedAt: string } | null
  allowed: boolean
  closed: boolean
  /** The group's last sent squad before the session, to copy (#2057). */
  lastSquad: { occurrenceId: string; startAt: string; personIds: string[]; leftOut: number } | null
  code?: string
  personIds?: string[]
  field?: string
}

export function squadUrl(occurrenceId: string): string {
  return `/api/activities/occurrences/${occurrenceId}/squad`
}

export function getSquad(request: APIRequestContext, token: string, occurrenceId: string) {
  return call<SquadBody>(request, 'GET', squadUrl(occurrenceId), token)
}

export function putSquad(
  request: APIRequestContext,
  token: string,
  occurrenceId: string,
  personIds: string[],
  updatedAt: string | null,
) {
  return call<SquadBody>(request, 'PUT', squadUrl(occurrenceId), token, { data: { personIds, updatedAt } })
}
