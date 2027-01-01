// Builds index.html, one file that opens without a server: node docs/ux-concept/visual-refresh/build.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const GROUPS = {
  Rodzic: {
    'sign-in': 'Logowanie',
    'password-reset': 'Nowe hasło',
    'guardian-today': 'Dziś',
    'guardian-calendar': 'Kalendarz',
    'guardian-match': 'Mecz',
    'guardian-payments': 'Płatności',
    'guardian-messages': 'Wiadomości',
    'guardian-new-message': 'Nowa wiadomość',
    'guardian-more': 'Więcej',
    'guardian-child-jas': 'Dziecko: Jaś',
    'guardian-child-ola': 'Dziecko: Ola',
    'guardian-kit-order': 'Zamówienie strojów',
    'guardian-profile': 'Profil',
  },
  Trener: {
    'coach-today': 'Dziś',
    'coach-attendance': 'Lista obecności',
    'coach-cash': 'Przyjęcie gotówki',
    'coach-booking': 'Rezerwacja obiektu',
  },
  'Zajęcia w przedszkolach': {
    'classes-guardian-today': 'Rodzic: Dziś',
    'classes-instructor-day': 'Instruktorka: plan dnia',
    'classes-instructor-group': 'Instruktorka: grupa',
  },
  Administrator: { 'admin-dashboard': 'Pulpit (komputer)' },
}
const FONTS = { Manrope: [700, 800], Roboto: [400, 500, 700] }
const RANGES = {
  'latin-ext': 'U+0100-02BA, U+1E00-1E9F, U+20A0-20C0',
  latin: 'U+0000-00FF, U+0131, U+0152-0153, U+2000-206F',
}

const read = (path, encoding = 'utf8') => readFileSync(new URL(path, import.meta.url), encoding)

const fontFaces = Object.entries(FONTS).flatMap(([family, weights]) =>
  weights.flatMap((weight) =>
    Object.entries(RANGES).map(([subset, range]) => {
      const data = read(`fonts/${family.toLowerCase()}-${subset}-${weight}-normal.woff2`, 'base64')
      return `@font-face { font-family: ${family}; font-weight: ${weight}; src: url(data:font/woff2;base64,${data}) format('woff2'); unicode-range: ${range}; }`
    }),
  ),
)
const options = Object.entries(GROUPS).map(
  ([group, screens]) =>
    `<optgroup label="${group}">${Object.entries(screens)
      .map(([name, title]) => `<option value="${name}">${title}</option>`)
      .join('')}</optgroup>`,
)
const sources = Object.fromEntries(
  Object.values(GROUPS)
    .flatMap((screens) => Object.keys(screens))
    .map((name) => [name, read(`screens/${name}.html`)]),
)

// Functions as replacements: the inserted text may hold `$&`.
const page = read('shell.html')
  .replace('/*FONTS*/', () => fontFaces.join('\n'))
  .replace('<!--OPTIONS-->', () => options.join(''))
  .replace('/*RUNTIME*/', () => read('runtime.js'))
  .replace('/*SCREENS*/', () => JSON.stringify(sources, null, 1).replaceAll('</', '<\\/'))
writeFileSync(new URL('index.html', import.meta.url), page)
