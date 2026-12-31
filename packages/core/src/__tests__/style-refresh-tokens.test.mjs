// TEST-VS01 (new app style spec, REQ-VS03, REQ-VS09; #2162): every new token pair reaches its WCAG threshold in both
// themes, no child colour is yellow, amber or orange (40°–70°), and the CSS declares the same values as the data.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import {
  AWAITING_HUE_RANGE,
  AWAITING_TOKENS,
  PERSON_TOKENS,
  STYLE_REFRESH_LIGHT,
  hueOf,
  isInAwaitingHueRange,
  styleRefreshTokenPairs,
} from '../style-refresh-tokens.ts'

test('every pair reaches its threshold', () => {
  const pairs = styleRefreshTokenPairs()
  assert.ok(pairs.length >= 30)
  for (const pair of pairs) {
    assert.ok(
      pair.ratio >= pair.threshold,
      `${pair.theme} ${pair.name}: ${String(pair.ratio)} < ${String(pair.threshold)}`,
    )
  }
  assert.deepEqual(new Set(pairs.map((pair) => pair.theme)), new Set(['light', 'dark']))
})

test('the measured ratios match the spec values', () => {
  const ratio = (theme, name) =>
    styleRefreshTokenPairs().find((pair) => pair.theme === theme && pair.name === name)?.ratio
  assert.equal(ratio('light', 'awaiting-foreground on awaiting-bg'), 14.52)
  assert.equal(ratio('light', 'awaiting-border on background'), 5.03)
  assert.equal(ratio('dark', 'awaiting-foreground on awaiting-bg'), 10.99)
  assert.equal(ratio('light', 'input on card'), 3.68)
  assert.equal(ratio('light', 'person-1-foreground on person-1'), 8.31)
  assert.equal(ratio('light', 'destructive on background'), 5.87)
  assert.equal(ratio('light', 'destructive on card'), 6.47)
})

test('no child colour falls in the yellow, amber or orange range, nor is green or red', () => {
  assert.deepEqual(AWAITING_HUE_RANGE, { from: 40, to: 70 })
  for (const theme of ['light', 'dark']) {
    assert.equal(PERSON_TOKENS[theme].length, 5)
    for (const { color } of PERSON_TOKENS[theme]) {
      assert.equal(isInAwaitingHueRange(color), false, color)
      const hue = hueOf(color)
      assert.ok(hue >= 180 && hue <= 330, `${color} hue ${String(hue)} is outside blue-violet-magenta`)
    }
  }
  // The awaiting yellow itself is the one colour in the range.
  assert.equal(isInAwaitingHueRange(AWAITING_TOKENS.light.bg), true)
})

test('hueOf reads each sector and a grey', () => {
  assert.equal(hueOf('#ff0000'), 0)
  assert.equal(hueOf('#ff8000'), 30)
  assert.equal(hueOf('#ff0080'), 330)
  assert.equal(hueOf('#00ff00'), 120)
  assert.equal(hueOf('#0000ff'), 240)
  assert.equal(hueOf('#777'), 0)
  assert.throws(() => hueOf('blue'), /Not a hex colour/)
})

test('vereino-tokens.css declares the same values', () => {
  const css = fs.readFileSync(new URL('../../../app/src/app/vereino-tokens.css', import.meta.url), 'utf8').toLowerCase()
  const values = [
    ...Object.values(STYLE_REFRESH_LIGHT),
    ...Object.values(AWAITING_TOKENS.light),
    ...Object.values(AWAITING_TOKENS.dark),
    ...PERSON_TOKENS.light.map((entry) => entry.color),
    ...PERSON_TOKENS.dark.map((entry) => entry.color),
  ]
  for (const value of values) assert.ok(css.includes(value), `${value} is not in vereino-tokens.css`)
})

test('the tab indicator takes the club colour only where it reaches 3:1, per theme', async () => {
  const { accentIndicatorColors } = await import('../style-refresh-tokens.ts')
  // Navy: fine on the light page, too dark on the dark one.
  assert.deepEqual(accentIndicatorColors('#0b2a5b'), { light: '#0b2a5b', dark: null })
  // Yellow: invisible on the light page (1.30:1), fine on the dark one.
  assert.deepEqual(accentIndicatorColors('#ffd400'), { light: null, dark: '#ffd400' })
  // A mid green reaches 3:1 on both.
  assert.deepEqual(accentIndicatorColors('#1b8f3a'), { light: '#1b8f3a', dark: '#1b8f3a' })
})
