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

const SCRIPT_UNSAFE_CHARACTERS: Record<string, string> = {
  '<': '\\u003C',
  '>': '\\u003E',
  '/': '\\u002F',
  '\u2028': '\\u2028',
  '\u2029': '\\u2029',
}

/** A JavaScript literal of `value` that is safe inside an inline `<script>`: no `</script>`, no line separators. */
function scriptLiteral(value: unknown): string {
  return JSON.stringify(value).replace(/[<>\/\u2028\u2029]/g, (character) => SCRIPT_UNSAFE_CHARACTERS[character])
}

/** The inline script for `<body>` that replaces the platform's `THEME_INIT_SCRIPT`. */
export function lightDefaultThemeInitScript(storageKey: string): string {
  const key = scriptLiteral(storageKey)
  return `(function(){try{var root=document.documentElement;var stored=localStorage.getItem(${key});if(${scriptLiteral(STORED_THEME_CHOICES)}.indexOf(stored)<0){stored=${scriptLiteral(DEFAULT_THEME_CHOICE)};localStorage.setItem(${key},stored)}var dark=stored==='dark'||(stored==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(dark)root.classList.add('dark');else root.classList.remove('dark')}catch(error){}})();`
}
