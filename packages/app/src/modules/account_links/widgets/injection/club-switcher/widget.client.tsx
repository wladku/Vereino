'use client'
// The club switcher on `people`'s member header (spot `vereino:club:shell:header`; guardian account spec J-GA02;
// #1139). Renders nothing for a single-club user, without `account_links.use`, or while account links are off. The
// spot passes no context the switcher needs.
import { ClubSwitcher } from '../../../components/club/ClubSwitcher'

export default function ClubSwitcherWidget() {
  return <ClubSwitcher />
}
