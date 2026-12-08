'use client'
// `/club/facility/rentals/series/[id]` — a season series on the facility attendant's phone (season rentals spec REQ-SR03,
// REQ-SR04, the D-029 row of *UI and Interaction Contracts*; owner decision on #1313): the member frame and the panel's
// `RentalSeriesRecord` in its `phone` variant (the pattern, the renter and contact, the dates and "Cancel from date";
// no billing details). The series routes decide: a series outside the caller's places answers 403.
import * as React from 'react'
import { RentalSeriesRecord } from '../RentalSeriesRecord'
import { FacilitiesClubFrame } from '../club-places/FacilitiesClubFrame'

export function ClubSeriesPage({ id }: { id: string }) {
  return <FacilitiesClubFrame>{() => <RentalSeriesRecord id={id} variant="phone" />}</FacilitiesClubFrame>
}
