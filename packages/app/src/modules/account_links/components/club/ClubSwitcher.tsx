'use client'
// The club switcher in the member header (guardian account spec J-GA02, DD-GA11, *UI architecture*; #1139): shown only
// when the signed-in user's account has at least two clubs. It checks `account_links.use` first and reads `me` only
// then (lesson `club-spot-widgets-hide-themselves-when-refused`); while the module is off `me` answers an empty list.
// Choosing another club asks the current club for a one-time code and opens that club's address with it, where the
// person confirms with "Continue as …". Opens on Enter or Space, Esc closes, the current club is marked.
import * as React from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { Button } from '@open-mercato/ui/primitives/button'
import { Popover, PopoverContent, PopoverTrigger } from '@open-mercato/ui/primitives/popover'
import { ClubAccentRoot } from '@vereino/ui'
import { fetchLinkedClubs, mayUseAccountLinks, startSwitch, type LinkedClub } from './account-links-client'

export function ClubSwitcher() {
  const t = useT()
  const [clubs, setClubs] = React.useState<LinkedClub[]>([])
  const [busy, setBusy] = React.useState<string | null>(null)
  const [failed, setFailed] = React.useState(false)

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

  const choose = async (club: LinkedClub) => {
    if (club.current) return
    setBusy(club.membershipId)
    setFailed(false)
    const result = await startSwitch(club.membershipId)
    if (result.ok) {
      window.location.assign(result.value.targetAddress)
      return
    }
    setBusy(null)
    setFailed(true)
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="text-club-accent-foreground hover:bg-club-accent-foreground/10 min-h-11 gap-1"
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
                  <span className="truncate font-medium">{club.shortName || club.name}</span>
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
        {failed ? (
          <p role="alert" className="text-destructive px-3 py-2 text-sm" data-testid="club-switcher-error">
            {t('account_links.switcher.error')}
          </p>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
