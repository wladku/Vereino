// The new app style switch (`.ai/specs/2026-12-30-vereino-new-app-style.md`, DD-VS07; #2162): one instance variable
// `VEREINO_STYLE_REFRESH` = `off` (default) | `member` | `all`. The proxy names the surface of every page request
// (`panel` for `/backend/**`, `member` for every other page) and the root layout writes the class `vr` and
// `data-surface` on `<html>` only when the switch covers that surface. Pure: the app passes the environment value and
// the request path.

/** The values of `VEREINO_STYLE_REFRESH`. */
export const STYLE_REFRESH_MODES = ['off', 'member', 'all'] as const

export type StyleRefreshMode = (typeof STYLE_REFRESH_MODES)[number]

/** The two surfaces the new look covers: the member and public pages, and the panel. */
export type StyleSurface = 'member' | 'panel'

/** The request header the proxy sets and the root layout reads. */
export const STYLE_SURFACE_HEADER = 'x-vereino-surface'

/** The class on `<html>` that switches the scoped token values on (`html.vr[data-surface=…]`). */
export const STYLE_REFRESH_CLASS = 'vr'

/** The parsed switch: its mode, and the raw value when it was not a known one (the server warns and runs `off`). */
export type StyleRefresh = { mode: StyleRefreshMode; unknownValue: string | null }

/** Reads the switch: unset or empty is `off`; case and spaces are ignored; anything else is `off` with its raw value. */
export function parseStyleRefresh(value: string | null | undefined): StyleRefresh {
  const normalized = (value ?? '').trim().toLowerCase()
  if (normalized === '') return { mode: 'off', unknownValue: null }
  const mode = STYLE_REFRESH_MODES.find((candidate) => candidate === normalized)
  return mode ? { mode, unknownValue: null } : { mode: 'off', unknownValue: value as string }
}

/** The surface of a page path: `/backend` and everything under it is the panel, every other page the member surface. */
export function styleSurfaceOf(pathname: string): StyleSurface {
  return pathname === '/backend' || pathname.startsWith('/backend/') ? 'panel' : 'member'
}

/** Whether the switch gives a surface the new look: `member` covers the member surface, `all` both. */
export function styleRefreshCovers(mode: StyleRefreshMode, surface: StyleSurface): boolean {
  return mode === 'all' || (mode === 'member' && surface === 'member')
}

/** A surface header value as the root layout reads it: only `panel` and `member` are surfaces, anything else none. */
export function styleSurfaceFromHeader(value: string | null | undefined): StyleSurface | null {
  return value === 'panel' || value === 'member' ? value : null
}

/**
 * The attributes the root layout writes on `<html>`: the `vr` class and `data-surface` when the switch covers the
 * request's surface, nothing otherwise (the app then renders exactly as before).
 */
export function styleRefreshHtmlAttributes(
  mode: StyleRefreshMode,
  surface: StyleSurface | null,
): { className?: string; 'data-surface'?: StyleSurface } {
  if (surface === null || !styleRefreshCovers(mode, surface)) return {}
  return { className: STYLE_REFRESH_CLASS, 'data-surface': surface }
}
