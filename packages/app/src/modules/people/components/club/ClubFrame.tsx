'use client'
// The frame of the `/club` member pages (club spec DD-05, *UI architecture*; #27): the club's short name (club content
// in the club's language), the member navigation, and the loading, error and "not linked" states. A signed-in user
// linked to no person sees only the notice and the way to the admin panel — never anyone's data. Once the profile is
// loaded, the interface locale follows the member's (DD-34: preferred → club default → request → en) through the
// platform's own locale route. The markup is the shared `MemberShell` of `@vereino/ui` (foundation II P-23) with the
// shared navigation `memberNav` and the role-context and ward switchers (E06-S19 #101); this file feeds it the router's
// link, the translated labels and the profile. Other modules' `/club` entries (#1700, D-067 PC-4,
// `GET /api/people/member-destinations`) are listed in More; a signed-in user linked to no person who may open at least
// one of them gets the frame with Today and those entries (and the page's `unlinked` content, if it has one) instead of
// the "not linked" notice.
import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { RecordConflictBanner } from '@open-mercato/ui/backend/conflicts'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useLocaleLocked, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  MemberShell,
  MemberSkeleton,
  memberContextStore,
  memberNav,
  memberShellLabels,
  memberSwitchers,
  useMemberContext,
  useMemberNavFeatures,
  memberModuleItems,
  useMemberDestinations,
  type MemberLinkProps,
  type MemberSkeletonShape,
  VocabularyScope,
  clubVocabularyOf,
  personVocabularyOf,
  useVocabulary,
  Notice,
} from '@vereino/ui'
import { BACKEND_HREF, useMemberProfile, type MemberProfile } from './member-client'

/** Writes the member's locale into the platform's `locale` cookie once per change, then re-renders the page. */
function useMemberLocale(profile: MemberProfile | null) {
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

/** `next/link` under the shell's link contract (the shell knows no router). */
function MemberLink({ href, className, children, 'aria-current': ariaCurrent }: MemberLinkProps) {
  return (
    <Link href={href} className={className} aria-current={ariaCurrent}>
      {children}
    </Link>
  )
}

export function ClubFrame({
  children,
  skeleton = 'rows',
  unlinked,
}: {
  children: (profile: MemberProfile) => React.ReactNode
  /** The content for a user linked to no person who may open a module's entry (#1700); else the "not linked" notice. */
  unlinked?: () => React.ReactNode
  /** The shape of the page's content while the profile loads (REQ-N15): `tiles` on Today, `fields` on a form. */
  skeleton?: MemberSkeletonShape
}) {
  const t = useT()
  const pathname = usePathname()
  const query = useMemberProfile()
  const profile = query.data?.status === 'ok' ? query.data.profile : null
  useMemberLocale(profile)
  const destinations = useMemberDestinations(apiCall)
  const moduleItems = memberModuleItems(destinations, t)
  const notLinked = query.data?.status === 'not_linked'
  // A user linked to no person with a module's entry gets the frame with it (#1700).
  const moduleOnly = notLinked && moduleItems.length > 0

  let body: React.ReactNode
  if ((!query.data && query.isFetching) || (notLinked && destinations === null)) {
    // The first load and a retry after an error both show the loading state.
    body = <MemberSkeleton shape={skeleton} label={t('people.club.loading')} data-testid="club-loading" />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('people.club.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('people.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (query.data.status === 'not_linked' && moduleOnly && unlinked) {
    body = unlinked()
  } else if (query.data.status === 'not_linked') {
    body = (
      <Notice data-testid="club-not-linked">
        <div className="flex flex-col gap-3">
          <p className="max-w-prose">{t('people.club.notLinked.message')}</p>
          <div>
            <Button asChild variant="outline" className="min-h-11">
              <Link href={BACKEND_HREF}>{t('people.club.notLinked.backend')}</Link>
            </Button>
          </div>
        </div>
      </Notice>
    )
  } else {
    body = children(query.data.profile)
  }

  // The navigation and the switchers appear once the profile is loaded; a user linked to no person sees none of it.
  // The person's coach words on the context switcher (REQ-SV04) and the club's words on the pages (REQ-SV03; #1682).
  const vocabulary = useVocabulary(apiCall)
  const labels = memberShellLabels(t, 'people.club.nav', personVocabularyOf(vocabulary, 'coach'))
  const [context, setContext] = useMemberContext(profile)
  // The same bar on every member page: one feature check per session, shared by the five frames (#258).
  const features = useMemberNavFeatures(apiCall)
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
    : moduleOnly
      ? memberNav({ pathname, contexts: [], labels, features: null, linked: false, moduleItems })
      : null
  const switchers = profile ? memberSwitchers(profile, context, setContext, labels) : []

  return (
    <MemberShell
      brand={{
        name: profile?.club.shortName ?? profile?.club.name ?? t('people.club.title'),
        logoUrl: profile?.club.logoUrl,
        accent: profile?.club.accent ?? null,
      }}
      nav={nav}
      navLabel={labels.nav}
      signOutLabel={labels.signOut}
      onSignOut={memberContextStore.clear}
      switchers={switchers}
      // The member header's actions: the notification bell of `communication` (#1665) and the club switcher of
      // `account_links` (guardian account spec J-GA02, #1139), which renders nothing for a single club.
      headerAction={profile ? <InjectionSpot spotId="vereino:club:shell:header" context={{}} /> : null}
      // The guardian's children at the top of More, in the new look (#2163).
      people={profile ? { label: t('people.club.nav.wards'), wards: profile.wards } : null}
      Link={MemberLink}
      banner={<RecordConflictBanner />}
    >
      <VocabularyScope vocabulary={clubVocabularyOf(vocabulary)}>{body}</VocabularyScope>
    </MemberShell>
  )
}
