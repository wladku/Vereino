// The header of every public club page (navigation spec REQ-N09, mockup `publicShell`; E09-S07 #261; chip row #1450):
// the club's logo and name linking to its page with the header's end (the language switcher) beside it, and under them
// one labelled `nav` landmark holding a row of chips — Club · Sections · Events · Facilities · Contact · Sign in
// (`publicNavLinks`), the current one filled and marked with `aria-current`, in the chip style of the Events page's
// section filter (P-06). The row never wraps: on a phone it scrolls sideways inside itself (the page never does) and
// brings the current chip into view once it is in the page (`scrollCurrentChipIntoView`); from 768 px it fits on one
// line. A long club name truncates (#488). A page that does not know its club yet (loading, an error, a missing page)
// shows only its title. Without state: the router's link component, the current path, the links' flags and every string
// come in through props. The club's colour (#486) draws a strip along the top of the header and the fallback logo's box;
// the frame sets the colour (`clubAccentStyle`) on its root element.
import {
  publicClubHref,
  publicNavLinks,
  scrollCurrentChipIntoView,
  type PublicHeaderLabels,
  type PublicNavFlags,
} from '#src/public/public-nav'
import type * as React from 'react'
import type { MemberLinkProps } from '#tsx/member/member-shell'

/** A club logo, or the initial of its name in its place (glossary *Logo*: never an empty image). */
export type PublicHeaderLogo = { url: string | null; source: string; initial: string }

/** The router's link component; it forwards `aria-current` and `data-testid` to the anchor. */
export type PublicLinkProps = Omit<MemberLinkProps, 'aria-current'> & {
  'aria-current'?: 'page' | 'location'
  'data-testid'?: string
}

export type PublicHeaderClub = {
  name: string
  slug: string
  logo: PublicHeaderLogo
  nav: PublicNavFlags
  /** The club's published contact block (any value) or null/absent: the Contact chip shows only while it is set. */
  contact?: object | null
}

export type PublicHeaderProps = {
  /** `null` while the page does not know its club: the header shows `title` and no links. */
  club: PublicHeaderClub | null
  /** The page family's name, shown in place of the club. */
  title: string
  labels: PublicHeaderLabels
  /** The current path, which marks the current link. */
  pathname: string
  Link: React.ComponentType<PublicLinkProps>
  /** The month grid of a facility needs a wider page than text. */
  wide?: boolean
  headerEnd?: React.ReactNode
}

const CHIP_CLASS =
  'focus-visible:focus-indicator inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap outline-none'
const CHIP_CURRENT_CLASS = `${CHIP_CLASS} bg-primary text-primary-foreground border-primary`
const CHIP_IDLE_CLASS = `${CHIP_CLASS} bg-card text-foreground hover:bg-muted`

/** Decorative: the club's name stands next to it. The initial sits on the club's colour (#486). */
function LogoMark({ logo }: { logo: PublicHeaderLogo }) {
  if (logo.url) {
    return (
      <img
        src={logo.url}
        alt=""
        width={40}
        height={40}
        className="bg-muted size-10 shrink-0 rounded-md object-contain"
        data-testid="public-logo"
        data-logo-source={logo.source}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className="bg-club-accent text-club-accent-foreground flex size-10 shrink-0 items-center justify-center rounded-md text-lg font-semibold"
      data-testid="public-logo-initial"
      data-logo-source="initial"
    >
      {logo.initial}
    </span>
  )
}

export function PublicHeader({ club, title, labels, pathname, Link, wide = false, headerEnd }: PublicHeaderProps) {
  const width = wide ? 'max-w-5xl' : 'max-w-3xl'
  const end = headerEnd ? (
    <div className="shrink-0" data-testid="public-header-end">
      {headerEnd}
    </div>
  ) : null
  if (!club) {
    return (
      <header className="bg-card border-b" data-testid="public-header">
        <div className={`mx-auto flex ${width} flex-wrap items-center justify-between gap-3 px-4 py-3`}>
          <span className="text-muted-foreground text-sm" data-testid="public-header-title">
            {title}
          </span>
          {end}
        </div>
      </header>
    )
  }
  const links = publicNavLinks({ slug: club.slug, nav: club.nav, contact: Boolean(club.contact), pathname, labels })
  return (
    <header className="bg-card border-b" data-testid="public-header">
      <div aria-hidden="true" className="bg-club-accent h-1" data-testid="public-header-accent" />
      <div className={`mx-auto flex ${width} flex-col gap-1 px-4 pt-2 pb-1`}>
        <div className="flex items-center justify-between gap-4">
          {/* The name takes the room the header end leaves and truncates, its full text in `title` (#488). */}
          <div className="flex min-w-0 flex-1" data-testid="public-header-club">
            <Link
              href={publicClubHref(club.slug)}
              className="text-foreground flex min-h-11 min-w-0 items-center gap-3 rounded-md font-semibold"
              data-testid="public-club-link"
            >
              <LogoMark logo={club.logo} />
              <span className="truncate" title={club.name} data-testid="public-header-club-name">
                {club.name}
              </span>
            </Link>
          </div>
          {end}
        </div>
        {/* The chips' offset parent (`relative`), so the ref measures them from the row's start; the padding keeps the
            focus ring inside the scrolling box. */}
        <nav
          ref={scrollCurrentChipIntoView}
          aria-label={labels.nav}
          className="relative -mx-4 overflow-x-auto px-4 py-1"
          data-testid="public-nav"
        >
          <ul className="flex w-max items-center gap-2">
            {links.map((link) => (
              <li key={link.id} className="shrink-0">
                <Link
                  href={link.href}
                  className={link.current ? CHIP_CURRENT_CLASS : CHIP_IDLE_CLASS}
                  aria-current={link.current || undefined}
                  data-testid={`public-nav-${link.id}`}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  )
}
