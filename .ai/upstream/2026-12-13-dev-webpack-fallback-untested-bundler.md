---
title: "bug(create-app): yarn dev falls back to webpack, which no check keeps working"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/12486"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13). Code points:

- `packages/create-app/template/scripts/dev-inotify-limits.mjs:46-48`: with `OM_DEV_BUNDLER` unset/`auto` and inotify limits that cannot be raised, `resolveDevBundlerDecision` picks webpack. `scripts/dev.mjs:518-528` then sets `OM_DEV_BUNDLER=webpack` and continues. It prints a warning, so it is not silent, but it starts a bundler that no check covers. This was added on purpose by #5586 for sandboxes whose host kernel limits cannot change.
- Under webpack, the app has to compile a graph that only Turbopack is exercised on:
  - `next.config.ts:142-150`: the webpack hook strips `node:` for the server compiler only (`isServer`), while `turbopack.resolveAlias` covers both;
  - `packages/ui/src/backend/schedule/ScheduleCalendar.tsx:3` imports `react-big-calendar/lib/css/react-big-calendar.css` from a transpiled package (a global CSS import outside the app);
  - open #9822: server-only preview loaders reach the client bundle; `/login` answers 500 under webpack dev (fix PR #10571, open).
- Vereino hit the fallback in a clean-clone run on a scaffold refresh of 0.10.1 (#808): `instrumentation.ts` crashed, client code reached `node:crypto`, and webpack rejected the calendar CSS.
- **A fresh-app repro is still needed** for the `node:`/CSS items on current `main`: with low limits (or `OM_DEV_BUNDLER=webpack`), run `yarn dev` and request `/login` and a backend page that renders `ScheduleCalendar`. Only #9822 is confirmed upstream.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "webpack fallback inotify", "OM_DEV_BUNDLER", "webpack dev". Found #5586 (the fallback), #6133 (closed, CLI could not select webpack), #9822 (one webpack break, open). No issue about the fallback landing on an unverified bundler.

## Vereino workaround

#808, lesson `dev-runner-no-silent-webpack-fallback`; CONTRIBUTING.md patch row `packages/app/scripts/dev.mjs`. `resolveDevBundlerDecision` returns Turbopack for `auto`, so `yarn dev` stops and names `yarn dev:fix-wsl-watchers`; webpack only as an explicit `OM_DEV_BUNDLER=webpack`. Drop the patch when upstream either covers webpack in CI or stops falling back.

## Text to file

**Title:** bug(create-app): `yarn dev` falls back to webpack, which no check keeps working

## Summary

Since #5586, `yarn dev` in a standalone app switches to `next dev --webpack` when Linux inotify limits are too low and cannot be raised (warning in the log). CI, integration tests and production builds all use Turbopack, so nothing keeps the app compiling under webpack. When the fallback triggers, the developer gets a 500 or a compile error instead of the clear preflight message. #9822 is one such break (server-only preview loaders in the client graph). Other likely suspects: the webpack hook strips `node:` only for the server compiler (`next.config.ts`), and `@open-mercato/ui` imports `react-big-calendar` CSS from `ScheduleCalendar.tsx`.

## Steps to reproduce

1. Fresh app from `create-mercato-app`, Linux with inotify limits below `DEFAULT_INOTIFY_LIMITS` and no password-less sudo (or `OM_DEV_BUNDLER=webpack`).
2. `yarn dev`: the log shows `▲ Next.js … (webpack)`.
3. Request `/login`, then a backend page with the schedule calendar.

## Expected result

Either the fallback bundler works (a CI job runs `next dev --webpack` or `next build --webpack` on a fresh app and requests a few pages), or `yarn dev` stops with the preflight message and leaves webpack as an explicit opt-in.

## Actual result

500 on `/login` (#9822). Further compile errors are expected from the client-side `node:` imports and the global CSS import.

## Environment

- Version or branch: `main` (`f49ec5126`); seen on a 0.10.1 scaffold
- Module or area: create-app template (`scripts/dev.mjs`, `scripts/dev-inotify-limits.mjs`, `next.config.ts`), `@open-mercato/ui`

## Suggested fix

- Add a webpack smoke job (fresh app, `next build --webpack` or `next dev --webpack`, request `/login` and one backend page) so the fallback #5586 relies on stays working. Or:
- Make the fallback opt-in (`OM_DEV_BUNDLER=webpack`) and keep the preflight failure as the default, naming `yarn dev:fix-wsl-watchers`.
- Apply the `node:` rewrite for the client compiler too, and move the calendar CSS import to the app (or a CSS entry that webpack accepts).
