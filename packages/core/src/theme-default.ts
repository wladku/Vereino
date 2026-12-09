// Light by default everywhere (#1392, owner decision 2026-12-09): with no stored theme choice a page renders light,
// whatever the device's colour scheme. The platform `ThemeProvider` (`@open-mercato/ui`) starts at "system" when the
// browser holds no choice and takes no default, so this inline script runs before paint, stores "light" as the choice
// when none (or an unknown value) is stored, and sets the `dark` class from the stored choice. The provider then reads
// "light" and the profile's Appearance shows Light. A stored "dark" or "system" wins, as before. Pure: the root layout
// (a server component) passes the platform's storage key.

/** The choices the platform `ThemeProvider` stores. */
export const STORED_THEME_CHOICES = ['light', 'dark', 'system'] as const

/** The choice a browser without a stored one gets. */
export const DEFAULT_THEME_CHOICE = 'light'

/** The inline script for `<body>` that replaces the platform's `THEME_INIT_SCRIPT`. */
export function lightDefaultThemeInitScript(storageKey: string): string {
  const key = JSON.stringify(storageKey)
  return `(function(){try{var root=document.documentElement;var stored=localStorage.getItem(${key});if(${JSON.stringify(STORED_THEME_CHOICES)}.indexOf(stored)<0){stored=${JSON.stringify(DEFAULT_THEME_CHOICE)};localStorage.setItem(${key},stored)}var dark=stored==='dark'||(stored==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(dark)root.classList.add('dark');else root.classList.remove('dark')}catch(error){}})();`
}
