# Google Play phase 1: store requirements in the web app (#1191)

- **Date:** 2026-12-05
- **Agent / tool:** Claude Code (Opus 5.5) through cezar, `om-auto-fix-issue` (feature route, spec already merged)
- **Trigger:** issue #1191 labelled `cezar` (cezar run `d13021ec-2781-44ae-9d66-afa58da3026d`)
- **Spec / issue / branch:** `.ai/specs/2026-12-03-vereino-google-play-android-app.md` phase 1 (E40-S02), issue #1191, epic #1118, branch `feat/issue-1191-store-requirements-web-app`
- **Status:** completed

## Goal

Build phase 1 of the Google Play spec: the web-app parts the store requires — Digital Asset Links, the club finder
`/find-club`, Vereino's `/privacy` and `/account-deletion` pages, the TWA flag ("Another club?" on a club's sign-in page,
install entry hidden) and `club_core list-origins` — with TEST-GP01…GP04.

## Steps

1. Duplicate guard: no other queued or running run for #1191. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Checked the Ask First items: Q-GP04 (the three system-scope callers) approved by the owner on #1119 (2026-12-05,
   `OWNER` comment); no migration, no dependency.
3. Pure helpers `club_core/lib/store-app.ts` (asset links statement, finder label/target/`next` guard, last club, TWA
   flag, origins) with unit tests at 100 %.
4. Routes: `src/app/.well-known/assetlinks.json/route.ts`, `GET /api/club_core/club-finder` (rate limit 20/min/client,
   instance host only, error codes `club_finder_label_invalid`, `club_finder_not_found`).
5. Pages: `/find-club` (client `ClubFinder`), `/privacy`, `/account-deletion` (shared `VereinoDocument`), instance
   manifest `id`/`start_url` `/find-club`, landing page links, sign-in page links ("Vereino privacy policy" always,
   "Another club?" inside the app on a club host).
6. TWA flag (`components/twa-flag.ts`) adopted by `WebAppClient`; it hides the install entry and the iPhone hint.
7. `club_core list-origins [--json]` through `services/store-app.ts` and `listLiveClubSlugs` in `data/queries.ts`.
8. `AGENTS.md` exception lines (Q-GP04), isolation inventory entry (exempt, sessionless, label only), env examples,
   en/pl catalog texts, spec changelog file.
9. Integration tests TEST-GP01…GP04; E31-S01 updated for the instance manifest's new start URL.

## Decisions

- The finder lookup answers for every live club (published or not), as TEST-GP02 of the spec requires; it returns only
  the origin computed from the label. Off the instance host it answers 404 like an unknown label.
- `/find-club` on a club's address redirects to the instance's address (keeping a guarded `next`); on a one-club
  instance (no club domain) it goes to `/login`; an unknown host is not found.
- `?next=` may carry the placeholder `{club}`, replaced by the found label: the privacy policy's "Your club's privacy
  notice" uses `/find-club?next=/p/{club}/privacy`, since the club is not known before the finder.
- Typed label → club `/login`; the "last club" button → club `/club` (Today, or its sign-in without a session). An app
  launch (the launch referrer) with a stored last club opens it at once (J-GP01 step 4).
- The TWA flag is set by the launch referrer or by the one-time `vereino_twa=1` parameter on any origin; prefix match
  `android-app://org.vereino.app` also covers the staging package `org.vereino.app.staging`.
- `/privacy` and `/account-deletion` render on any host (static, name no club). The publisher and the operator address
  come only from env (`VEREINO_STORE_PUBLISHER_NAME`, `VEREINO_OPERATOR_CONTACT_EMAIL`); without them a neutral
  fallback text is shown.
- The "Vereino privacy policy" link is shown below every sign-in form (REQ-GP05 names the sign-in page).
- The spec status line stays as is (phase recorded in the changelog file only).

## Files changed

See the PR diff; main files: `club_core/lib/store-app.ts`, `club_core/api/club-finder/route.ts`,
`src/app/.well-known/assetlinks.json/route.ts`, `club_core/frontend/{find-club,privacy,account-deletion}/`,
`club_core/components/{ClubFinder,VereinoDocument,TwaOtherClubLink,twa-flag,WebAppClient,ClubLanding}.tsx`,
`src/app/login/page.tsx`, `src/app/manifest.ts`, `club_core/cli.ts`, `club_core/services/store-app.ts`,
`club_core/data/queries.ts`, i18n, `AGENTS.md`, env examples, isolation inventory, tests.

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — ok; `yarn typecheck:qa` — ok.
- `npx jest src/modules/club_core/lib --coverage` — 31 suites, 351 tests passed, 100 % on the changed files.
- `yarn lint` (changed paths) — 0 errors after fixes (set-state-in-effect, autofocus, deprecated `FormEvent`,
  `@mikro-orm` import in `cli.ts` moved into `services/store-app.ts`).
- `yarn glossary:check` — first run flagged the retired term "zajęcia" in the Polish privacy text; replaced by "terminy".
- `yarn test:integration:vereino --filter TEST-GP01` — first run: the asset links assertions passed, the CLI check failed
  (`Expected: ArrayContaining [...] Received: null`): `list-origins --json` printed a bare array and the `mercato`
  fixture reads the last line starting with `{`. Changed the output to `{"origins":[…]}`; rerun: 1 passed.
- `--filter TEST-GP02` — 3 passed. `--filter TEST-GP03` — 1 passed.
- `--filter TEST-GP04` — first run failed (`Expected: true Received: false` on the `vereino_twa=1` hop): Chromium
  drops the `android-app://` referrer given to `goto`. The test now sets `document.referrer` for the launch navigation
  by an init script (lesson `playwright-goto-drops-non-http-referrer`); rerun: 2 passed.
- `--filter E31-S01` (manifest assertion updated) — 4 passed; `--filter TEST-M03` (landing page) — 3 passed.
- `yarn verify` — all 25 steps passed. `yarn guard` — no blocking findings (warning: `AGENTS.md` changed, the Q-GP04
  exception lines).

## Open problems

- The privacy policy and deletion texts wait for the lawyer (Q-GP11, Q-GP12) before the store release.
- The instance manifest's `id` changed from `/club` to `/find-club` (spec *Compatibility*); a web app installed from the
  instance address (maintainers only) is a different app id afterwards.

## Lessons

- `playwright-goto-drops-non-http-referrer`, `cli-json-flag-prints-an-object-line`.

## Next steps

- Phase 2 (E40-S03): "Usuń konto" and the `/account-deletion` button switched to it.
