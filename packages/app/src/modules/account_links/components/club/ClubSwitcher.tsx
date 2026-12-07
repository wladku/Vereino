'use client'
// The club switcher in the member header (guardian account spec J-GA02, DD-GA11, *UI architecture*; #1139): shown only
// when the signed-in user's account has at least two clubs. It checks `account_links.use` first and reads `me` only
// then (lesson `club-spot-widgets-hide-themselves-when-refused`); while the module is off `me` answers an empty list.
// Choosing another club asks the current club for a one-time code and opens that club's address with it, where the
// person confirms with "Continue as …". Opens on Enter or Space, Esc closes, the current club is marked. Phase 3
// (#1141): the list ends with "All clubs" (`/club/all`), and when it opens it reads `all/actions` once to mark each
// other club that has something to do with a dot (named in text for screen readers).
// E39-S07 (#1148): the `panel` variant sits in the admin panel's top bar (spot `backend:topbar:actions`). It asks the
// switch for the other club's `/backend` (the redeem lands a member there on `/club`), uses the panel's neutral colours
// and leaves out the member app's "All clubs" link and the to-do dots.
import * as React from 'react'
import Link from 'next/link'
import { Check, ChevronDown, LayoutList } from 'lucide-react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { Button } from '@open-mercato/ui/primitives/button'
import { Popover, PopoverContent, PopoverTrigger } from '@open-mercato/ui/primitives/popover'
import { ClubAccentRoot } from '@vereino/ui'
import {
  fetchAllClubsActions,
  fetchLinkedClubs,
  mayUseAccountLinks,
  startSwitch,
  type LinkedClub,
} from './account-links-client'

export type ClubSwitcherVariant = 'club' | 'panel'

/** The page a switch asks the other club for: the panel opens the other club's panel, the member header its default. */
const RETURN_PATHS: Record<ClubSwitcherVariant, string | undefined> = { club: undefined, panel: '/backend' }

// On the club header the trigger is a `link` button with its own colours: the `ghost` variant's hover
// (`hover:text-accent-foreground`, `dark:hover:bg-accent/50`) put light text on the light club header in dark mode (axe
// color-contrast, #1210), and a tap leaves the hover on until the next tap.
const TRIGGER_VARIANTS: Record<ClubSwitcherVariant, 'link' | 'ghost'> = { club: 'link', panel: 'ghost' }

const TRIGGER_CLASSES: Record<ClubSwitcherVariant, string> = {
  club: 'text-club-accent-foreground hover:bg-club-accent-foreground/10 min-h-11 gap-1 hover:no-underline',
  panel: 'min-h-11 gap-1',
}

export function ClubSwitcher({ variant = 'club' }: { variant?: ClubSwitcherVariant } = {}) {
  const t = useT()
  const panel = variant === 'panel'
  const [clubs, setClubs] = React.useState<LinkedClub[]>([])
  const [busy, setBusy] = React.useState<string | null>(null)
  const [failed, setFailed] = React.useState(false)
  const [needsAction, setNeedsAction] = React.useState<ReadonlySet<string> | null>(null)

  React.useEffect(() => {
    let cancelled = false
    void (async () => {
      if (!(await mayUseAccountLinks())) return
      const result = await fetchLinkedClubs()
      if (!cancelled && result.ok) setClubs(result.value.clubs)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  if (clubs.length < 2) return null

  // The dots: read once, when the list first opens; a failed read shows no dots.
  const opened = (open: boolean) => {
    if (panel || !open || needsAction !== null) return
    setNeedsAction(new Set())
    void fetchAllClubsActions().then((result) => {
      if (!result.ok) return
      const marked = result.value.clubs.filter((club) => !club.current && club.items.length > 0)
      setNeedsAction(new Set(marked.map((club) => club.membershipId)))
    })
  }

  const choose = async (club: LinkedClub) => {
    if (club.current) return
    setBusy(club.membershipId)
    setFailed(false)
    const result = await startSwitch(club.membershipId, RETURN_PATHS[variant])
    if (result.ok) {
      window.location.assign(result.value.targetAddress)
      return
    }
    setBusy(null)
    setFailed(true)
  }

  return (
    <Popover onOpenChange={opened}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={TRIGGER_VARIANTS[variant]}
          size="sm"
          className={TRIGGER_CLASSES[variant]}
          data-testid="club-switcher"
        >
          <span>{t('account_links.switcher.open')}</span>
          <ChevronDown className="size-4" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-1" data-testid="club-switcher-list">
        <p className="text-muted-foreground px-3 py-2 text-xs font-medium">{t('account_links.switcher.title')}</p>
        <ul className="flex flex-col gap-1">
          {clubs.map((club) => (
            <li key={club.membershipId}>
              <button
                type="button"
                className="hover:bg-accent focus-visible:focus-indicator flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-left text-sm outline-none disabled:opacity-60"
                aria-current={club.current ? 'true' : undefined}
                disabled={busy !== null}
                onClick={() => void choose(club)}
                data-testid={`club-switcher-club-${club.membershipId}`}
              >
                <ClubAccentRoot
                  accent={club.accent}
                  className="bg-club-accent text-club-accent-foreground flex size-8 shrink-0 items-center justify-center rounded text-xs font-semibold"
                >
                  <span aria-hidden>{(club.shortName || club.name).slice(0, 2).toUpperCase()}</span>
                </ClubAccentRoot>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{club.shortName || club.name}</span>
                    {needsAction?.has(club.membershipId) ? (
                      <span className="flex items-center" data-testid={`club-switcher-dot-${club.membershipId}`}>
                        <span className="bg-status-warning-icon size-2 shrink-0 rounded-full" aria-hidden />
                        <span className="sr-only">{t('account_links.switcher.needsAction')}</span>
                      </span>
                    ) : null}
                  </span>
                  {club.name && club.name !== club.shortName ? (
                    <span className="text-muted-foreground truncate text-xs">{club.name}</span>
                  ) : null}
                </span>
                {club.current ? (
                  <>
                    <Check className="size-4" aria-hidden />
                    <span className="sr-only">{t('account_links.switcher.current')}</span>
                  </>
                ) : busy === club.membershipId ? (
                  <span className="text-muted-foreground text-xs">{t('account_links.switcher.opening')}</span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
        {panel ? null : (
          <div className="mt-1 border-t pt-1">
            <Link
              href="/club/all"
              className="hover:bg-accent focus-visible:focus-indicator flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-sm outline-none"
              data-testid="club-switcher-all"
            >
              <LayoutList className="size-4" aria-hidden />
              <span className="font-medium">{t('account_links.switcher.all')}</span>
            </Link>
          </div>
        )}
        {failed ? (
          <p role="alert" className="text-destructive px-3 py-2 text-sm" data-testid="club-switcher-error">
            {t('account_links.switcher.error')}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
