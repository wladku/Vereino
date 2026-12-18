'use client'
// The frame of `/club/all` (guardian account spec J-GA04, *UI and Interaction Contracts*; #1141): the shared
// `MemberShell` of `@vereino/ui` with the member navigation, the club switcher on the header spot (as `people`'s Today
// shows it), and the loading, error and "not linked" states of the member profile — the frame every module's member
// pages use. The profile is read over HTTP (`GET /api/people/me`, the query key `people`'s pages use), so
// `account_links` imports nothing of `people`.
import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useLocale, useLocaleLocked, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  BACKEND_HREF,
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
  VocabularyScope,
  clubVocabularyOf,
  personVocabularyOf,
  useVocabulary,
} from '@vereino/ui'

export type MemberProfile = {
  person: { id: string; firstName: string; lastName: string }
  wards: { personId: string; firstName: string; lastName: string }[]
  contexts: string[]
  locale: string
  club: {
    shortName: string | null
    name?: string | null
    logoUrl: string | null
    accent: { color: string; foreground: '#000000' | '#ffffff' } | null
  }
  paymentsVisible: boolean
  /** The club has volunteer duties on: the member bar lists Duties behind More only then (#1181). */
  dutiesEnabled?: boolean
}

type ProfileLoad = { status: 'ok'; profile: MemberProfile } | { status: 'not_linked' }

/** The query key of `people`'s member pages: the same cache entry, the same `{ status, profile }` shape. */
const MEMBER_PROFILE_QUERY_KEY = ['people-me'] as const

function useMemberProfile() {
  return useQuery({
    queryKey: MEMBER_PROFILE_QUERY_KEY,
    queryFn: async (): Promise<ProfileLoad> => {
      const call = await apiCall<MemberProfile>('/api/people/me')
      if (call.status === 404) return { status: 'not_linked' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', profile: call.result }
    },
  })
}

/** The member's locale (DD-34) through the platform's locale route, the same effect the other member frames run. */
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

function MemberLink({ href, className, children, 'aria-current': ariaCurrent }: MemberLinkProps) {
  return (
    <Link href={href} className={className} aria-current={ariaCurrent}>
      {children}
    </Link>
  )
}

export function AllClubsFrame({ children }: { children: React.ReactNode }) {
  const t = useT()
  const pathname = usePathname()
  const query = useMemberProfile()
  const profile = query.data?.status === 'ok' ? query.data.profile : null
  useMemberLocale(profile)

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('account_links.club.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('account_links.club.errors.profile')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('account_links.club.retry')}
          </Button>
        }
      />
    )
  } else if (query.data.status === 'not_linked') {
    body = (
      <Alert style="light" status="warning" data-testid="club-not-linked">
        <div className="flex flex-col gap-3">
          <p className="max-w-prose">{t('account_links.club.notLinked')}</p>
          <div>
            <Button asChild variant="outline" className="min-h-11">
              <Link href={BACKEND_HREF}>{t('account_links.club.nav.backend')}</Link>
            </Button>
          </div>
        </div>
      </Alert>
    )
  } else {
    body = children
  }

  // The person's coach words on the context switcher (REQ-SV04) and the club's words on the pages (REQ-SV03; #1682).
  const vocabulary = useVocabulary(apiCall)
  const labels = memberShellLabels(t, 'account_links.club.nav', personVocabularyOf(vocabulary, 'coach'))
  const [context, setContext] = useMemberContext(profile)
  // The same bar on every member page: one feature check per session, shared by the member frames (#258).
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
        name: profile?.club.shortName ?? profile?.club.name ?? t('account_links.all.title'),
        logoUrl: profile?.club.logoUrl ?? null,
        accent: profile?.club.accent ?? null,
      }}
      nav={nav}
      navLabel={labels.nav}
      signOutLabel={labels.signOut}
      onSignOut={memberContextStore.clear}
      switchers={switchers}
      Link={MemberLink}
      headerAction={profile ? <InjectionSpot spotId="vereino:club:shell:header" context={{}} /> : null}
    >
      <VocabularyScope vocabulary={clubVocabularyOf(vocabulary)}>{body}</VocabularyScope>
    </MemberShell>
  )
}
