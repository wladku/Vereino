// Unit tests for the Android trusted origins and build manifest script `scripts/android-origins.mjs`
// (Google Play spec TEST-GP08, DD-GP04, DD-GP05; #1193; security finding M-17, #1241).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  BASE_MANIFEST,
  buildManifest,
  FLAVOURS,
  isCalendarDate,
  lastVersionCode,
  loadClubOrigins,
  loadInputs,
  MAX_ORIGINS,
  oneMonthAfter,
  ORIGINS_SECRET,
  originsAge,
  parseClubOrigins,
  parseOriginsInput,
  publicOriginFiles,
  MAX_VERSION_CODE,
  RELEASE_PLEASE_MANIFEST,
  RELEASED_VERSIONS,
  runCli,
  validateBaseManifest,
  validateOrigins,
  validateReleasedVersions,
} from '../../../../scripts/android-origins.mjs'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const PROD = FLAVOURS.production.instanceOrigin
const STAGING = FLAVOURS.staging.instanceOrigin
/** The fixed "now" of the dated-list tests (#1296). */
const NOW = new Date('2026-12-08T10:00:00Z')
const TODAY = '2026-12-08'
const ROOTS = []
after(() => {
  for (const root of ROOTS) fs.rmSync(root, { recursive: true, force: true })
})

const BASE = {
  packageId: 'org.vereino.app',
  host: 'app.vereino.org',
  name: 'Vereino',
  startUrl: '/find-club',
  iconUrl: 'https://app.vereino.org/app-icon/512',
  maskableIconUrl: 'https://app.vereino.org/app-icon/maskable-512',
  fallbackType: 'customtabs',
  enableNotifications: true,
  additionalTrustedOrigins: [],
  appVersionCode: 1,
}

function fixture({
  base = BASE,
  released = { production: [], staging: [] },
  committed = {},
  releasePlease = { '.': '1.4.0' },
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'android-origins-'))
  ROOTS.push(root)
  fs.mkdirSync(path.join(root, 'android'))
  const write = (file, value) => {
    if (value === null) return
    fs.writeFileSync(path.join(root, file), typeof value === 'string' ? value : JSON.stringify(value))
  }
  write(BASE_MANIFEST, base)
  write(RELEASED_VERSIONS, released)
  for (const [file, value] of Object.entries(committed)) write(file, value)
  write(RELEASE_PLEASE_MANIFEST, releasePlease)
  return root
}

/** A club origin file outside the repository fixture, as the release workflow writes it from the secret. */
function originsFile(root, text) {
  const file = path.join(root, 'club-origins.txt')
  fs.writeFileSync(file, text)
  return file
}

function capture() {
  const out = []
  const err = []
  return { out, err, log: (line) => out.push(line), error: (line) => err.push(line) }
}

test('validateOrigins accepts the instance origin followed by club origins', () => {
  assert.deepEqual(validateOrigins([PROD, 'https://orlik.vereino.org', 'https://ks-1.vereino.org'], PROD), [])
  assert.deepEqual(validateOrigins([STAGING, 'https://victoria.staging.vereino.org'], STAGING), [])
})

test('validateOrigins refuses a non-array and an empty list', () => {
  assert.deepEqual(validateOrigins({}, PROD), ['must be a JSON array of origins'])
  assert.deepEqual(validateOrigins([], PROD), [`must start with the instance origin ${PROD}`])
})

test('validateOrigins refuses a list whose first entry is not the instance origin', () => {
  assert.deepEqual(validateOrigins(['https://orlik.vereino.org', PROD], PROD), [
    `first entry must be the instance origin ${PROD}`,
    'entry 2: must be a club origin https://<club>.vereino.org',
  ])
})

