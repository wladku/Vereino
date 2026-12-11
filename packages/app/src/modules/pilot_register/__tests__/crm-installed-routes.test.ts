// The upgrade watch of the operator CRM spec *Security* (DD-CR04, REQ-CR03; #1444): every page the installed `customers`
// module ships is under a guarded prefix of `lib/crm-guard.ts` and requires a session, every guarded prefix is still in
// use, and every API route is under the guarded API prefix. A platform upgrade that adds a page elsewhere fails here.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from '@jest/globals'
import { CRM_PAGE_PREFIXES, isCrmApiPath, isCrmPagePath } from '../lib/crm-guard'

/** The page paths of an installed module's `backend/` folder: each `page.js` without the dynamic-segment brackets. */
function installedPagePaths(moduleDir: string): { pathname: string; meta: string | null }[] {
  const backend = path.join(moduleDir, 'backend')
  const found: { pathname: string; meta: string | null }[] = []
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.name === 'page.js') {
        const relative = path.relative(backend, dir).split(path.sep).join('/')
        const metaFile = path.join(dir, 'page.meta.js')
        found.push({
          pathname: `/backend/${relative}`,
          meta: fs.existsSync(metaFile) ? fs.readFileSync(metaFile, 'utf8') : null,
        })
      }
    }
  }
  walk(backend)
  return found
}

describe('the installed customers module (upgrade watch)', () => {
  // packages/app/node_modules/@open-mercato/core (the installed, read-only framework source).
  const moduleDir = path.resolve(__dirname, '../../../../node_modules/@open-mercato/core/dist/modules/customers')
  const pages = installedPagePaths(moduleDir)

  it('ships pages, and every one is under a guarded prefix', () => {
    expect(pages.length).toBeGreaterThan(10)
    const outside = pages.filter((page) => !isCrmPagePath(page.pathname)).map((page) => page.pathname)
    expect(outside).toEqual([])
  })

  it('declares a session for every page, so the page guard always sees the tenant', () => {
    const open = pages.filter((page) => !page.meta?.includes('requireAuth: true')).map((page) => page.pathname)
    expect(open).toEqual([])
  })

  it('keeps every page prefix in use (a prefix the module dropped is removed here)', () => {
    for (const prefix of CRM_PAGE_PREFIXES) {
      expect(pages.some((page) => page.pathname === prefix || page.pathname.startsWith(`${prefix}/`))).toBe(true)
    }
  })

  it('ships its API routes under the guarded API prefix only', () => {
    const api = path.join(moduleDir, 'api')
    const routes: string[] = []
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name === 'route.js')
          routes.push(`/customers/${path.relative(api, dir).split(path.sep).join('/')}`)
      }
    }
    walk(api)
    expect(routes.length).toBeGreaterThan(10)
    expect(routes.filter((route) => !isCrmApiPath(route))).toEqual([])
  })
})
