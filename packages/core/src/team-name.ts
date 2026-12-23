// The comparable form of a team name (fixture import spec REQ-FI04, DD-FI03; `.ai/specs/2026-12-19-vereino-fixture-import.md`):
// the fixture key of `activities` and the opponent lookup of `groups` (`findExternalTeamsByNames`) both match names in
// this form, so "Orzeł Wólka", "orzel  wolka" and "ORZEŁ-WÓLKA" are one team. Pure: runs on the server and in the browser.

/**
 * NFKD, combining marks dropped, lowercase, every run of characters other than letters and digits folded to one space,
 * trimmed. `ł` has no decomposition in Unicode, so it is mapped to `l` explicitly (Polish club names use it often).
 */
export function normalizeTeamName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}
