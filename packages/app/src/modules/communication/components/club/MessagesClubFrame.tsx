'use client'
// The frame of the `communication` member pages (`/club/messages`, `/club/messages/[threadId]`; club spec DD-05, *UI
// architecture*; foundation III REQ-M10): the shared `MemberShell` of `@vereino/ui` with the member navigation and
// the loading, error and "not linked" states of the member profile. The profile is read over HTTP
// (`GET /api/people/me`, the query key `people`'s pages use), so `communication` imports nothing of `people`.
import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { RecordConflictBanner } from '@open-mercato/ui/backend/conflicts'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { useLocale, useLocaleLocked, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  BACKEND_HREF,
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

export type MessagesProfile = {
  person: { id: string; firstName: string; lastName: string }
  /** The active wards of a guardian (the inbox's ward filter, M-06); empty for anyone else. */
  wards: { personId: string; firstName: string; lastName: string }[]
  contexts: string[]
  locale: string
  club: {
    shortName: string | null
    /** The club's full name: the member header shows it when there is no short name (#1152). */
    name?: string | null
    logoUrl: string | null
    accent?: { color: string; foreground: '#000000' | '#ffffff' } | null
  }
  /** Whether the person holds `payments.view_own` and is an adult (payments R10): the Payments tab (#258). */
  paymentsVisible: boolean
  /** The club has volunteer duties on: the member bar lists Duties behind More only then (#1181). */
  dutiesEnabled?: boolean
  /** An active participant membership today: with the wards, the member side of the acting context (spec N). */
  isParticipant?: boolean
}

type ProfileLoad = { status: 'ok'; profile: MessagesProfile } | { status: 'not_linked' }

class ProfileLoadError extends Error {}

/** The query key of `people`'s member pages: the same cache entry, the same `{ status, profile }` shape. */
const MEMBER_PROFILE_QUERY_KEY = ['people-me'] as const

function useMemberProfile() {
  return useQuery({
    queryKey: MEMBER_PROFILE_QUERY_KEY,
    queryFn: async (): Promise<ProfileLoad> => {
      const call = await apiCall<MessagesProfile>('/api/people/me')
      if (call.status === 404) return { status: 'not_linked' }
      if (!call.ok || !call.result) throw new ProfileLoadError(String(call.status))
      return { status: 'ok', profile: call.result }
    },
  })
}

/** The member's locale (DD-34) through the platform's locale route, as `people`'s member frame does. */
function useMemberLocale(profile: MessagesProfile | null) {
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

export function MessagesClubFrame({
  children,
  skeleton = 'rows',
}: {
  children: (profile: MessagesProfile) => React.ReactNode
  /** The shape of the page's content while the profile loads (REQ-N15): `fields` on a form. */
  skeleton?: MemberSkeletonShape
}) {
  const t = useT()
  const pathname = usePathname()
  const query = useMemberProfile()
  const profile = query.data?.status === 'ok' ? query.data.profile : null
  useMemberLocale(profile)

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape={skeleton} label={t('communication.club.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('communication.club.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('communication.actions.retry')}
          </Button>
        }
      />
    )
  } else if (query.data.status === 'not_linked') {
    body = (
      <Notice data-testid="club-not-linked">
        <div className="flex flex-col gap-3">
          <p className="max-w-prose">{t('communication.club.notLinked')}</p>
          <div>
            <Button asChild variant="outline" className="min-h-11">
              <Link href={BACKEND_HREF}>{t('communication.club.nav.backend')}</Link>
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
  const labels = memberShellLabels(t, 'communication.club.nav', personVocabularyOf(vocabulary, 'coach'))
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
        name: profile?.club.shortName ?? profile?.club.name ?? t('communication.club.title'),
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
      people={profile ? { label: t('communication.club.nav.wards'), wards: profile.wards } : null}
      Link={MemberLink}
      banner={<RecordConflictBanner />}
    >
      <VocabularyScope vocabulary={clubVocabularyOf(vocabulary)}>{body}</VocabularyScope>
    </MemberShell>
  )
}