test('validateOrigins refuses http, paths, ports, wildcards, duplicates and foreign hosts', () => {
  const errors = validateOrigins(
    [
      PROD,
      'http://orlik.vereino.org',
      'https://orlik.vereino.org/',
      'https://orlik.vereino.org/club',
      'https://orlik.vereino.org:8443',
      'https://ORLIK.vereino.org',
      'https://*.vereino.org',
      'not a url',
      42,
      'https://evil.example.com',
      'https://a.b.vereino.org',
      'https://-bad.vereino.org',
      'https://vereino.org',
      'https://xvereino.org',
      'https://app.vereino.org.evil.com',
      'https://lech.vereino.org',
      'https://lech.vereino.org',
    ],
    PROD,
  )
  assert.deepEqual(errors, [
    'entry 2: must use https',
    'entry 3: must be an exact origin without path, query, port or trailing slash',
    'entry 4: must be an exact origin without path, query, port or trailing slash',
    'entry 5: must be an exact origin without path, query, port or trailing slash',
    'entry 6: must be an exact origin without path, query, port or trailing slash',
    'entry 7: wildcards are not allowed',
    'entry 8: not a URL',
    'entry 9: must be a string',
    'entry 10: must be a club origin https://<club>.vereino.org',
    'entry 11: must be a club origin https://<club>.vereino.org',
    'entry 12: must be a club origin https://<club>.vereino.org',
    'entry 13: must be a club origin https://<club>.vereino.org',
    'entry 14: must be a club origin https://<club>.vereino.org',
    'entry 15: must be a club origin https://<club>.vereino.org',
    'entry 17: duplicate of entry 16',
  ])
})

test('validateOrigins refuses the instance origin listed again as a club', () => {
  assert.deepEqual(validateOrigins([PROD, PROD], PROD), [
    'entry 2: duplicate of entry 1',
    'entry 2: must be a club origin https://<club>.vereino.org',
  ])
})

test(`validateOrigins refuses more than ${String(MAX_ORIGINS)} origins`, () => {
  const list = [PROD, ...Array.from({ length: MAX_ORIGINS }, (_, i) => `https://club${String(i)}.vereino.org`)]
  assert.deepEqual(validateOrigins(list, PROD), [
    `has ${String(MAX_ORIGINS + 1)} origins, at most ${String(MAX_ORIGINS)} allowed`,
  ])
  assert.deepEqual(validateOrigins(list.slice(0, MAX_ORIGINS), PROD), [])
})

test('validateReleasedVersions accepts increasing codes per flavour', () => {
  const data = {
    production: [
      { versionCode: 1, versionName: '1.0.0', date: '2026-12-10' },
      { versionCode: 3, versionName: '1.1.0', date: '2026-12-20' },
    ],
    staging: [],
  }
  assert.deepEqual(validateReleasedVersions(data), [])
  assert.equal(lastVersionCode(data, 'production'), 3)
  assert.equal(lastVersionCode(data, 'staging'), 0)
})

test('validateReleasedVersions refuses a wrong shape and wrong entries', () => {
  for (const bad of [null, [], 'x']) {
    assert.deepEqual(validateReleasedVersions(bad), ['must be an object with one array per flavour'])
  }
  assert.deepEqual(
    validateReleasedVersions({
      production: [
        { versionCode: 2, versionName: '1.0.0', date: '2026-12-10' },
        { versionCode: 2, versionName: '', date: '10.12.2026' },
        { versionCode: 0 },
        null,
        { versionCode: MAX_VERSION_CODE + 1, versionName: '1', date: '2026-12-10' },
        { versionCode: 1.5, versionName: '1', date: '2026-12-10' },
      ],
    }),
    [
      'production entry 2: versionCode 2 must be greater than 2',
      'production entry 2: versionName must be a version such as 1.2.0',
      'production entry 2: date must be YYYY-MM-DD',
      `production entry 3: versionCode must be an integer from 1 to ${String(MAX_VERSION_CODE)}`,
      `production entry 4: versionCode must be an integer from 1 to ${String(MAX_VERSION_CODE)}`,
      `production entry 5: versionCode must be an integer from 1 to ${String(MAX_VERSION_CODE)}`,
      `production entry 6: versionCode must be an integer from 1 to ${String(MAX_VERSION_CODE)}`,
      'staging: must be an array',
    ],
  )
})

