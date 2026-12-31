'use client'
// The frame of the `activities` member pages (`/club/calendar`, `/club/occurrences/[id]`; club spec DD-05, *UI
// architecture*; #32): the shared `MemberShell` of `@vereino/ui` with the member navigation, and the loading, error and
// "not linked" states of the member profile. The profile is read over HTTP (`GET /api/people/me`), so `activities`
// imports nothing of `people`; the navigation is the shared `memberNav` of `@vereino/ui` (E06-S19 #101).
import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { RecordConflictBanner } from '@open-mercato/ui/backend/conflicts'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { useLocale, useLocaleLocked, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ClubTimeZoneProvider,
  MemberShell,
  memberContextStore,
  memberNav,
  memberShellLabels,
  memberSwitchers,
  useMemberContext,
  useMemberNavFeatures,
  memberModuleItems,
  useMemberDestinations,
  MemberSkeleton,
  type MemberLinkProps,
  type MemberSkeletonShape,
  VocabularyScope,
  clubVocabularyOf,
  personVocabularyOf,
  useVocabulary,
  Notice,
} from '@vereino/ui'
import { BACKEND_HREF, useClubProfile, type ClubProfile } from './club-client'

/**
 * The member's locale (DD-34: preferred → club default → request → en) through the platform's locale route, the same
 * effect `people`'s member frame runs — a member who opens a session from a notification link sees their language.
 */
function useMemberLocale(profile: ClubProfile | null) {
  const current = useLocale()
  const locked = useLocaleLocked()
  const router = useRouter()
  const requested = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (!profile || locked || profile.locale === current || requested.current === profile.locale) return
    requested.current = profile.locale
    void apiCall('/api/auth/locale', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ locale: profile.locale }),
    }).then((call) => {
      if (call.ok) router.refresh()
    })
  }, [profile, current, locked, router])
}

function MemberLink({ href, className, children, 'aria-current': ariaCurrent }: MemberLinkProps) {
  return (
    <Link href={href} className={className} aria-current={ariaCurrent}>
      {children}
    </Link>
  )
}

export function ActivitiesClubFrame({
  children,
  skeleton = 'rows',
}: {
  children: (profile: ClubProfile) => React.ReactNode
  /** The shape of the page's content while the profile loads (REQ-N15): `fields` on a form. */
  skeleton?: MemberSkeletonShape
}) {
  const t = useT()
  const pathname = usePathname()
  const query = useClubProfile()
  const profile = query.data?.status === 'ok' ? query.data.profile : null
  useMemberLocale(profile)

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape={skeleton} label={t('activities.club.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('activities.club.errors.profile')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('activities.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (query.data.status === 'not_linked') {
    body = (
      <Notice data-testid="club-not-linked">
        <div className="flex flex-col gap-3">
          <p className="max-w-prose">{t('activities.club.notLinked')}</p>
          <div>
            <Button asChild variant="outline" className="min-h-11">
              <Link href={BACKEND_HREF}>{t('activities.club.nav.backend')}</Link>
            </Button>
          </div>
        </div>
      </Notice>
    )
  } else {
    // The club zone of the profile decides "today" on the page (#231), e.g. the month the units page opens on.
    body = (
      <ClubTimeZoneProvider timeZone={query.data.profile.club.timezone}>
        {children(query.data.profile)}
      </ClubTimeZoneProvider>
    )
  }

  // The navigation and the switchers appear once the profile is loaded; a user linked to no person sees none of it.
  // The person's coach words on the context switcher (REQ-SV04) and the club's words on the pages (REQ-SV03; #1682).
  const vocabulary = useVocabulary(apiCall)
  const labels = memberShellLabels(t, 'activities.club.nav', personVocabularyOf(vocabulary, 'coach'))
  const [context, setContext] = useMemberContext(profile)
  // The same bar on every member page: one feature check per session, shared by the five frames (#258).
  const features = useMemberNavFeatures(apiCall)
  // Other modules' `/club` entries in More (#1700, D-067 PC-4).
  const moduleItems = memberModuleItems(useMemberDestinations(apiCall), t)
  const nav = profile
    ? memberNav({
        pathname,
        contexts: profile.contexts,
        labels,
        paymentsVisible: profile.paymentsVisible,
        dutiesEnabled: profile.dutiesEnabled,
        features,
        moduleItems,
      })
    : null
  const switchers = profile ? memberSwitchers(profile, context, setContext, labels) : []

  return (
    <MemberShell
      brand={{
        name: profile?.club.shortName ?? profile?.club.name ?? t('activities.club.title'),
        logoUrl: profile?.club.logoUrl ?? null,
        accent: profile?.club.accent ?? null,
      }}
      nav={nav}
      navLabel={labels.nav}
      signOutLabel={labels.signOut}
      onSignOut={memberContextStore.clear}
      switchers={switchers}
      // The member header's actions (the notification bell, #1665; the club switcher of linked accounts, #1139).
      headerAction={profile ? <InjectionSpot spotId="vereino:club:shell:header" context={{}} /> : null}
      // The guardian's children at the top of More, in the new look (#2163).
      people={profile ? { label: t('activities.club.nav.wards'), wards: profile.wards } : null}
      Link={MemberLink}
      banner={<RecordConflictBanner />}
    >
      <VocabularyScope vocabulary={clubVocabularyOf(vocabulary)}>{body}</VocabularyScope>
    </MemberShell>
  )
}
