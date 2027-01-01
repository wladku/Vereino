'use client'
// The greeting of the panel dashboard (README B-01; navigation spec REQ-N04; #260): "Hello, {first name}" and
// "{date} · what needs action today" above the platform `DashboardScreen`. Without a linked person the greeting has no
// name; while the person loads a skeleton line keeps the place.
// New app style phase 4 (DD-VS09; #2165), only under `html.vr`: a strip in the club's colour with the computed
// foreground (`--club-accent-foreground`, DD-VS04), the greeting as a small line above and the date line as the title
// in the display face. Same elements, texts and test ids: the level-1 heading is still the greeting.
import * as React from 'react'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import type { ClubAccent } from '@vereino/core'
import { ClubAccentRoot } from '@vereino/ui'
import { useStaffPerson } from '@/components/use-staff-person'

export function BackendGreeting({ accent = null }: { accent?: ClubAccent | null }) {
  const t = useT()
  const locale = useLocale()
  const { person, loading } = useStaffPerson()
  const date = React.useMemo(
    () =>
      new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(
        new Date(),
      ),
    [locale],
  )
  return (
    <ClubAccentRoot accent={accent}>
      <header
        className="refresh:rounded-card refresh:bg-club-accent refresh:px-6 refresh:py-5 refresh:text-club-accent-foreground space-y-1"
        data-testid="backend-greeting"
      >
        {loading ? (
          <div
            className="bg-muted refresh:bg-club-accent-foreground/20 h-8 w-64 animate-pulse rounded-md"
            aria-hidden="true"
          />
        ) : (
          <h1
            className="refresh:font-heading refresh:text-base refresh:font-bold refresh:tracking-normal text-2xl font-semibold tracking-tight"
            data-testid="backend-greeting-title"
          >
            {person ? t('vereino.dashboard.greeting', { name: person.firstName }) : t('vereino.dashboard.greetingNoName')}
          </h1>
        )}
        <p
          className="text-muted-foreground refresh:font-heading refresh:text-2xl refresh:font-extrabold refresh:tracking-tight refresh:text-club-accent-foreground text-sm"
          data-testid="backend-greeting-subtitle"
        >
          {t('vereino.dashboard.subtitle', { date })}
        </p>
      </header>
    </ClubAccentRoot>
  )
}
