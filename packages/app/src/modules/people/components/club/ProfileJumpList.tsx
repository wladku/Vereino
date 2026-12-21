'use client'
// The jump list under the title of `/club/profile` on a phone (#1468): the page runs to six phone screens, so a short
// row of anchors (Details · Consents · Wards · Notifications · Calendar · Account) links to its parts. Each link is at least
// 44 px high and targets a section that carries `scroll-mt-4`, so its heading lands in view. "Consents" and "Wards"
// follow the profile (a guardian's consents in the form, otherwise the adult's own); "Notifications" belongs to
// `web_push`'s section on the `vereino:club:profile:sections` spot, which renders nothing for an account without
// push, so its link shows only while that section is on the page; "Calendar" likewise follows `activities`' calendar
// feed section (#1827). From `sm` up the list is hidden.
import * as React from 'react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import type { MemberProfile } from './member-client'

/** The ids of the profile's sections the jump list links to. */
export const PROFILE_SECTION_IDS = {
  details: 'club-profile-section-details',
  guardianConsents: 'club-profile-section-consents',
  ownConsents: 'club-profile-section-own-consents',
  wards: 'club-profile-section-wards',
  notifications: 'club-profile-section-push',
  /** `activities`' "Calendar on your phone" on the same spot (calendar subscription feed spec, #1827). */
  calendar: 'club-profile-section-calendar-feed',
  account: 'club-profile-section-password',
} as const

/** True while an element with `id` is on the page; follows sections that other modules mount later. */
function useElementPresent(id: string): boolean {
  const [present, setPresent] = React.useState(false)
  React.useEffect(() => {
    const check = () => {
      setPresent(document.getElementById(id) !== null)
    }
    check()
    const observer = new MutationObserver(check)
    observer.observe(document.body, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
    }
  }, [id])
  return present
}

export function ProfileJumpList({ profile }: { profile: MemberProfile }) {
  const t = useT()
  const hasNotifications = useElementPresent(PROFILE_SECTION_IDS.notifications)
  const hasCalendar = useElementPresent(PROFILE_SECTION_IDS.calendar)
  const consentsTarget =
    profile.wards.length > 0
      ? PROFILE_SECTION_IDS.guardianConsents
      : profile.ownConsents
        ? PROFILE_SECTION_IDS.ownConsents
        : null
  const links: Array<{ key: string; target: string }> = [
    { key: 'details', target: PROFILE_SECTION_IDS.details },
    ...(consentsTarget ? [{ key: 'consents', target: consentsTarget }] : []),
    ...(profile.wards.length > 0 ? [{ key: 'wards', target: PROFILE_SECTION_IDS.wards }] : []),
    ...(hasNotifications ? [{ key: 'notifications', target: PROFILE_SECTION_IDS.notifications }] : []),
    ...(hasCalendar ? [{ key: 'calendar', target: PROFILE_SECTION_IDS.calendar }] : []),
    { key: 'account', target: PROFILE_SECTION_IDS.account },
  ]
  return (
    <nav aria-label={t('people.club.profile.jump.label')} className="sm:hidden" data-testid="club-profile-jump">
      <ul className="flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.key}>
            <a
              href={`#${link.target}`}
              className="bg-card text-primary focus-visible:ring-ring inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-medium underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:outline-none"
              data-testid={`club-profile-jump-${link.key}`}
            >
              {t(`people.club.profile.jump.${link.key}`)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
