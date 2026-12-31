// The frame of the member pages (club spec DD-05 *UI architecture*; foundation II P-23; README 3.1; E06-S19 #101): the
// club's brand and the header switchers (role context, ward), the page body, and the bottom bar Today · Calendar ·
// Messages · [fourth tab] · More, where More opens Profile, the member destinations the person may open, the admin
// panel for staff, Install while the browser offers it (D-045, #873) and Sign out (`memberNav`, #258). Framework-free:
// the router's link component, the navigation (`memberNav`) and every string come in through props. More is a native
// disclosure (`<details>`), so the shell holds no state; sign-out posts to the installed `auth` logout route, which
// ends the session and redirects to `/login`; a page restored from the back-forward cache reloads, so Back after
// sign-out never shows the previous member's page. Every bar target is at least 48 × 48 px.
import * as React from 'react'
import { CalendarDays, Download, House, LogOut, MapPin, Menu, MessageSquare, Wallet } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { accentIndicatorColors, type ClubAccent } from '@vereino/core'
import { ClubHeader } from '#tsx/member/club-header'
import { MemberInstallLabelContext, promptInstall, useInstallAvailable } from '#src/member/install-prompt'
import { reloadOnBackForwardRestore } from '#src/member/member-context'
import { SIGN_OUT_ACTION, type MemberNav, type MemberTabIcon } from '#src/member/member-nav'
import { signOutSubmitHandler } from '#src/member/sign-out-hooks'
import { clubAccentStyle } from '#src/theme/club-accent-style'

export type MemberLinkProps = {
  href: string
  className?: string
  children: React.ReactNode
  'aria-current'?: 'page'
}

/** A header select: the role context or the ward. */
export type MemberSwitcher = {
  id: string
  label: string
  value: string
  options: { value: string; label: string }[]
  onChange: (value: string) => void
}

export type MemberShellProps = {
  /** The club's name, logo and colour (#486; null or absent: the theme's primary pair). */
  brand: { name: string; logoUrl?: string | null; accent?: ClubAccent | null }
  /** `null` until the profile is loaded: a user linked to no person sees no navigation. */
  nav: MemberNav | null
  navLabel: string
  signOutLabel: string
  /** Runs right before the sign-out form posts (the frames clear the member context here). */
  onSignOut?: () => void
  switchers?: MemberSwitcher[]
  /** An action at the end of the club's header bar (the club switcher of linked accounts, #1139). */
  headerAction?: React.ReactNode
  Link: React.ComponentType<MemberLinkProps>
  banner?: React.ReactNode
  children: React.ReactNode
}

const ICONS: Record<MemberTabIcon, React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>> = {
  today: House,
  calendar: CalendarDays,
  messages: MessageSquare,
  payments: Wallet,
  facilities: MapPin,
  more: Menu,
}

// In the new look (DD-VS06) the labels are 13 px, the current tab's label is `--foreground` at weight 700 (never the
// club colour) and a 4 px indicator in the club colour (or `--foreground` below 3:1) marks it from the top edge.
const TAB_CLASS =
  'focus-visible:focus-indicator relative flex min-h-14 min-w-12 flex-1 cursor-pointer list-none flex-col items-center justify-center gap-1 rounded-md px-1 text-xs outline-none refresh:text-tab [&::-webkit-details-marker]:hidden'
const TAB_CURRENT_CLASS = `${TAB_CLASS} text-primary font-semibold refresh:text-foreground refresh:font-bold`
const TAB_IDLE_CLASS = `${TAB_CLASS} text-muted-foreground hover:text-foreground`
const MAIN_CLASS = 'mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6'
// The fixed bottom bar must not cover the end of the page.
const MAIN_WITH_BAR_CLASS = `${MAIN_CLASS} pb-28`
const MORE_ITEM_CLASS =
  'hover:bg-accent focus-visible:focus-indicator flex min-h-12 w-full items-center gap-2 rounded-md px-3 text-sm outline-none'

function TabContent({ icon, label, current }: { icon: MemberTabIcon; label: string; current: boolean }) {
  const Icon = ICONS[icon]
  return (
    <>
      {current ? (
        <span
          aria-hidden="true"
          className="bg-club-indicator absolute inset-x-3 top-0 hidden h-1 rounded-b-sm refresh:block"
          data-testid="club-tab-indicator"
        />
      ) : null}
      <Icon className="size-5" aria-hidden />
      <span>{label}</span>
    </>
  )
}

