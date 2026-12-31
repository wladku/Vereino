import type { Locator, Page } from '@playwright/test'

// Computed-value helpers of the new app style tests (new app style spec, TEST-VS03, TEST-VS04; #2162). Colours come back
// from the browser in any colour space (`oklch(...)` for the platform tokens); each is painted on a 1 × 1 canvas and read
// back as `rgb(r, g, b)`, so every comparison and contrast is computed the same way.

const TO_RGB = `(css) => {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.fillStyle = css
  context.fillRect(0, 0, 1, 1)
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data
  return 'rgb(' + r + ', ' + g + ', ' + b + ')'
}`

/** The WCAG contrast of two `rgb(...)` colours. */
export function contrast(first: string, second: string): number {
  const luminance = (css: string): number => {
    const channels = (css.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map((part) => {
      const channel = Number(part) / 255
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    const [red = 0, green = 0, blue = 0] = channels
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }
  const [a, b] = [luminance(first), luminance(second)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

/** A hex colour as the browser reports it, `rgb(r, g, b)`. */
export function rgbOf(hex: string): string {
  const value = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((start) => Number.parseInt(value.slice(start, start + 2), 16))
  return `rgb(${String(r)}, ${String(g)}, ${String(b)})`
}

/** The colour a CSS value (e.g. `var(--background)`) resolves to on `<html>` of this page, as `rgb(...)`. */
export async function resolvedColour(page: Page, value: string): Promise<string> {
  return page.evaluate(
    ([css, toRgbSource]) => {
      const toRgb = (0, eval)(toRgbSource) as (css: string) => string
      const probe = document.createElement('div')
      probe.style.backgroundColor = css
      document.body.append(probe)
      const resolved = toRgb(getComputedStyle(probe).backgroundColor)
      probe.remove()
      return resolved
    },
    [value, TO_RGB] as const,
  )
}

/** An element's computed background, text colour, outline colour, font family and top-left radius. */
export async function computed(locator: Locator): Promise<{
  background: string
  text: string
  outline: string
  outlineStyle: string
  outlineWidth: string
  fontFamily: string
  radius: string
}> {
  return locator.evaluate((element, toRgbSource) => {
    const toRgb = (0, eval)(toRgbSource) as (css: string) => string
    const style = getComputedStyle(element)
    return {
      background: toRgb(style.backgroundColor),
      text: toRgb(style.color),
      outline: toRgb(style.outlineColor),
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      fontFamily: style.fontFamily,
      radius: style.borderTopLeftRadius,
    }
  }, TO_RGB)
}

/** The class list and `data-surface` of `<html>`. */
export async function htmlScope(page: Page): Promise<{ classes: string[]; surface: string | null }> {
  return page.evaluate(() => ({
    classes: [...document.documentElement.classList],
    surface: document.documentElement.getAttribute('data-surface'),
  }))
}

/** The computed `font-family` of `<body>`. */
export async function bodyFont(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).fontFamily)
}
