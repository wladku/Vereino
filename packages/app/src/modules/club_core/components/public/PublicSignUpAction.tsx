'use client'
// The one "Sign up a child" action of the public club page P-01 (#1447): a button in the club header and, on a phone
// (below `sm`), the same button pinned to the top of the screen once the header's button has scrolled away. A top bar, not a
// bottom one: the cookie notice and the footer links sit at the bottom, so the bar never covers them nor the page end.
// The target comes from `signUpTarget` (the one open form, or the section list); without one the page shows nothing.
import * as React from 'react'
import Link from 'next/link'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import type { SignUpTarget } from '../../lib/public-page'

const BASE =
  'inline-flex min-h-11 max-w-full items-center justify-center rounded-md px-4 py-2 text-center font-semibold underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2'

function SignUpLink({ target, className, testId }: { target: SignUpTarget; className: string; testId: string }) {
  const t = useT()
  const label = t('club_core.public.signUp.button')
  const props = { className: `${BASE} ${className}`, 'data-testid': testId, 'data-target': target.kind }
  // The section list is on this page: a plain anchor scrolls to it; the form is another page.
  return target.kind === 'sections' ? (
    <a href={target.href} {...props}>
      {label}
    </a>
  ) : (
    <Link href={target.href} {...props}>
      {label}
    </Link>
  )
}

/**
 * The button inside the club-coloured hero: inverted colours, so it reads as the hero's primary action. `anchorRef`
 * marks it for the pinned copy, which shows once this button (not the whole hero, which a long description makes tall)
 * has scrolled away.
 */
export function SignUpHeroAction({
  target,
  anchorRef,
}: {
  target: SignUpTarget
  anchorRef: React.RefObject<HTMLDivElement | null>
}) {
  return (
    <div ref={anchorRef} className="self-start">
      <SignUpLink
        target={target}
        className="bg-club-accent-foreground text-club-accent focus-visible:outline-club-accent-foreground"
        testId="public-sign-up"
      />
    </div>
  )
}

/** Whether the element has scrolled up out of view (never true while it is still below the screen). */
function useScrolledAway(ref: React.RefObject<HTMLDivElement | null>): boolean {
  const [away, setAway] = React.useState(false)
  React.useEffect(() => {
    const element = ref.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setAway(!entry.isIntersecting && entry.boundingClientRect.top < 0)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return away
}

/** The phone's pinned copy of the button, shown only while the hero's button (`anchorRef`) is scrolled away. */
export function SignUpStickyAction({
  target,
  anchorRef,
}: {
  target: SignUpTarget
  anchorRef: React.RefObject<HTMLDivElement | null>
}) {
  const away = useScrolledAway(anchorRef)
  if (!away) return null
  return (
    <div
      className="bg-card/95 supports-[backdrop-filter]:bg-card/80 fixed inset-x-0 top-0 z-30 border-b px-4 py-2 shadow-sm backdrop-blur sm:hidden"
      data-testid="public-sign-up-sticky"
    >
      <SignUpLink
        target={target}
        className="bg-club-accent text-club-accent-foreground focus-visible:outline-club-accent w-full"
        testId="public-sign-up-sticky-button"
      />
    </div>
  )
}
