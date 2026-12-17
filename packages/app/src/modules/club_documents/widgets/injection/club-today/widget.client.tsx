'use client'
// The documents card on `people`'s Today page (spot `vereino:club:today:sections`; participation declarations spec
// REQ-PD03, #1697). The card checks the feature itself before its first read.
import * as React from 'react'
import { TodayDocumentsCard } from '../../../components/member/TodayDocumentsCard'

export default function ClubTodayDocumentsWidget() {
  return <TodayDocumentsCard />
}
