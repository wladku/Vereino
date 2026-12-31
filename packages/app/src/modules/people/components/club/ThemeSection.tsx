'use client'
// "Appearance" in `/club/profile` (#1153): the member picks System (the phone's setting), Light (the default on a
// device without a stored choice, #1392: the root layout's theme script stores it before paint) or Dark.
// It is the platform `ThemeProvider`'s own choice (`useTheme().setTheme`, stored under the same browser key), so it
// applies at once, survives a reload and shows the same state as the panel's `ThemeToggle` on this device and club
// address. Nothing is saved on the account: the choice stays per device (storing it per person is a new field, Ask First).
// In the new look (new app style spec, phase 2, `guardian-profile`; #2163) each choice is an option card whose border
// turns `--primary` when chosen (DD-VS06; `refresh:` classes only).
import * as React from 'react'
import { Radio, RadioGroup } from '@open-mercato/ui/primitives/radio'
import { useTheme, type Theme } from '@open-mercato/ui/theme/ThemeProvider'
import { useT } from '@open-mercato/shared/lib/i18n/context'

const THEME_CHOICES: readonly Theme[] = ['system', 'light', 'dark']

function isTheme(value: string): value is Theme {
  return (THEME_CHOICES as readonly string[]).includes(value)
}

export function ThemeSection() {
  const t = useT()
  const { theme, setTheme } = useTheme()
  const headingId = 'club-profile-theme'
  return (
    <section
      aria-labelledby={headingId}
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="club-profile-theme"
    >
      <h2 id={headingId} className="text-lg font-semibold">
        {t('people.club.profile.theme.title')}
      </h2>
      <RadioGroup
        aria-labelledby={headingId}
        aria-describedby={`${headingId}-description`}
        className="flex flex-col gap-2"
        value={theme}
        onValueChange={(value) => {
          if (isTheme(value)) setTheme(value)
        }}
      >
        {THEME_CHOICES.map((choice) => (
          <label
            key={choice}
            htmlFor={`${headingId}-${choice}`}
            className="refresh:min-h-12 refresh:rounded-card refresh:border-2 refresh:px-4 refresh:has-aria-checked:border-primary flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2"
            data-testid={`club-profile-theme-${choice}`}
          >
            <Radio id={`${headingId}-${choice}`} value={choice} />
            <span className="refresh:text-base text-sm font-medium">{t(`common.theme.${choice}`)}</span>
          </label>
        ))}
      </RadioGroup>
      <p id={`${headingId}-description`} className="text-muted-foreground max-w-prose text-xs">
        {t('people.club.profile.theme.description')}
      </p>
    </section>
  )
}
