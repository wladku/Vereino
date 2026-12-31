// The club header of the member pages (new app style spec DD-VS03, DD-VS04, phase 1; #2162; was the thin
// `club-header-bar` of R06.1, R06.2, #486): the club's colour behind the club's logo and name, with the header action at
// its end. In the new look (`html.vr`, the `refresh:` variant) it is taller, carries the neutral line drawing
// (`ClubLineArt`) and, for a club without a logo, a shield in `--club-accent-foreground` with the club's initial in
// `--club-accent`; the optional hero slot (`ClubHeaderHero`) sits under the name row (the next session on Today, phase 2).
// Text, icons and line art all use `--club-accent-foreground`, black or white by contrast (≥ 4.58:1 for any colour,
// `accentForeground` in @vereino/core). With the switch `off` it renders as the bar did: the drawing and the shield are
// hidden and every other added class is a `refresh:` class.
import { personInitial } from '@vereino/core'
import type * as React from 'react'
import { ClubLineArt } from '#tsx/member/club-line-art'

export type ClubHeaderProps = {
  name: string
  logoUrl?: string | null
  /** At the end of the name row (the club switcher of linked accounts, #1139). */
  action?: React.ReactNode
  /** Under the name row, in the new look only (`ClubHeaderHero`). */
  hero?: React.ReactNode
}

/** The fallback logo of the new look: a shield in the header's text colour with the club's initial on it. */
function ClubShield({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="refresh:flex relative hidden size-10 shrink-0 items-center justify-center"
      data-testid="club-shield"
    >
      <svg viewBox="0 0 32 36" fill="currentColor" focusable="false" className="absolute inset-0 size-full">
        <path d="M16 1 30 6v11c0 9-6 15-14 18C8 32 2 26 2 17V6z" />
      </svg>
      <span className="text-club-accent font-heading relative text-lg font-extrabold">{personInitial(name)}</span>
    </span>
  )
}

/** The hero slot under the header's name row: stacks at 320 px and lets a long text wrap. */
export function ClubHeaderHero({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative mx-auto flex max-w-3xl flex-col gap-3 px-4 pb-5" data-testid="club-header-hero">
      {children}
    </div>
  )
}

export function ClubHeader({ name, logoUrl, action, hero }: ClubHeaderProps) {
  return (
    <div
      className="bg-club-accent text-club-accent-foreground refresh:overflow-hidden relative"
      data-testid="club-header-bar"
    >
      <ClubLineArt className="refresh:block absolute inset-0 hidden size-full" />
      <div className="refresh:min-h-16 refresh:gap-3 relative mx-auto flex max-w-3xl items-center gap-2 px-4">
        {logoUrl ? null : <ClubShield name={name} />}
        <p
          className="refresh:font-heading refresh:gap-3 refresh:text-lg refresh:font-extrabold flex min-w-0 flex-1 items-center gap-2 py-2 text-sm font-semibold"
          data-testid="club-name"
        >
          {logoUrl ? (
            <img
              src={logoUrl}
              alt=""
              width={32}
              height={32}
              className="bg-muted refresh:size-10 refresh:rounded-md size-8 rounded object-contain"
              data-testid="club-logo"
            />
          ) : null}
          <span>{name}</span>
        </p>
        {action}
      </div>
      {hero ? <div className="refresh:block hidden">{hero}</div> : null}
    </div>
  )
}
