// The token values of the new app style (`.ai/specs/2026-12-30-vereino-new-app-style.md` § Domain Vocabulary, DD-VS01,
// DD-VS05, DD-VS13; #2162) as data, so their contrast is computed and checked in one place (TEST-VS01). The CSS in
// `packages/app/src/app/vereino-tokens.css` declares the same values; its unit test keeps both in step. Pure.
import { contrastRatio, normalizeHexColor } from '#src/club-accent'

export type StyleTheme = 'light' | 'dark'

/** The scoped values of the existing semantic tokens in the light theme (dark keeps the platform values, DD-VS13). */
export const STYLE_REFRESH_LIGHT = {
  background: '#f2f4f7',
  card: '#ffffff',
  foreground: '#131a26',
  mutedForeground: '#566070',
  primary: '#131a26',
  primaryForeground: '#ffffff',
  border: '#dde2e9',
  input: '#7c8696',
  /** green-700: the platform's green-600 icon is 2.92:1 on the scoped page, under the 3:1 a graphic needs. */
  successIcon: '#15803d',
  /** red-700: the platform's red-600 (`--destructive`) is 4.38:1 on the scoped page, under 4.5:1 for error text. */
  destructive: '#b91c1c',
} as const

/** The platform's dark page and card (`--background`, `--card`), which the scope keeps (DD-VS13). */
export const PLATFORM_DARK_SURFACES = { background: '#0a0a0a', card: '#171717' } as const

/** The yellow "waits for your decision or action" tokens (`--awaiting-*`, DD-VS05). */
export const AWAITING_TOKENS: Readonly<Record<StyleTheme, { bg: string; foreground: string; border: string }>> = {
  light: { bg: '#ffe9a8', foreground: '#131a26', border: '#8a6100' },
  dark: { bg: '#3d2e00', foreground: '#ffe9a8', border: '#c99a1f' },
}

/** The child colour palette (`--person-1` … `--person-5` and their `-foreground`, REQ-VS04). */
export const PERSON_TOKENS: Readonly<Record<StyleTheme, readonly { color: string; foreground: string }[]>> = {
  light: [
    { color: '#1b4b9b', foreground: '#ffffff' },
    { color: '#5b3fb8', foreground: '#ffffff' },
    { color: '#0f6e74', foreground: '#ffffff' },
    { color: '#a3237a', foreground: '#ffffff' },
    { color: '#44546a', foreground: '#ffffff' },
  ],
  dark: [
    { color: '#8db2f2', foreground: '#131a26' },
    { color: '#b4a2f5', foreground: '#131a26' },
    { color: '#5fc9cf', foreground: '#131a26' },
    { color: '#ee97cf', foreground: '#131a26' },
    { color: '#a7b4c8', foreground: '#131a26' },
  ],
}

/** WCAG thresholds (S7.4): text 4.5:1, non-text (borders, shapes, focus) 3:1. */
export const TEXT_CONTRAST = 4.5
export const NON_TEXT_CONTRAST = 3

/** One measured pair: what is drawn on what, the threshold it must reach and its contrast. */
export type TokenPair = {
  name: string
  theme: StyleTheme
  front: string
  back: string
  threshold: number
  ratio: number
}

function pair(name: string, theme: StyleTheme, front: string, back: string, threshold: number): TokenPair {
  return { name, theme, front, back, threshold, ratio: Math.round(contrastRatio(front, back) * 100) / 100 }
}