test('validateBaseManifest accepts the production base and lists each wrong field', () => {
  assert.deepEqual(validateBaseManifest(BASE), [])
  assert.deepEqual(validateBaseManifest({ ...BASE, additionalTrustedOrigins: undefined }), [])
  for (const bad of [null, [], 'x']) assert.deepEqual(validateBaseManifest(bad), ['must be a JSON object'])
  assert.deepEqual(
    validateBaseManifest({
      packageId: 'org.vereino.app.staging',
      host: 'app.staging.vereino.org',
      startUrl: '/club',
      fallbackType: 'webview',
      enableNotifications: false,
      iconUrl: '',
      additionalTrustedOrigins: ['https://orlik.vereino.org'],
    }),
    [
      'packageId must be org.vereino.app',
      'host must be app.vereino.org',
      'startUrl must be /find-club',
      'fallbackType must be customtabs (DD-GP11)',
      'enableNotifications must be true (DD-GP08, phase 4)',
      'iconUrl must be set',
      `additionalTrustedOrigins must stay empty here; the club origins are a release input (${ORIGINS_SECRET})`,
    ],
  )
})

test('buildManifest applies the flavour, the version and the sorted club origins', () => {
  const origins = [STAGING, 'https://zebra.staging.vereino.org', 'https://alfa.staging.vereino.org']
  const staging = buildManifest(BASE, 'staging', origins, {
    versionCode: 5,
    versionName: '1.4.0',
    iconUrl: 'http://127.0.0.1:1/i.png',
  })
  assert.equal(staging.packageId, 'org.vereino.app.staging')
  assert.equal(staging.host, 'app.staging.vereino.org')
  assert.equal(staging.name, 'Vereino Staging')
  assert.equal(staging.launcherName, 'Vereino S')
  assert.equal(staging.startUrl, '/find-club')
  assert.equal(staging.appVersionCode, 5)
  assert.equal(staging.appVersion, '1.4.0')
  assert.equal(staging.iconUrl, 'http://127.0.0.1:1/i.png')
  assert.equal(staging.maskableIconUrl, 'http://127.0.0.1:1/i.png')
  assert.deepEqual(staging.additionalTrustedOrigins, [
    'https://alfa.staging.vereino.org',
    'https://zebra.staging.vereino.org',
  ])
  assert.equal(staging.fallbackType, 'customtabs')

  const { maskableIconUrl: _unused, ...withoutMaskable } = BASE
  const production = buildManifest(withoutMaskable, 'production', [PROD], { versionCode: 1, versionName: '1.0.0' })
  assert.equal(production.packageId, 'org.vereino.app')
  assert.equal(production.iconUrl, BASE.iconUrl)
  assert.equal(production.maskableIconUrl, undefined)
  assert.deepEqual(production.additionalTrustedOrigins, [])
})

test('loadInputs reports missing and invalid files', () => {
  const root = fixture({ base: '{ not json', released: null })
  const { errors } = loadInputs(root)
  assert.equal(errors.length, 2)
  assert.match(errors[0], /^android\/twa-manifest\.json: invalid JSON/)
  assert.equal(errors[1], 'android/released-versions.json: file not found')

  const wrong = loadInputs(fixture({ base: { ...BASE, startUrl: '/' }, released: { production: [] } }))
  assert.deepEqual(wrong.errors, [
    'android/twa-manifest.json: startUrl must be /find-club',
    'android/released-versions.json: staging: must be an array',
  ])
})