// On a phone the label sits on the select's row ("Show: [Everyone ▾]"), so the header is the club bar and one 44 px
// row (#1467); from `sm` up the label stands above a 224 px select, as before.
function Switcher({ switcher }: { switcher: MemberSwitcher }) {
  return (
    <div
      className="flex min-w-0 flex-1 items-center gap-2 sm:flex-none sm:flex-col sm:items-stretch sm:gap-1"
      data-testid={`club-switcher-${switcher.id}`}
    >
      <label htmlFor={`club-switcher-${switcher.id}`} className="text-muted-foreground shrink-0 text-xs font-medium">
        {switcher.label}
      </label>
      <Select value={switcher.value} onValueChange={switcher.onChange}>
        <SelectTrigger id={`club-switcher-${switcher.id}`} className="h-11 min-h-11 w-full min-w-0 sm:w-56">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {switcher.options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

/**
 * "Install" in More (D-045, #873): shown while the browser offers installation (Chrome, Edge) and the app provides the
 * label; it opens the browser's own install dialog.
 */
function InstallItem() {
  const label = React.useContext(MemberInstallLabelContext)
  const available = useInstallAvailable()
  if (!label || !available) return null
  return (
    <button type="button" className={MORE_ITEM_CLASS} data-testid="club-install" onClick={promptInstall}>
      <Download className="size-4" aria-hidden />
      <span>{label}</span>
    </button>
  )
}

function BottomBar({
  nav,
  navLabel,
  signOutLabel,
  onSignOut,
  Link,
}: {
  nav: MemberNav
  navLabel: string
  signOutLabel: string
  onSignOut?: () => void
  Link: React.ComponentType<MemberLinkProps>
}) {
  // Its height (border + `py-1` + `min-h-14` tabs + safe-area inset) is `--member-nav-height` in the app's
  // `vereino-tokens.css`, which the sticky action bars of `/club` pages sit on (#1266): change both together.
  return (
    <nav
      aria-label={navLabel}
      className="bg-card fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] refresh:shadow-md"
      data-testid="club-bottom-bar"
    >
      <div className="mx-auto flex max-w-3xl items-stretch gap-1 px-2 py-1">
        {nav.tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.current ? 'page' : undefined}
            className={tab.current ? TAB_CURRENT_CLASS : TAB_IDLE_CLASS}
          >
            <TabContent icon={tab.icon} label={tab.label} current={tab.current} />
          </Link>
        ))}
        <details className="relative flex flex-1" data-testid="club-more">
          <summary
            className={nav.more.current ? TAB_CURRENT_CLASS : TAB_IDLE_CLASS}
            aria-current={nav.more.current ? 'page' : undefined}
          >
            <TabContent icon="more" label={nav.more.label} current={nav.more.current} />
          </summary>
          <div className="bg-popover text-popover-foreground absolute right-0 bottom-full mb-2 flex w-56 flex-col gap-1 rounded-lg border p-1 shadow-md">
            {nav.more.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={item.current ? 'page' : undefined}
                className={item.current ? `${MORE_ITEM_CLASS} font-semibold` : MORE_ITEM_CLASS}
              >
                {item.label}
              </Link>
            ))}
            <InstallItem />
            <form method="post" action={SIGN_OUT_ACTION} onSubmit={signOutSubmitHandler(onSignOut)}>
              <button type="submit" className={MORE_ITEM_CLASS} data-testid="club-sign-out">
                <LogOut className="size-4" aria-hidden />
                <span>{signOutLabel}</span>
              </button>
            </form>
          </div>
        </details>
      </div>
    </nav>
  )
}

/** The club colour's variables and, for a colour that reaches 3:1 on a theme, its tab indicator colour (DD-VS06). */
export function memberShellStyle(accent: ClubAccent | null | undefined): Record<string, string> | undefined {
  if (!accent) return undefined
  const indicator = accentIndicatorColors(accent.color)
  return {
    ...clubAccentStyle(accent),
    ...(indicator.light ? { '--club-indicator-light': indicator.light } : {}),
    ...(indicator.dark ? { '--club-indicator-dark': indicator.dark } : {}),
  }
}

export function MemberShell({
  brand,
  nav,
  navLabel,
  signOutLabel,
  onSignOut,
  switchers = [],
  headerAction,
  Link,
  banner,
  children,
}: MemberShellProps) {
  React.useEffect(reloadOnBackForwardRestore, [])
  return (
    <div className="bg-background text-foreground min-h-svh" style={memberShellStyle(brand.accent)}>
      <header className="bg-card border-b">
        <ClubHeader name={brand.name} logoUrl={brand.logoUrl} action={headerAction} />
        {switchers.length > 0 ? (
          <div
            className="mx-auto flex max-w-3xl flex-wrap gap-x-3 gap-y-1 px-4 py-1 sm:gap-3 sm:py-2"
            data-testid="club-switchers"
          >
            {switchers.map((switcher) => (
              <Switcher key={switcher.id} switcher={switcher} />
            ))}
          </div>
        ) : null}
      </header>
      {banner}
      <main className={nav ? MAIN_WITH_BAR_CLASS : MAIN_CLASS}>{children}</main>
      {nav ? (
        <BottomBar nav={nav} navLabel={navLabel} signOutLabel={signOutLabel} onSignOut={onSignOut} Link={Link} />
      ) : null}
    </div>
  )
}
