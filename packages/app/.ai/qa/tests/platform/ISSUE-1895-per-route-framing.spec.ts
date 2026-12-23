import http from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { APP_ROOT } from '../_fixtures/club'
import { startClubDomainApp, type ClubDomainApp } from '../_fixtures/club-domain'

// ISSUE-1895 (per-route framing seam, epic #1840): only a page under `/embed` that a module declares embeddable
// (`clubCore.frameableRoute.<id>`) may be framed by other origins, and only by the origins the module answers for that
// request: there `frame-ancestors` lists exactly those origins (after `'self'`) and `X-Frame-Options` is omitted. An
// empty, invalid or late answer keeps `SAMEORIGIN`, and every other route keeps its headers. No module in this
// repository declares a route, so the shared app shows the inert seam, and a second app process
// (`startClubDomainApp`) gets four declarations from the QA preload `_fixtures/framing-probe/preload.mjs`.
const PRELOAD = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'framing-probe', 'preload.mjs')
const ALLOWED = ['https://gmina-a.example.pl', 'https://www.gmina-b.example.pl:8443']

/** One directive of a CSP header (`frame-ancestors …`), or '' when the policy has none. */
function directive(csp: string | undefined, name: string): string {
  return (
    (csp ?? '')
      .split(';')
      .map((part) => part.trim())
      .find((part) => part === name || part.startsWith(`${name} `)) ?? ''
  )
}

async function framing(
  request: APIRequestContext,
  url: string,
): Promise<{ xfo: string | undefined; ancestors: string }> {
  const response = await request.get(url, { maxRedirects: 0, headers: { cookie: '' } })
  const headers = response.headers()
  return {
    xfo: headers['x-frame-options'],
    ancestors: directive(headers['content-security-policy'], 'frame-ancestors'),
  }
}

/** A site on its own loopback origin whose page frames every `src` of its query string. */
async function startFramingSite(): Promise<{
  origin: string
  pageFraming: (...srcs: string[]) => string
  stop: () => Promise<void>
}> {
  const server = http.createServer((request, response) => {
    const srcs = new URL(request.url ?? '/', 'http://site').searchParams.getAll('src')
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
    response.end(
      `<!doctype html><title>site</title>${srcs.map((src) => `<iframe src="${encodeURI(src)}"></iframe>`).join('')}`,
    )
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`
  return {
    origin,
    pageFraming: (...srcs) => `${origin}/?${srcs.map((src) => `src=${encodeURIComponent(src)}`).join('&')}`,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve()
        })
      }),
  }
}

test('ISSUE-1895 without a declaration every route, /embed included, keeps SAMEORIGIN', async ({ request }) => {
  for (const pathname of [
    '/',
    '/login',
    '/embed',
    '/embed/catalogue',
    '/embedded',
    '/p/issue-1895-unknown',
    '/club',
    '/api/healthz',
    '/manifest.webmanifest',
    '/favicon.ico',
  ]) {
    const { xfo, ancestors } = await framing(request, pathname)
    expect(xfo, pathname).toBe('SAMEORIGIN')
    expect(ancestors, pathname).toBe("frame-ancestors 'self'")
  }
})

test.describe('ISSUE-1895 declared embeddable routes', () => {
  test.describe.configure({ mode: 'serial', timeout: 600_000 })
  let app: ClubDomainApp
  let site: Awaited<ReturnType<typeof startFramingSite>>
  let unlisted: Awaited<ReturnType<typeof startFramingSite>>

  test.beforeAll(async () => {
    test.setTimeout(300_000)
    site = await startFramingSite()
    unlisted = await startFramingSite()
    app = await startClubDomainApp({
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import ${PRELOAD}`.trim(),
      QA_FRAMING_ORIGINS: [...ALLOWED, site.origin].join(','),
    })
    // The resolver is installed with the first request container (a deployment's health check builds one).
    expect((await fetch(`${app.appUrl}/api/healthz`)).ok).toBe(true)
  })

  test.afterAll(async () => {
    await app?.stop()
    await site?.stop()
    await unlisted?.stop()
  })

  test('a declared route lists exactly its origins and omits X-Frame-Options', async ({ request }) => {
    for (const pathname of ['/embed/qa-allowed', '/embed/qa-allowed/catalogue?year=2027']) {
      const { xfo, ancestors } = await framing(request, `${app.appUrl}${pathname}`)
      expect(xfo, pathname).toBeUndefined()
      expect(ancestors, pathname).toBe(`frame-ancestors 'self' ${[...ALLOWED, site.origin].join(' ')}`)
    }
  })

  test('an empty, invalid or late answer keeps SAMEORIGIN', async ({ request }) => {
    for (const pathname of [
      '/embed/qa-empty',
      '/embed/qa-invalid',
      '/embed/qa-slow',
      '/embed/qa-allowed-x',
      '/embed',
    ]) {
      const { xfo, ancestors } = await framing(request, `${app.appUrl}${pathname}`)
      expect(xfo, pathname).toBe('SAMEORIGIN')
      expect(ancestors, pathname).toBe("frame-ancestors 'self'")
    }
  })

  test('every other route keeps its headers', async ({ request }) => {
    for (const pathname of [
      '/',
      '/login',
      '/qa-allowed',
      '/p/qa-allowed',
      '/embedded',
      '/api/healthz',
      '/favicon.ico',
    ]) {
      const { xfo, ancestors } = await framing(request, `${app.appUrl}${pathname}`)
      expect(xfo, pathname).toBe('SAMEORIGIN')
      expect(ancestors, pathname).toBe("frame-ancestors 'self'")
    }
  })

  test('a browser shows the declared route in a frame of an allowed origin and refuses the others', async ({
    page,
  }) => {
    const frames = () => page.frames().filter((frame) => frame !== page.mainFrame())
    const refused = (frame: { url: () => string }) => frame.url().startsWith('chrome-error://')

    await page.goto(
      site.pageFraming(`${app.appUrl}/embed/qa-allowed`, `${app.appUrl}/embed/qa-empty`, `${app.appUrl}/login`),
    )
    await expect.poll(() => frames().length).toBe(3)
    const [allowed, empty, login] = frames()
    // The allowed frame renders the app's document (its root carries the app's `lang`); the others are refused.
    await expect.poll(() => allowed.evaluate(() => document.documentElement.lang).catch(() => '')).not.toBe('')
    expect(refused(allowed)).toBe(false)
    await expect.poll(() => refused(empty)).toBe(true)
    await expect.poll(() => refused(login)).toBe(true)

    // A site whose origin is not on the list may not frame the declared route either.
    await page.goto(unlisted.pageFraming(`${app.appUrl}/embed/qa-allowed`))
    await expect.poll(() => frames().length).toBe(1)
    await expect.poll(() => refused(frames()[0])).toBe(true)
  })
})