test('loadInputs refuses every committed club origin list (M-17)', () => {
  const root = fixture({
    committed: {
      'android/trusted-origins.json': [PROD, 'https://orlik.vereino.org'],
      'android/trusted-origins.staging.json': [STAGING],
      'android/trusted-origins.txt': 'https://orlik.vereino.org\n',
    },
  })
  assert.deepEqual(publicOriginFiles(root), [
    'android/trusted-origins.json',
    'android/trusted-origins.staging.json',
    'android/trusted-origins.txt',
  ])
  const { errors } = loadInputs(root)
  assert.equal(errors.length, 3)
  for (const message of errors) {
    assert.match(message, new RegExp(`club origins must not be committed \\(DD-GP04\\).*${ORIGINS_SECRET}`))
  }
  assert.deepEqual(publicOriginFiles(path.join(root, 'nowhere')), [])
})

test('parseClubOrigins reads one origin per line and skips blank lines', () => {
  assert.deepEqual(parseClubOrigins(' https://orlik.vereino.org \r\n\n\nhttps://ks-1.vereino.org\n'), [
    'https://orlik.vereino.org',
    'https://ks-1.vereino.org',
  ])
  assert.deepEqual(parseClubOrigins(''), [])
  assert.deepEqual(parseClubOrigins('# 2026-12-07\nhttps://orlik.vereino.org\n'), ['https://orlik.vereino.org'])
})

test('isCalendarDate accepts real YYYY-MM-DD days only', () => {
  assert.equal(isCalendarDate('2026-12-07'), true)
  assert.equal(isCalendarDate('2028-02-29'), true)
  assert.equal(isCalendarDate('2026-02-29'), false)
  assert.equal(isCalendarDate('2026-13-01'), false)
  assert.equal(isCalendarDate('7.12.2026'), false)
  assert.equal(isCalendarDate(''), false)
})

test('oneMonthAfter moves one calendar month and clamps to the month end', () => {
  assert.equal(oneMonthAfter('2026-11-07'), '2026-12-07')
  assert.equal(oneMonthAfter('2026-12-07'), '2027-01-07')
  assert.equal(oneMonthAfter('2026-01-31'), '2026-02-28')
  assert.equal(oneMonthAfter('2028-01-31'), '2028-02-29')
  assert.equal(oneMonthAfter('2026-03-31'), '2026-04-30')
})

test('originsAge is fresh up to one month after the date, stale after, unknown without one (Q-GP10)', () => {
  assert.equal(originsAge('2026-12-08', TODAY), 'fresh')
  assert.equal(originsAge('2026-11-08', TODAY), 'fresh')
  assert.equal(originsAge('2026-11-07', TODAY), 'stale')
  assert.equal(originsAge(undefined, TODAY), 'unknown')
})

test('parseOriginsInput reads the dated first line and refuses other comments and bad dates', () => {
  assert.deepEqual(parseOriginsInput('\n  # 2026-12-07 \nhttps://orlik.vereino.org\n', TODAY), {
    date: '2026-12-07',
    origins: ['https://orlik.vereino.org'],
    errors: [],
  })
  assert.deepEqual(parseOriginsInput('https://orlik.vereino.org\n', TODAY), {
    date: undefined,
    origins: ['https://orlik.vereino.org'],
    errors: [],
  })
  assert.deepEqual(parseOriginsInput('', TODAY), { date: undefined, origins: [], errors: [] })
  assert.deepEqual(parseOriginsInput('#2026-12-08', TODAY).date, '2026-12-08')
  assert.deepEqual(parseOriginsInput('# 2026-12-31\n', TODAY).errors, ['line 1: the date 2026-12-31 is in the future'])
  assert.deepEqual(parseOriginsInput('# 7.12.2026\n', TODAY).errors, ['line 1: the date comment must be # YYYY-MM-DD'])
  assert.deepEqual(parseOriginsInput('# 2026-12-07 refreshed\n', TODAY).errors, [
    'line 1: the date comment must be # YYYY-MM-DD',
  ])
  const late = parseOriginsInput('https://orlik.vereino.org\n# 2026-12-07\n#\n', TODAY)
  assert.equal(late.date, undefined)
  assert.deepEqual(late.origins, ['https://orlik.vereino.org'])
  assert.deepEqual(late.errors, [
    'line 2: only the first line may be a comment, the date of the list (# YYYY-MM-DD)',
    'line 3: only the first line may be a comment, the date of the list (# YYYY-MM-DD)',
  ])
})