/** Every pair the new tokens are used in, with its contrast (the tokens.md table is computed from this list). */
export function styleRefreshTokenPairs(): TokenPair[] {
  const light = STYLE_REFRESH_LIGHT
  const pairs: TokenPair[] = [
    pair('foreground on background', 'light', light.foreground, light.background, TEXT_CONTRAST),
    pair('foreground on card', 'light', light.foreground, light.card, TEXT_CONTRAST),
    pair('muted-foreground on background', 'light', light.mutedForeground, light.background, TEXT_CONTRAST),
    pair('muted-foreground on card', 'light', light.mutedForeground, light.card, TEXT_CONTRAST),
    pair('primary-foreground on primary', 'light', light.primaryForeground, light.primary, TEXT_CONTRAST),
    pair('input on card', 'light', light.input, light.card, NON_TEXT_CONTRAST),
    pair('input on background', 'light', light.input, light.background, NON_TEXT_CONTRAST),
    pair('status-success-icon on background', 'light', light.successIcon, light.background, NON_TEXT_CONTRAST),
    pair('status-success-icon on card', 'light', light.successIcon, light.card, NON_TEXT_CONTRAST),
    pair('destructive on background', 'light', light.destructive, light.background, TEXT_CONTRAST),
    pair('destructive on card', 'light', light.destructive, light.card, TEXT_CONTRAST),
    pair('primary-foreground on destructive', 'light', light.primaryForeground, light.destructive, TEXT_CONTRAST),
  ]
  const darkBacks = [
    ['background', PLATFORM_DARK_SURFACES.background],
    ['card', PLATFORM_DARK_SURFACES.card],
  ] as const
  pairs.push(
    pair(
      'awaiting-foreground on awaiting-bg',
      'light',
      AWAITING_TOKENS.light.foreground,
      AWAITING_TOKENS.light.bg,
      TEXT_CONTRAST,
    ),
    pair('awaiting-border on background', 'light', AWAITING_TOKENS.light.border, light.background, NON_TEXT_CONTRAST),
    pair(
      'awaiting-border on awaiting-bg',
      'light',
      AWAITING_TOKENS.light.border,
      AWAITING_TOKENS.light.bg,
      NON_TEXT_CONTRAST,
    ),
    pair(
      'awaiting-foreground on awaiting-bg',
      'dark',
      AWAITING_TOKENS.dark.foreground,
      AWAITING_TOKENS.dark.bg,
      TEXT_CONTRAST,
    ),
    ...darkBacks.map(([name, back]) =>
      pair(`awaiting-border on ${name}`, 'dark', AWAITING_TOKENS.dark.border, back, NON_TEXT_CONTRAST),
    ),
  )
  PERSON_TOKENS.light.forEach(({ color, foreground }, index) => {
    pairs.push(
      pair(
        `person-${String(index + 1)}-foreground on person-${String(index + 1)}`,
        'light',
        foreground,
        color,
        TEXT_CONTRAST,
      ),
      pair(`person-${String(index + 1)} on background`, 'light', color, light.background, NON_TEXT_CONTRAST),
    )
  })
  PERSON_TOKENS.dark.forEach(({ color, foreground }, index) => {
    pairs.push(
      pair(
        `person-${String(index + 1)}-foreground on person-${String(index + 1)}`,
        'dark',
        foreground,
        color,
        TEXT_CONTRAST,
      ),
      ...darkBacks.map(([name, back]) =>
        pair(`person-${String(index + 1)} on ${name}`, 'dark', color, back, NON_TEXT_CONTRAST),
      ),
    )
  })
  return pairs
}

/** The HSL hue of a hex colour in degrees (0 … 360, 0 for a grey); throws on anything but a hex colour. */
export function hueOf(hex: string): number {
  const color = normalizeHexColor(hex)
  if (!color) throw new Error(`Not a hex colour: ${hex}`)
  const [red, green, blue] = [1, 3, 5].map((start) => Number.parseInt(color.slice(start, start + 2), 16) / 255) as [
    number,
    number,
    number,
  ]
  const max = Math.max(red, green, blue)
  const delta = max - Math.min(red, green, blue)
  if (delta === 0) return 0
  const sector =
    max === red ? ((green - blue) / delta) % 6 : max === green ? (blue - red) / delta + 2 : (red - green) / delta + 4
  return Math.round((sector * 60 + 360) % 360)
}

/** The yellow, amber and orange hue range no palette entry may fall into (DD-VS05, TEST-VS01). */
export const AWAITING_HUE_RANGE = { from: 40, to: 70 } as const

/** Whether a colour falls in the reserved yellow-amber hue range. */
export function isInAwaitingHueRange(hex: string): boolean {
  const hue = hueOf(hex)
  return hue >= AWAITING_HUE_RANGE.from && hue <= AWAITING_HUE_RANGE.to
}

/**
 * The active tab's 4 px indicator in the club colour (DD-VS06): the colour for each theme when it reaches 3:1 against
 * both the page and the card of that theme, else null (the indicator then falls back to `--foreground`).
 */
export function accentIndicatorColors(color: string): Readonly<Record<StyleTheme, string | null>> {
  const passes = (backs: readonly string[]): boolean =>
    backs.every((back) => contrastRatio(color, back) >= NON_TEXT_CONTRAST)
  return {
    light: passes([STYLE_REFRESH_LIGHT.background, STYLE_REFRESH_LIGHT.card]) ? color : null,
    dark: passes([PLATFORM_DARK_SURFACES.background, PLATFORM_DARK_SURFACES.card]) ? color : null,
  }
}
