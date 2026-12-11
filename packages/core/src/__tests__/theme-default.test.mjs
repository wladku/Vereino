// The light-by-default theme script (#1392): no stored choice means light and stores it; a stored choice wins.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_THEME_CHOICE, STORED_THEME_CHOICES, lightDefaultThemeInitScript } from '../theme-default.ts'

const KEY = 'om-theme'

function run({ stored, deviceDark, darkClass = false, storageThrows = false }) {
  const items = new Map(stored === undefined ? [] : [[KEY, stored]])
  const classes = new Set(darkClass ? ['dark'] : [])
  const localStorage = {
    getItem(name) {
      if (storageThrows) throw new Error('blocked')
      return items.has(name) ? items.get(name) : null
    },
    setItem(name, value) {
      items.set(name, String(value))
    },
  }
  const document = {
    documentElement: {
      classList: {
        add: (name) => classes.add(name),
        remove: (name) => classes.delete(name),
      },
    },
  }
  const window = {
    matchMedia(query) {
      assert.equal(query, '(prefers-color-scheme: dark)')
      return { matches: deviceDark }
    },
  }
  new Function('window', 'document', 'localStorage', lightDefaultThemeInitScript(KEY))(window, document, localStorage)
  return { dark: classes.has('dark'), stored: items.get(KEY) }
}

test('no stored choice: light on a dark device, and light is stored for the ThemeProvider', () => {
  assert.deepEqual(run({ stored: undefined, deviceDark: true }), { dark: false, stored: 'light' })
  assert.deepEqual(run({ stored: undefined, deviceDark: false }), { dark: false, stored: 'light' })
})

test('an unknown stored value is replaced by light', () => {
  assert.deepEqual(run({ stored: 'sepia', deviceDark: true, darkClass: true }), { dark: false, stored: 'light' })
})

test('a stored choice wins: dark, light, and system following the device', () => {
  assert.deepEqual(run({ stored: 'dark', deviceDark: false }), { dark: true, stored: 'dark' })
  assert.deepEqual(run({ stored: 'light', deviceDark: true, darkClass: true }), { dark: false, stored: 'light' })
  assert.deepEqual(run({ stored: 'system', deviceDark: true }), { dark: true, stored: 'system' })
  assert.deepEqual(run({ stored: 'system', deviceDark: false }), { dark: false, stored: 'system' })
})

test('blocked storage leaves the page light', () => {
  assert.deepEqual(run({ stored: undefined, deviceDark: true, storageThrows: true }), {
    dark: false,
    stored: undefined,
  })
})

test('the constants and the storage key in the script', () => {
  assert.equal(DEFAULT_THEME_CHOICE, 'light')
  assert.deepEqual([...STORED_THEME_CHOICES], ['light', 'dark', 'system'])
  assert.match(lightDefaultThemeInitScript('my"key'), /getItem\("my\\"key"\)/)
})

test('the storage key cannot close the inline script or break its line', () => {
  const script = lightDefaultThemeInitScript('</script><b>\u2028\u2029')
  assert.doesNotMatch(script, /<\/script|<b>|[\u2028\u2029]/)
  assert.match(script, /getItem\("\\u003C\\u002Fscript\\u003E\\u003Cb\\u003E\\u2028\\u2029"\)/)
  // The escaped key still reads the same storage entry.
  const items = new Map([['</script><b>\u2028\u2029', 'dark']])
  const classes = new Set()
  new Function('window', 'document', 'localStorage', script)(
    { matchMedia: () => ({ matches: false }) },
    { documentElement: { classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) } } },
    { getItem: (name) => items.get(name) ?? null, setItem: (name, value) => items.set(name, value) },
  )
  assert.equal(classes.has('dark'), true)
})