test('loadClubOrigins puts the instance origin first and validates the clubs', () => {
  const root = fixture()
  const errors = []
  assert.deepEqual(
    loadClubOrigins(
      originsFile(root, '# 2026-12-01\nhttps://victoria.staging.vereino.org\n'),
      'staging',
      errors,
      TODAY,
    ),
    { origins: [STAGING, 'https://victoria.staging.vereino.org'], date: '2026-12-01' },
  )
  assert.deepEqual(errors, [])

  const bad = []
  loadClubOrigins(originsFile(root, `${PROD}\nhttps://evil.example.com\n# x\n`), 'production', bad)
  assert.deepEqual(bad, [
    '--origins-file line 3: only the first line may be a comment, the date of the list (# YYYY-MM-DD)',
    '--origins-file (entry 1 is the instance origin): entry 2: duplicate of entry 1',
    `--origins-file (entry 1 is the instance origin): entry 2: must be a club origin https://<club>.vereino.org`,
    '--origins-file (entry 1 is the instance origin): entry 3: must be a club origin https://<club>.vereino.org',
  ])

  const missing = []
  assert.deepEqual(loadClubOrigins(path.join(root, 'none.txt'), 'production', missing), {
    origins: [PROD],
    date: undefined,
  })
  assert.deepEqual(missing, ['--origins-file: file not found'])
})

test('the committed Android inputs pass the check and hold no club origin', () => {
  const c = capture()
  assert.equal(runCli({ argv: ['check'], cwd: REPO_ROOT, log: c.log, error: c.error }), 0)
  assert.deepEqual(c.err, [])
  assert.match(c.out[0], /^android:check: base manifest and released versions valid; no committed club origins/)
  assert.deepEqual(publicOriginFiles(REPO_ROOT), [])
})

test('runCli check fails with each problem and refuses an unknown command', () => {
  const c = capture()
  const root = fixture({ committed: { 'android/trusted-origins.json': [PROD] } })
  assert.equal(runCli({ argv: ['check', '--root', root], log: c.log, error: c.error }), 1)
  assert.equal(c.err.length, 2)
  assert.match(c.err[0], /^android\/trusted-origins\.json: club origins must not be committed/)
  assert.equal(c.err[1], 'android:check: 1 problem(s)')
  const u = capture()
  assert.equal(runCli({ argv: [], log: u.log, error: u.error }), 2)
  assert.match(u.err[0], /^usage:/)
  assert.equal(runCli({ argv: ['nope'], log: u.log, error: u.error }), 2)
})

