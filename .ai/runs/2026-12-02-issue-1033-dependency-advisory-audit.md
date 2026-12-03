# Run: December dependency advisory audit (#1033)

- **Trigger:** Cezar run (`om-auto-fix-issue`), issue #1033 labelled `cezar` by the owner, 2026-12-02.
- **Issue:** #1033. **Branch:** `chore/issue-1033-dependency-advisory-audit` (from `main` at `f8aa814f`).
- **Previous audits:** `.ai/runs/2026-11-21-issue-454-dependency-advisories.md`, `.ai/runs/2026-11-29-issue-927-*.md`.

## Goal

Audit every lockfile for advisories, file one deduplicated issue per vulnerable package with its upgrade path (skipping
what #741 and the Dependency Dashboard #731 already track), and fix the patch/minor upgrades with no API change in one PR.
A new dependency, a major upgrade or a `resolutions` override is Ask First.

## Steps and decisions

1. The issue names the skill `om-auto-audit-dependencies`; it is not installed in this repository (`.agents/skills`,
   `.ai/skills`), so the audit followed the procedure of #454: `yarn npm audit --all --recursive`, `yarn why`, npm
   publish dates against the 5-day `npmMinimalAgeGate`.
2. Lockfiles: one, `yarn.lock` (`git ls-files`).
3. Baseline on `main`: 8 packages with advisories (cross-spawn, engine.io, glob, minimatch, tar, uuid, websocket-driver,
   ws) plus deprecation notices; 29 open Dependabot alerts (#89–#118), all newer than the 23 alerts #741 counted on
   2026-11-25. No open issue or PR named any of the eight packages.
4. Fixed here, lockfile only (`yarn up -R`, each version inside the consumer's declared range and older than 5 days):

   | Package | From → to | Advisories fixed | Consumer and range |
   |---|---|---|---|
   | `engine.io` | 6.6.11 → 6.6.13 | 1250824 (high, alert #91) | `socket.io` 4.8.4 `~6.6.0` (← `react-email` dev server) |
   | `socket.io-adapter` | 2.5.8 → 2.5.9 | (moves its `ws` to `^8.23.0`) | `socket.io` |
   | `ws` | 8.21.3, 8.22.0 → 8.23.0 | 1251030 (high, alert #94) | `^8` ranges; 8.23.1 is still in quarantine |
   | `websocket-driver` | 0.7.5 → 0.8.1 | 1251024, 1251025 (critical), 1251026, 1251046, 1251047 (alerts #95–#97, #99, #100) | `faye-websocket` 0.11.4 `>=0.5.1` (← `@firebase/database` ← `firebase-admin` ← `@open-mercato/channel-fcm`) |
   | `websocket-extensions` | 0.1.4 → 0.3.0 | (pulled by `websocket-driver` 0.8.1, `>=0.2.0`) | `websocket-driver` |
   | `glob` (13.x copy) | 13.0.6 → 13.0.7 | 1250742 for that copy (alert #89 partly) | `^13` ranges |
   | `tar` | 7.5.22 → 7.5.24 | 1251118 (alert #110) | `node-gyp` 13.1.0 `^7.5.7` |

   `websocket-driver` 0.8 is a 0.x minor: its changelog lists security fixes and one behaviour change, draft-75/76
   protocols now off by default (`allowDrafts`). `faye-websocket` is used here only as a client by the Firebase Realtime
   Database SDK, which speaks hybi (RFC 6455), so no API we reach changes. `faye-websocket` 0.12.0 itself requires
   `>=0.8.0`. Smoke: `faye-websocket` loads and creates a 0.8.1 client driver; `socket.io` (with engine.io 6.6.13,
   ws 8.23.0) starts and closes a server.
5. Not fixed, one issue each (Ask First or blocked by the age gate):
   - #1040 `cross-spawn` 7.0.6 (critical, Windows-only): in range (`^7.0.6`), but every 7.1.x is younger than 5 days;
     the gate was not bypassed with `--no-time-gate`. Lockfile-only bump from 2026-12-04.
   - #1041 `tar` (14 advisories left): only `tar` 8 fixes them; `node-gyp` latest still asks `^7.5.7`. Recommendation:
     dismiss as unreachable (install-time headers tarball only) and wait for `node-gyp`.
   - #1042 `minimatch` 9.x/10.x (dev tooling): fixed only in 11.0.8. Recommendation: `typescript-eslint` 8.74 via
     Renovate (#731 group), no resolution.
   - #1043 `glob` 10.5.0 / 13.0.7 (dev tooling): fixes need majors. Recommendation: no resolution, dismiss as unreachable.
   - #1044 `uuid` 9.0.1 via `firebase-admin` 13 (platform `channel-fcm`): fix needs `firebase-admin` 14; the Google
     clients call only `uuid.v4()` (checked in `google-gax` and `teeny-request` builds). Recommendation: upstream.
6. Deprecation notices (not advisories) were not filed: `@react-email/components`, `@simplewebauthn/types`, `arctic`
   and `eslint` 9 are on the Dependency Dashboard #731; the rest (`@opentelemetry/*` trace packages,
   `@oslojs/*` under `arctic`, `@smithy/core`, `node-abort-controller`, `node-domexception`, `whatwg-encoding`) are
   transitive and move with their parents.

## Files changed

- `yarn.lock`, this run log.

## Commands and results

- `yarn npm audit --all --recursive` before: advisories in 8 packages (2 critical, 23 high, 6 moderate rows).
- After the bumps: `cross-spawn` 1250823; `glob` 1250742 (10.5.0), 1250818 (13.0.7); `minimatch` 1244623, 1251034;
  `tar` 1251052, 1251100–1251107, 1251110–1251117; `uuid` 1119441 — all covered by #1040–#1044.
- `yarn verify` (full run after all bumps): all 25 steps passed.
- Integration: no test added or edited; the change touches no app route, command or page.

## Open problems / next steps

- Owner decisions on #1041–#1044; #1040 can be done by any run from 2026-12-04.
- The skill `om-auto-audit-dependencies` named by the issue does not exist here; the audit procedure above is the
  manual equivalent.
