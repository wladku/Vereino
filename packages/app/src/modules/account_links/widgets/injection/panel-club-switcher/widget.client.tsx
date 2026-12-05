'use client'
// The club switcher in the admin panel's top bar (spot `backend:topbar:actions`; E39-S07, #1148). Renders nothing for
// a single-club user, without `account_links.use`, or while account links are off (`ClubSwitcher` checks the feature
// before its first read). The spot passes no context the switcher needs.
import { ClubSwitcher } from '../../../components/club/ClubSwitcher'

export default function PanelClubSwitcherWidget() {
  return <ClubSwitcher variant="panel" />
}