test('runCli check-origins validates a club origin file without printing it', () => {
  const root = fixture()
  const file = originsFile(root, '# 2026-12-07\nhttps://orlik.vereino.org\nhttps://lech.vereino.org\n')
  const argv = ['check-origins', '--flavour', 'production', '--origins-file', file]
  const c = capture()
  assert.equal(runCli({ argv, log: c.log, error: c.error, now: NOW }), 0)
  assert.deepEqual(c.out, ['android:check-origins: production 2 club origin(s) valid, dated 2026-12-07 (fresh)'])
  assert.deepEqual(c.err, [])

  const old = capture()
  assert.equal(runCli({ argv, log: old.log, error: old.error, now: new Date('2027-01-08T00:00:00Z') }), 0)
  assert.deepEqual(old.out, [
    'android:check-origins: production 2 club origin(s) valid, dated 2026-12-07 (older than one month, refresh it)',
  ])

  const undated = capture()
  const plain = originsFile(root, 'https://orlik.vereino.org\n')
  assert.equal(
    runCli({
      argv: ['check-origins', '--flavour', 'production', '--origins-file', plain],
      log: undated.log,
      error: undated.error,
      now: NOW,
    }),
    1,
  )
  assert.deepEqual(undated.out, [])
  assert.deepEqual(undated.err, [
    '--origins-file: the first line must be the date of the list, # 2026-12-08 (docs/ops/android-release.md)',
    'android:check-origins: 1 problem(s)',
  ])

  const bad = capture()
  const lech = originsFile(root, '# 2026-12-07\nhttps://orlik.vereino.org\nhttps://lech.vereino.org\n')
  assert.equal(
    runCli({
      argv: ['check-origins', '--flavour', 'staging', '--origins-file', lech],
      log: bad.log,
      error: bad.error,
      now: NOW,
    }),
    1,
  )
  assert.equal(bad.err.length, 3)
  assert.equal(bad.err[2], 'android:check-origins: 2 problem(s)')

  const none = capture()
  assert.equal(runCli({ argv: ['check-origins', '--flavour', 'beta'], log: none.log, error: none.error }), 1)
  assert.deepEqual(none.err, [
    '--flavour must be one of: production, staging',
    '--origins-file <path> is required',
    'android:check-origins: 2 problem(s)',
  ])
})

test('runCli write writes the flavour manifest with the next version code and the release version', () => {
  const root = fixture({
    released: { production: [{ versionCode: 4, versionName: '1.3.0', date: '2026-12-10' }], staging: [] },
  })
  const out = path.join(root, 'out')
  const file = originsFile(root, '# 2026-11-02\nhttps://orlik.vereino.org\n')
  const c = capture()
  assert.equal(
    runCli({
      argv: ['write', '--flavour', 'production', '--out', out, '--origins-file', file],
      cwd: root,
      log: c.log,
      error: c.error,
      now: NOW,
    }),
    0,
  )
  assert.deepEqual(c.out, [
    'package_id=org.vereino.app',
    'version_code=5',
    'version_name=1.4.0',
    'trusted_origins=2',
    'club_origins=1',
    'origins_date=2026-11-02',
    'origins_age=stale',
  ])
  const written = JSON.parse(fs.readFileSync(path.join(out, 'twa-manifest.json'), 'utf8'))
  assert.equal(written.appVersionCode, 5)
  assert.deepEqual(written.additionalTrustedOrigins, ['https://orlik.vereino.org'])
})

test('runCli write accepts an undated list (a secret set before #1296) and reports its age as unknown', () => {
  const root = fixture()
  const c = capture()
  const file = originsFile(root, 'https://orlik.vereino.org\n')
  const argv = ['write', '--flavour', 'production', '--out', path.join(root, 'out'), '--origins-file', file]
  assert.equal(runCli({ argv, cwd: root, log: c.log, error: c.error, now: NOW }), 0)
  assert.deepEqual(c.out.slice(4), ['club_origins=1', 'origins_date=unknown', 'origins_age=unknown'])

  const future = capture()
  fs.writeFileSync(file, '# 2026-12-09\nhttps://orlik.vereino.org\n')
  assert.equal(runCli({ argv, cwd: root, log: future.log, error: future.error, now: NOW }), 1)
  assert.deepEqual(future.err, [
    '--origins-file line 1: the date 2026-12-09 is in the future',
    'android-origins write: 1 problem(s)',
  ])
})

test('runCli write without --origins-file trusts only the instance origin', () => {
  const root = fixture()
  const out = path.join(root, 'out')
  const c = capture()
  assert.equal(
    runCli({ argv: ['write', '--flavour', 'production', '--out', out], cwd: root, log: c.log, error: c.error }),
    0,
  )
  assert.deepEqual(c.out.slice(3), [
    'trusted_origins=1',
    'club_origins=0',
    'origins_date=unknown',
    'origins_age=unknown',
  ])
  const written = JSON.parse(fs.readFileSync(path.join(out, 'twa-manifest.json'), 'utf8'))
  assert.deepEqual(written.additionalTrustedOrigins, [])
})

