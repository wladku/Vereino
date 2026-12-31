'use client'
// A guardian's child marker on the member pages of `activities` (new app style spec REQ-VS04, AC-VS04, phase 2;
// #2163): the child's initial on the child's colour, the slot from the guardian's ward list (`personMarkerIndex`, the
// member profile's ward order), so a child keeps one colour on Today, the calendar and the session page. A coach view
// shows no child colours, so only guardian rows use these. With the switch `off` nothing renders (`refresh:` classes):
// the pages already name the child in text.
import * as React from 'react'
import { personMarkerIndex } from '@vereino/core'
import { PersonMarker } from '@vereino/ui'

/** The marker circle alone, before a name the row already shows (decorative). */
export function WardMarkerCircle({
  wardIds,
  personId,
  name,
  size = 'sm',
}: {
  wardIds: readonly string[]
  personId: string
  name: string
  size?: 'sm' | 'md'
}) {
  return (
    <span className="refresh:inline-flex hidden shrink-0" data-testid="ward-marker" data-person-id={personId}>
      <PersonMarker name={name} index={personMarkerIndex(wardIds, personId)} showName={false} size={size} />
    </span>
  )
}

/** One marker with its name per child, for a row whose text names the children only in the old look. */
export function WardMarkers({
  wardIds,
  persons,
}: {
  wardIds: readonly string[]
  persons: readonly { personId: string; firstName: string }[]
}) {
  if (persons.length === 0) return null
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="ward-markers">
      {persons.map((person) => (
        <span key={person.personId} data-testid="ward-marker" data-person-id={person.personId}>
          <PersonMarker
            name={person.firstName}
            index={personMarkerIndex(wardIds, person.personId)}
            size="sm"
            className="text-sm font-medium"
          />
        </span>
      ))}
    </span>
  )
}