test('runCli write takes an explicit version code, name and icon', () => {
  const root = fixture()
  const out = path.join(root, 'staging')
  const c = capture()
  const argv = [
    'write',
    '--root',
    root,
    '--flavour',
    'staging',
    '--out',
    out,
    '--version-code',
    '12',
    '--version-name',
    '2.0.0-rc.1',
    '--icon-url',
    'http://127.0.0.1:9/i.png',
  ]
  assert.equal(runCli({ argv, cwd: root, log: c.log, error: c.error }), 0)
  const written = JSON.parse(fs.readFileSync(path.join(out, 'twa-manifest.json'), 'utf8'))
  assert.equal(written.packageId, 'org.vereino.app.staging')
  assert.equal(written.appVersionCode, 12)
  assert.equal(written.appVersion, '2.0.0-rc.1')
  assert.equal(written.iconUrl, 'http://127.0.0.1:9/i.png')
})

test('runCli write refuses a version code not above the last released one', () => {
  const root = fixture({
    released: { production: [{ versionCode: 4, versionName: '1.3.0', date: '2026-12-10' }], staging: [] },
  })
  const c = capture()
  assert.equal(
    runCli({
      argv: ['write', '--flavour', 'production', '--out', 'o', '--version-code', '4'],
      cwd: root,
      log: c.log,
      error: c.error,
    }),
    1,
  )
  assert.deepEqual(c.err, [
    '--version-code 4 must be greater than 4, the last code in android/released-versions.json',
    'android-origins write: 1 problem(s)',
  ])
  assert.equal(fs.existsSync(path.join(root, 'o')), false)
})

test('runCli write refuses a missing flavour, output, a bad code and a bad version name', () => {
  const root = fixture({ releasePlease: { '.': '' } })
  const c = capture()
  assert.equal(
    runCli({ argv: ['write', '--flavour', 'beta', '--version-code', 'x'], cwd: root, log: c.log, error: c.error }),
    1,
  )
  assert.deepEqual(c.err, [
    '--flavour must be one of: production, staging',
    '--out <dir> is required',
    `--version-code must be an integer from 1 to ${String(MAX_VERSION_CODE)}`,
    '--version-name (or the version in .release-please-manifest.json) must be a version such as 1.2.0',
    'android-origins write: 4 problem(s)',
  ])
  const missing = capture()
  const noRelease = fixture({ releasePlease: null })
  assert.equal(
    runCli({
      argv: ['write', '--flavour', 'staging', '--out', 'o'],
      cwd: noRelease,
      log: missing.log,
      error: missing.error,
    }),
    1,
  )
  assert.deepEqual(missing.err, [
    '.release-please-manifest.json: file not found',
    '--version-name (or the version in .release-please-manifest.json) must be a version such as 1.2.0',
    'android-origins write: 2 problem(s)',
  ])
})

test('runCli write stops on invalid inputs and uses the process defaults', () => {
  const root = fixture()
  const c = capture()
  const file = originsFile(root, 'https://evil.example.com\n')
  assert.equal(
    runCli({
      argv: ['write', '--flavour', 'staging', '--out', 'o', '--origins-file', file],
      cwd: root,
      log: c.log,
      error: c.error,
    }),
    1,
  )
  assert.equal(
    c.err[0],
    '--origins-file (entry 1 is the instance origin): entry 2: must be a club origin https://<club>.staging.vereino.org',
  )
  assert.equal(fs.existsSync(path.join(root, 'o')), false)
  assert.equal(runCli({ argv: ['check', '--root', REPO_ROOT] }), 0)
  assert.equal(
    runCli({ argv: ['check', '--root', fixture({ committed: { 'android/trusted-origins.json': [PROD] } })] }),
    1,
  )
})
