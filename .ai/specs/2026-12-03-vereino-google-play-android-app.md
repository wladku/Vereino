# Vereino on Google Play: the installed web app packaged as an Android app (TWA)

**Date**: 2026-12-03
**Status**: In progress (close-out #1644, 2026-12-16: phases 1–4 are on `main`; left: GP-AC-01, GP-AC-03, GP-AC-09, GP-AC-10 and the Play Console half of GP-AC-13, on a device, in Play Console and on production) — epic E40 (#1118), story E40-S01 (#1119), decision D-055 (PR #1117); Q-GP01…Q-GP05 answered by the owner on 2026-12-05 (#1119); Q-GP11 and Q-GP12 wait for the lawyer batch and block the store release only

> Use om-spec-writing for the process. This spec is design-only: nothing is built in its PR.
>
> Related: D-055 (`research/decisions/D-055-android-app-on-google-play.md`, open PR #1117), D-045 (installable web app, `research/decisions/D-045-installable-web-app.md`; built in #873 and #906 without a feature spec), D-036 (`vereino.org` and club subdomains), D-053 and its spec `implemented/2026-12-02-vereino-web-push-notifications.md` (open PR #1102, epic E38 #1076), D-054 and its spec `implemented/2026-12-02-vereino-guardian-account-across-clubs.md` (open PR #1103, epic E39 #1077), the many-clubs spec (`2026-11-22-vereino-many-clubs-one-instance.md`: one club = one tenant, host-only sessions, cross-club host redirect), the social sign-in spec (`2026-10-27-vereino-social-sign-in.md`, DD-S07: one shared callback on `APP_URL`), the people life cycle spec (`implemented/2026-11-14-vereino-people-life-cycle-and-data-entry.md`: departure requests, `people.persons.depart`, closing the account, DD-L06/DD-L07 erasure), the VPS spec (`2026-11-29-vereino-own-vps.md`: Caddy on-demand TLS, `/etc/vereino/*.env`), the key store spec (`2026-11-26-vereino-key-store-and-key-inventory.md`, #740: `docs/compliance/key-inventory.md`), the pilot club seed (`implemented/2026-11-30-vereino-pilot-club-seed.md`), D-047 (the fictional KS Victoria on staging), R10 and D-022 (own account from 16 by default).
>
> Code read: `packages/core/src/club-url.ts` (`clubDomain`, `clubOrigin`), `club_core/lib/club-host.ts` (`requestHost`, `clubHostHome`, the cross-club redirect, pages kept on `APP_URL`), `club_core/services/request-club.ts`, `club_core/services/public-site.ts` (`clubForHost`, `isKnownHost`), `club_core/lib/tls-ask.ts`, `club_core/components/ClubLanding.tsx`, `club_core/lib/sign-in-club.ts`, `app/manifest.ts`, `club_core/services/web-app.ts` and `club_core/lib/web-app.ts` (the per-host manifest: `id` and `start_url` `/club`, `scope` `/`), `app/app-icon/[size]/route.tsx`, `public/sw.js`, `club_core/components/WebAppClient.tsx` (install prompt and iPhone hint), `src/proxy.ts` (CSP, `.json` excluded from the page matcher), `foundation/services/session-issuer.ts` (host-only cookies), `foundation/api/identity/[provider]/deletion/route.ts` and `foundation/frontend/identity/deletion/page.tsx` (the Facebook data deletion callback and status page), `people/data/entities.ts` (`DepartureRequest`), `people/api/me/departure-requests/route.ts`, `people/frontend/club/profile/leave/page.tsx`, `club_core/frontend/p/[clubSlug]/privacy/page.meta.ts` and `club_core/lib/privacy-notice.ts`, `deploy/vps/Caddyfile`, `deploy/vps/env/app.env.example`, `.github/workflows/release.yml` and `deploy.yml`.
>
> Identifiers: decisions `DD-GP01…`, requirements `REQ-GP01…`, journeys `J-GP01…`, tests `TEST-GP01…`, acceptance `GP-AC-01…`, questions `Q-GP01…`.

## TLDR

Clubs and guardians look for apps in the store, and "find Vereino on Google Play" is easy to say at a club meeting (D-055). This spec packages the installed web app (D-045) as **one Android app "Vereino"** (package `org.vereino.app`) built as a **Trusted Web Activity** with Bubblewrap: no second code base, the web app's screens run full screen inside a small Android package. The spec settles what D-055 left open:

1. **Store origin (DD-GP01, Q-GP01: O2, owner 2026-12-05).** A TWA trusts a fixed list of origins and has no wildcard, while each club is its own origin `{club}.vereino.org` (D-036). The recommended design keeps the club origins: the app starts at `app.vereino.org` (a new club finder, REQ-GP02), and its trusted origin list is `app.vereino.org` plus every live club origin, regenerated at each app release. A club that joins after the last release works in the app at once, with Chrome's slim address bar until the next release. The alternative the issue named as the default, one origin serving every club, would supersede D-036 §3 (each club its own origin for cookies, storage and the service worker) and rework D-054's per-host switch; the spec compared both and the owner chose O2 on 2026-12-05 (O1 rejected).
2. **Digital Asset Links (DD-GP03).** `/.well-known/assetlinks.json` is answered on every known host from two environment variables; the app signing key stays with Play App Signing, the upload key lives in a GitHub environment secret with its copy in the owners' password managers and a row in the key inventory (#740).
3. **Account deletion (DD-GP06, Q-GP03 approved as designed, owner 2026-12-05).** "Odejście z klubu" is a request the club may decline and the deletion request is staff-only, so neither meets Google Play's rule. The recommended design adds a self-service **"Usuń konto"** that closes the signed-in person's own login at once (the club keeps the club records it is the controller of) and may file an erasure request to the club, plus a public page `app.vereino.org/account-deletion`.
4. **Store requirements in the web app:** a Vereino-level public privacy policy `app.vereino.org/privacy` that points to each club's notice, and a fictional demo club with a review account on production holding fictional data only (DD-GP09).
5. **Notifications (DD-GP08):** D-053's push reaches the app through Chrome's notification delegation (Bubblewrap `enableNotifications`); the Android 13+ permission prompt follows D-053's "Włącz powiadomienia" tap; tested on a real Android phone.
6. **Store listing (DD-GP10):** Polish texts, icon 512 px, feature graphic 1024×500, phone screenshots from the demo club, Data safety answers (⚠ lawyer batch), target audience 18+.

Four phases: (1) store requirements in the web app, (2) "Usuń konto", (3) the Android package and its release flow to the internal testing track, (4) notifications in the app, the listing and the closed test. No new module and no migration are planned; Bubblewrap is a new build tool outside the yarn workspaces (Q-GP02, approved by the owner on 2026-12-05). The App Store stays out (D-055).

## Problem Statement

- **People look in the store.** A guardian asked to "install Vereino" searches Google Play. Today they find nothing and must be told to open the club address and add it to the home screen (D-045), a step many skip.
- **The store has rules the web app does not meet yet:**
  - **Account deletion.** An app that lets users create an account must let them delete it inside the app and through a public web page; the Data safety form asks for that link (Google Play's app account deletion requirements, policy answer 13327111). In Vereino a member can only *ask* to leave a club (`/club/profile/leave`); the club decides and may decline (`DepartureRequest.status = declined`), and the deletion of data is staff-only (DD-L06). The Facebook deletion page tells people to contact the club (`foundation/i18n/pl.json`).
  - **Privacy policy.** The listing needs one public, stable privacy policy URL. Vereino has only a notice per club (`/p/{slug}/privacy`); there is no Vereino-level page.
  - **Review access.** Google's reviewers need a working sign-in in a club with no real data. The fictional KS Victoria lives on staging only, and the store app opens production.
- **The origin model collides with TWA.** A TWA opens full screen only on origins listed in the package and verified by Digital Asset Links, with no wildcard. Every club is its own origin (D-036), new clubs appear every week (the VPS spec allows 40 new hosts per 7 days), and sessions are host-only with a cross-club redirect (many-clubs spec).
- **Push.** D-053 brings web push to the installed web app. Inside a TWA the notification must be delegated to the Android app, and Android 13+ needs the app's own runtime permission.

## Overview and Success Measures

- **Primary outcome:** within 60 days of the production release, the app's active installs (Play Console) reach at least 30 % of the pilot clubs' active guardians and coaches (pilot register counts), with no store-policy rejection open.
- **Leading indicators:** Play Console installs per week; share of club origins in the current release's trusted list (target ≥ 95 % of live clubs); number of "Usuń konto" uses and their completion; Play review outcome on first submission.
- **Baseline:** 0 store installs. The share of Android users among guardians is unknown — measurement plan: the owner asks the pilot clubs' coordinators at the closed test (no new tracking in the web app).
- **Market / product reference:** Google's own TWA guidance and Bubblewrap; Twitter Lite, OYO and Trivago shipped TWAs of their PWAs; PWABuilder (Microsoft) packages PWAs as TWAs with Bubblewrap under the hood. Adopted: one TWA per product, Play App Signing, `assetlinks.json` with the Play app signing certificate only (production; #1239), notification delegation, Custom Tabs fallback. Rejected: Capacitor or a WebView wrapper (a second runtime, no Chrome service worker or web push, a second code path), React Native or Flutter (a second code base, D-055), one app per club (D-055: one app for all clubs; dozens of listings to maintain).

## Goals

- **REQ-GP01** — One Android app "Vereino" on Google Play, package `org.vereino.app`, built as a Trusted Web Activity from the web app's manifest and icons. Every screen, rule and datum stays the web app's; a web release needs no app release.
- **REQ-GP02** — Club finder: `https://app.vereino.org/find-club` (the app's start URL) lets a person type the club address (the label in `{club}.vereino.org`) or open the last club used on this device, then continues to that club's sign-in or Today page. A person with a session in the last club goes straight to `/club` there. The path is new: `/start` is taken by the platform's start page (`src/app/start/page.tsx`).
- **REQ-GP03** — The app trusts `app.vereino.org` and every live club origin at release time; the list is regenerated and checked at each app release. Navigating to a club origin not in the list keeps working in the app with Chrome's address bar shown.
- **REQ-GP04** — `GET /.well-known/assetlinks.json` answers on every known host (the instance host, the bare domain and every live club host) with the Digital Asset Links statement for the configured package and certificate fingerprints, and 404 when the package is not configured or the host is unknown.
- **REQ-GP05** — A Vereino-level public privacy policy at `https://app.vereino.org/privacy` (Polish and English) describes the app, Vereino's role (processor for the clubs, controller of its own operation data), the data the app handles, and links to each club's notice through the club finder; it is linked from the club finder, the sign-in page and the store listing.
- **REQ-GP06** — A signed-in person deletes their own Vereino account in the app: `/club/profile/delete-account` ("Usuń konto"). Deleting closes their login in this club at once (sessions, tokens, social sign-in links, push subscriptions and the auth user removed) and, if ticked, files an erasure request to the club through the existing departure request (`erasure_requested = true`; adults only, since a minor's departure request is refused with `departure_request_minor`). The club keeps the club records it is the controller of under its retention rules, and the page says which. Q-GP03: approved as designed (owner, 2026-12-05).
- **REQ-GP07** — A public page `https://app.vereino.org/account-deletion` ("Usuwanie konta w aplikacji Vereino") names the app and its publisher (the publisher's name comes from configuration `VEREINO_STORE_PUBLISHER_NAME`, never from a committed file, D-055 §5), explains what is deleted and what is kept, offers "Zaloguj się i usuń konto" (club finder → club sign-in → REQ-GP06) and an operator e-mail address for a person who cannot sign in; no sign-in is needed to read it.
- **REQ-GP08** — (phase 4) A fictional demo club ("KS Demo Vereino", slug `demo-vereino`: `demo` is a reserved label that `create-club` refuses; #1194) on production with fictional data only and one review account (a guardian with two fictional children and a coach role), set up by an operator runbook and kept free of real people; its sign-in works without a second factor or e-mail code.
- **REQ-GP09** — D-053 push notifications reach a person who uses the app: the D-053 "Włącz powiadomienia" tap shows Android's permission prompt for the Vereino app (Android 13+), notifications appear as the Vereino app's, and a tap opens the notification's target inside the app. Verified on a real Android phone.
- **REQ-GP10** — Release flow: a CI workflow builds the Android App Bundle on demand, signed with the upload key in an owner-approved environment; the owner uploads it to the internal testing track, promotes it to closed testing and production in Play Console; version code and name follow DD-GP05.
- **REQ-GP11** — Inside the app the web app knows it runs in the TWA (DD-GP07: the launch referrer `android-app://org.vereino.app` on the finder, carried to the club origin by a one-time `vereino_twa=1` query parameter, kept in `sessionStorage` per origin): it hides the D-045 "Zainstaluj" entry and the install prompt, and shows "Inny klub?" on a club's sign-in page (a link to the club finder).
- **REQ-GP12** — The store listing (Polish first, English second), its graphics and the Data safety and content rating answers are kept in the repository under `docs/store/google-play/`, reviewed in a PR, and entered into Play Console by the owner. Target audience: 18 and over.

## Non-goals

- The App Store and any iOS package (D-055 §2). iPhone users keep the installed web app and web push.
- Any native screen, native API, offline data or second code base; Google Play Billing (Vereino sells nothing in the app).
- One store app per club, or a club-branded app.
- A Play Developer API upload from CI (a service-account key in CI); the owner uploads by hand (DD-GP05). Revisit after three releases.
- Changing D-036's per-club origin model or D-054's per-host sessions (the owner rejected option O1 of Q-GP01 on 2026-12-05).
- Deleting club records on a person's own click: erasure stays the club's decision under DD-L06/DD-L07; "Usuń konto" files the request only.
- Naming the Play publisher account anywhere in this repository (D-055 §5).

## Proposed Solution

The web app already has everything a TWA needs except four store rules. Phase 1 adds what the store requires to the web app itself, useful also without a store: the asset links statement, the club finder on the instance host, the Vereino privacy policy, the public account deletion page and the TWA flag. Phase 2 adds the self-service "Usuń konto". Phase 3 creates the Android package from the instance manifest with Bubblewrap, the origin list generator and the release workflow, and puts the first build on the internal testing track. Phase 4 turns on notification delegation, tests push on a real phone, sets up the demo club, and completes the listing, the Data safety answers and the closed test.

### Design Decisions and Alternatives

| ID | Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|---|
| DD-GP01 | **Store origin: keep per-club origins (O2).** Start URL `https://app.vereino.org/find-club`; trusted origins = `app.vereino.org` + every live club origin generated at each release (DD-GP04); a club newer than the release opens with Chrome's address bar until the next release. Q-GP01: O2 (owner, 2026-12-05) | No change to D-036, the many-clubs isolation (host-only cookies, cross-club redirect, per-origin storage and service worker), D-054's per-host switch, D-053's per-origin push subscriptions or the social sign-in handoff. Degrades gracefully: a new club is never broken; it shows a bar, and its notifications come from Chrome instead of the Vereino app (Chrome delegates notifications only for verified origins), which the release trigger of Q-GP10 bounds. A release is a CI run plus an upload (DD-GP05). | **O1: one origin `app.vereino.org` serves every club** (the default the issue suggested): member and panel pages on the instance host with the club taken from the session; sign-in on the instance host with a club choice; one cookie jar, storage and service worker for every club on the device | Supersedes D-036 §3 ("each club is its own origin") and the many-clubs cross-club redirect; every club page, API scope derivation and the `requestClub()` host rule would need a session-derived path; D-054's switcher would switch sessions inside one origin (its spec rejects a shared cookie, DD-GA04); one push subscription per device for all clubs. A large security-relevant rewrite for a cosmetic gain (no address bar for clubs newer than the last release). Offered as option O1 of Q-GP01; rejected by the owner on 2026-12-05. |
| DD-GP02 | **Club finder on the instance host** `/find-club`: a text field "Adres klubu" (`{label}.vereino.org` shown as suffix), "Ostatni klub" button from `localStorage` (`vereino.lastClubOrigin`, written by the finder itself after a successful lookup and re-checked with the lookup before each use, so no other page or parameter can set it), and links to the privacy policy and the account deletion page. The lookup `GET /api/club_core/club-finder?label=` answers `{ origin }` for a live club or 404, rate-limited; it returns no club name. | The app needs one fixed start URL; today the instance host shows a static "Find your club" text (`ClubLanding`) with no input. The lookup returns only what DNS and the TLS gate already reveal (whether a label is a live club) and the deterministic origin. | A list of all clubs to pick from | Enumerates every club; no club asked to be listed. The same reason keeps the club origins of DD-GP04 out of the public repository (M-17, #1241); only the signed bundle carries them, because Android needs them there. |
| | | | Find the club by the person's e-mail | Cross-tenant e-mail lookup, rejected by D-054 (DD-GA03). |
| DD-GP03 | **`/.well-known/assetlinks.json` on every known host**, built from `VEREINO_ANDROID_PACKAGE` and `VEREINO_ANDROID_CERT_SHA256`; the host check reuses `clubCorePublicSite.isKnownHost` (yes/no, today called only by the secret-guarded TLS gate, so this request-time caller is part of Q-GP04, approved by the owner on 2026-12-05) (comma-separated; production lists the Play app signing certificate only, never the upload certificate, so a leaked upload key cannot sideload a verified handler of the club origins; #1239); 404 when unset or for an unknown host; `Cache-Control: public, max-age=3600`; `Content-Type: application/json`. Implemented as an App Router route handler (`src/app/.well-known/assetlinks.json/route.ts`), or, if Next.js does not route the dotted folder, a rewrite in `next.config.ts` to `/api/club_core/asset-links`. | One statement serves every origin, so the per-release work is only the package's origin list. Env variables keep fingerprints out of the repository history and differ between staging and production. | A static file in `public/.well-known/` | One file for every environment; staging and a local test build need other fingerprints. |
| DD-GP04 | **Club origins from the operator as a private release input, never committed** (changed 2026-12-06 for security finding M-17, owner decision on #1223; #1241). The owner saves the output of `yarn mercato club_core list-origins` (new shell-only command; a new cross-tenant listing of every live club's public slug, like the approved `listKeyStoreTenants`, so part of Q-GP04, approved by the owner on 2026-12-05; prints origins only, never tenant ids) as the secret `ANDROID_TRUSTED_ORIGINS` of the release environment (`google-play`, `google-play-staging`) before a release; the release job writes it to a runner-private file and `scripts/android-origins.mjs` (unit-tested, 100 %) validates it (https, no path, no wildcard, one-label club origins, no duplicates, ≤ 500 entries with the instance origin it adds first) and writes `additionalTrustedOrigins` into the build's manifest. `yarn android:check` fails on any committed `android/trusted-origins*` file and `.gitignore` excludes it; the pull-request build trusts only the instance origin. Residual risk, accepted: the signed bundle on Play carries the list (Android needs it in the package), so an installed app reveals the live clubs of the release; the public repository and its history never do. | CI cannot and must not reach the production database. The command is shell-only, like the other operator commands of the many-clubs spec. A committed file would publish every live club, published or not, forever in git history: the enumeration DD-GP02 rejects. | Generate the list from a public endpoint at build time; or commit `android/trusted-origins.json` (the first design, built in #1193) | A public list of every club; enumerates clubs. The committed file had the same effect (M-17). |
| DD-GP05 | **Release by hand from a CI artifact.** Workflow `.github/workflows/android.yml`: on a PR touching `android/**` it builds an unsigned bundle (build check only); on `workflow_dispatch` by the owner it builds the signed `.aab` in the GitHub environment `google-play` (required reviewer: the owner) with the upload key from that environment's secrets and uploads it as a workflow artifact, kept 1 day (it carries the club origins; owner decision on PR #1254). The owner uploads it to Play Console: internal testing → closed testing → production. `versionCode` is a required input of the dispatch (the owner reads the last code in Play Console; the workflow refuses a code not greater than the one recorded in `android/released-versions.json`, which the release PR updates afterwards), so parallel PRs never race on it; Play refuses reused codes; `versionName` = the web app's release version (`release-please`) at the time. | No Play API credential in CI; the owner sees every release; the tracks give staged review. A store release is needed only when the origin list, icons, name, package config or Bubblewrap's target API level change. | Build and sign on the owner's laptop | Not reproducible, the key lives on one laptop. |
| | | | Upload with the Play Developer API from CI | A service-account key in CI with publish rights; deferred (Non-goals). |
| DD-GP06 | **Self-service "Usuń konto" closes the login, not the club records.** `DELETE /api/people/me/account` runs a **new command** `people.accounts.self_delete` for the caller's own person in this club. It cannot reuse `people.persons.close_account` as is: that command refuses while an active role, guardianship or membership remains (409 `account_has_purpose`, `people/commands/accounts.ts`), i.e. for every guardian. The new command shares that command's deletion steps (extracted to a helper in `people/lib` or `people/data`) and skips only the purpose check: sessions and API tokens ended, social identity links deleted, D-053 push subscriptions deleted (its user-deleted subscriber), the auth user removed; the person record, guardianships, roles in history, attendance and payments stay with the club (the controller) under its retention rules. All blockers are checked first; only then, in the same transaction, the departure request (when "Poproś klub o usunięcie moich danych" is ticked: `requester_kind = self`, `erasure_requested = true`, adults only) is filed and the login deleted, so a refused deletion leaves no request behind. Refused for: the club's last active administrator (the existing 422 `last_club_admin`), a person holding unsettled cash of a cash handover (409 `account_delete_blocked`, reasons listed); a minor with own login (R10) may delete their login, without the tick, and the guardians are notified. Q-GP03: approved as designed (owner, 2026-12-05) | Meets the store rule (the account is deleted in the app at once, the associated data is either deleted or kept with a disclosed legal reason) with little new surface: no migration; one new command reusing the deletion steps and the existing erasure request. The club keeps deciding erasure (DD-L06). | Make "Usuń konto" a departure request the club completes within 30 days and may not decline | The account would live on for up to 30 days and the club's decision is still needed; changes the existing decline rule for every departure request. Q-GP03 option (b); not chosen (owner, 2026-12-05). |
| | | | Self-service erasure of the person's club data | Erasure needs the club's retention checks (payments, contracts, R1) and an administrator (DD-L06); also wards' data. |
| DD-GP07 | **TWA flag in the web app.** Chrome sets `document.referrer = android-app://org.vereino.app` only on the launch navigation, which lands on the finder; `sessionStorage` is per origin. So the finder sets `sessionStorage['vereino.twa'] = '1'` on its own origin when the referrer matches, and appends `vereino_twa=1` to the club URL it opens; on the club origin `WebAppClient` stores the flag in that origin's `sessionStorage` and removes the parameter with `history.replaceState`. While set, the install entry and the iPhone hint are hidden and the club sign-in page shows "Inny klub?". The flag only changes presentation, never access. | One parameter on one hop; the referrer is what Chrome sets for a TWA launch. | `start_url` with `?source=twa` | Lost on the first in-app navigation; the club origins never see the start URL. |
| DD-GP08 | **Notifications by Chrome's notification delegation** (`enableNotifications: true` in Bubblewrap, which adds androidbrowserhelper's `DelegationService` and the `POST_NOTIFICATIONS` permission). D-053's own flow is unchanged: the tap on "Włącz powiadomienia" calls `Notification.requestPermission()`, which Chrome delegates to the app, which shows Android's prompt. | No second push service, no Firebase project of our own (D-055 §1). | Native Firebase Cloud Messaging in the package | A second push path and a second key set; D-055 rules it out. |
| DD-GP09 | **Demo club by runbook on production.** The operator creates club `demo-vereino` (`demo` is reserved, #1194) with the existing club commands, enters fictional data through the UI following `docs/ops/demo-club.md` (people from the `.example` and `600 000 0xx` conventions of the pilot seed), and creates the review account; the club is marked demo in the pilot register's notes; the review account has no second factor. `club_core seed-pilot` keeps refusing production. | The store reviewer opens the production app; staging is not reachable from it. A runbook needs no change to the seed's production refusal. | Allow `seed-pilot` on production for a club flagged demo | Weakens a safety refusal (Ask First); a later spec may add it. |
| | | | Point a separate review build at staging | Reviewers review the production build; Google refuses a listing whose app differs from the reviewed one. |
| DD-GP10 | **Listing in the repository.** `docs/store/google-play/` holds `listing.pl.md`, `listing.en.md` (title ≤ 30, short description ≤ 80, full description ≤ 4000 characters, checked by a test), `data-safety.md`, `content-rating.md`, the feature graphic source and PNG (1024×500) and the screenshot list; the icon PNG (512×512) is exported from `/app-icon/512`. | Reviewable text, a history of what was declared, and the lawyer reviews one file. | Edit only in Play Console | No review, no history. |
| DD-GP11 | **Fallback: Custom Tabs** (`fallbackType: customtabs`) when the phone has no browser that supports TWA. | Web push and passkeys keep working in a Custom Tab; a WebView has no service worker push. | WebView fallback | Breaks REQ-GP09 and sign-in cookies behaviour differs. |
| DD-GP12 | **Build tool: Bubblewrap CLI** (`@bubblewrap/cli`, Apache-2.0, Google Chrome Labs; v1.28.1 published 2026-12-01, active; not an "officially supported Google product") run with `npx @bubblewrap/cli@<pinned>` in CI and by the operator; JDK 17 and the Android SDK installed by the workflow. The Gradle project is generated by the pinned Bubblewrap from the committed inputs in `android/` (`twa-manifest.json`, `released-versions.json`, the icon; the club origins come from the environment secret `ANDROID_TRUSTED_ORIGINS` since #1241, DD-GP04) at every build (`scripts/android-build.sh`), not committed (#1193: an origin change stays a one-file PR and the build cannot drift from the manifest); Bubblewrap is **not** added to any yarn workspace. Q-GP02: approved (owner, 2026-12-05) | The reference tool for TWAs, maintained alongside androidbrowserhelper (Apache-2.0). | Hand-written Gradle project on androidbrowserhelper | More Android code to maintain by hand; same runtime library. |
| | | | PWABuilder (web service) | Uploads our package config to a third-party service; manual; uses Bubblewrap anyway. |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| App, TWA | The Android package `org.vereino.app` that opens the web app full screen in Chrome (or another TWA-capable browser) | `android/twa-manifest.json` | No TWA browser → Custom Tab (DD-GP11) |
| Instance origin | `APP_URL`'s origin, in production `https://app.vereino.org` (D-036 reserves `app`) | `APP_URL`, `requestHost()` = `instance` | — |
| Trusted origin | An origin in the package's list whose `/.well-known/assetlinks.json` names the package and a signing certificate | the release's `ANDROID_TRUSTED_ORIGINS` (DD-GP04) + REQ-GP04 | Unverified → Chrome shows the address bar (still usable) |
| Club label | The left-most label of `{label}.vereino.org` = the club's public slug | `club_core` | Unknown → finder says "Nie znaleźliśmy takiego klubu" |
| Last club | The origin of the last club used inside the app on this device | `localStorage` `vereino.lastClubOrigin` on the instance origin | Missing or stale → the finder field |
| Account (in this spec) | The person's login in one club: the auth user, its sessions, API tokens, social identity links and push subscriptions | `auth`, `foundation`, `web_push` | — |
| Club records | The person record and everything the club keeps about the person (roles history, guardianships, attendance, payments, consents) | `people`, `payments`, … | Kept on account deletion; erased only by the club (DD-L06) |
| BR-GP1 | "Usuń konto" never deletes club records; it closes the login and may file an erasure request | DD-GP06 | — |
| BR-GP2 | The club's last active administrator cannot delete their account | `people` (as `close_account`) | 422 `last_club_admin` |
| BR-GP3 | The asset links statement is the same on every known host and lists only the configured package | REQ-GP04 | Unset → 404 |
| BR-GP4 | The listing is for adults (18+); the app is not directed at children; wards' own logins (R10, from 16 by default) are disclosed in Data safety | D-055 §3 | — |
| BR-GP5 | The demo club holds fictional data only; no real person is ever entered into it | DD-GP09 | Found real data → the operator deletes the club and recreates it |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Anyone (no session) | Club finder, privacy policy, account deletion page, asset links | sessionless; instance host (asset links: every known host) | none |
| Signed-in member (adult or minor with own login) | "Usuń konto" for themself only | the caller's own auth user and person in the session's tenant and organization | `people.self` (the feature of `/club/profile/leave` and `/api/people/me/departure-requests`) |
| Club administrator | Sees the erasure request filed by "Usuń konto" in the existing departure requests; decides it | own club | existing `people.departures.*` |
| Operator | `club_core list-origins`, the demo club runbook, the release workflow | shell only / GitHub environment `google-play` | shell access; GitHub environment reviewer |

- **Trusted scope:** `DELETE /api/people/me/account` derives `tenantId`, `organizationId`, the user and the person from the session only; the body carries nothing but the erasure flag and the confirmation phrase.
- **System-scope lookups (Q-GP04, approved by the owner on 2026-12-05 on #1119; each added to the exception list in `AGENTS.md` with exactly what it returns):** (1) the club finder reads one public slug through the existing D-024 lookup (`clubCorePublicSite`) and returns only the deterministic origin or 404; (2) the asset links route calls `isKnownHost` for the request's host from a request without the TLS gate's secret header and returns only the fixed statement or 404; (3) the shell-only `club_core list-origins` lists every live club's public slug (a new cross-tenant listing, like `listKeyStoreTenants`) and prints origins only. None narrows to a tenant or reads anything further.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Module | Integration seam | Why |
|---|---|---|---|---|
| Manifest, icons, service worker | reuse | `club_core` (D-045) | `/manifest.webmanifest`, `/app-icon/[size]`, `public/sw.js` | Bubblewrap reads the instance manifest |
| Host classification, slug lookup | reuse | `club_core` | `requestHost`, `clubCorePublicSite` | Same rules as the TLS gate |
| Asset links, club finder, privacy and deletion pages, `list-origins` | extend | `club_core` | new routes and pages | `club_core` owns hosts and public pages |
| Account closing | extend | `people` + platform `auth` | new `people.accounts.self_delete` sharing the deletion steps of `people.persons.close_account` (`auth.users.delete`) without its purpose check | `close_account` refuses guardians (`account_has_purpose`) |
| Erasure request | reuse | `people` | `DepartureRequest` (`erasure_requested`) | Club decides (DD-L06) |
| "Usuń konto" page and route | extend | `people` | `/club/profile/delete-account`, `DELETE /api/people/me/account` | Next to "Odejście z klubu" |
| Push in the app | reuse | `web_push` (D-053) | none beyond D-053 | Delegation is in the package |
| Android package, release | new tooling | repository root `android/`, `scripts/android-origins.mjs`, `.github/workflows/android.yml` | Bubblewrap | No module |

No new module, no new table, no migration. If implementation finds a migration needed, it stops and asks (Ask First).

## Architecture and Data Flow

```text
Play Store ──install──▶ org.vereino.app (TWA, Bubblewrap)
   launch ─▶ https://app.vereino.org/find-club ──(last club?)──▶ https://{club}.vereino.org/club
                │ club-finder lookup                         │ host-only session (unchanged)
                ▼                                            ▼
        GET /api/club_core/club-finder              web app pages, D-053 push via
                                                    Chrome → DelegationService → Android notification
Chrome verifies each trusted origin:  GET https://<origin>/.well-known/assetlinks.json
                                      (package + Play signing and upload SHA-256)
"Usuń konto": /club/profile/delete-account → DELETE /api/people/me/account
              → people.accounts.self_delete: blockers first, then in one transaction
                [optional, adults] departure request (erasure_requested) + auth.users.delete
                (sessions, tokens, identity links; web_push subscriber when installed)
Release: operator `club_core list-origins` → secret ANDROID_TRUSTED_ORIGINS (env google-play) → android.yml
         (workflow_dispatch, env google-play) → signed .aab artifact → owner uploads to Play Console
```

- **Module boundaries:** `club_core` owns hosts and public pages; `people` owns the person's self-service; the package and its workflow are tooling outside the modules.
- **Extension points:** no installed page is replaced; `WebAppClient` (Vereino's own) gets the TWA flag; the club sign-in page gets the "Inny klub?" link inside the app only.
- **Compatibility:** D-045's manifest keeps its fields; the instance manifest gets `id` and `start_url` `/find-club` on the instance host only (the club hosts keep `/club`). No existing route changes; all new routes are additive (root `BACKWARD_COMPATIBILITY.md`: additive).

## User Journeys

### Journey J-GP01 — A guardian installs the app and signs in (phases 1, 3)

1. The guardian installs "Vereino" from Google Play and opens it; the app shows the splash (club-neutral Vereino icon) and loads `app.vereino.org/find-club`.
2. They type `orlik` (the label shown next to the field as `.vereino.org`) and tap "Dalej"; the finder answers the origin, stores it as the last club and opens `orlik.vereino.org/login?vereino_twa=1` full screen.
3. They sign in (password or Google/Facebook through the shared callback on `app.vereino.org`, both trusted) and land on Today. The app remembers the club.
4. Next launch: the app opens `orlik.vereino.org/club` directly.
5. Unknown label: "Nie znaleźliśmy takiego klubu. Sprawdź adres w wiadomości od klubu." 429 after 20 lookups per minute per IP: "Za dużo prób. Spróbuj za chwilę."
6. A club newer than the release: pages and sign-in work; Chrome shows the club address in a slim bar, and notifications of that club come from Chrome, not the Vereino app, until the next release.

### Journey J-GP02 — A guardian with children in two clubs (D-054)

1. Before D-054 ships: the guardian has one login per club. In club A's sign-in page inside the app, "Inny klub?" opens the finder; they type club B and sign in there. The app remembers the last club used. Both origins are trusted (when both clubs were live at release time).
2. After D-054 ships: the D-054 club switcher moves between the two club origins with its one-time handoff codes; both open full screen in the app. Nothing in this spec changes D-054.

### Journey J-GP03 — Deleting the account in the app (phase 2)

1. Profile → "Usuń konto". The page lists what is deleted (the login in this club, sessions, Google/Facebook links, notifications on this device) and what the club keeps and why (payments under accounting law, the club's attendance records) and offers the tick "Poproś klub o usunięcie moich danych".
2. They type "USUŃ" and tap "Usuń konto". Success: signed out, a page "Konto zostało usunięte" with a link to the club finder; an e-mail confirms it.
3. Refused for the last administrator: "Jesteś jedynym administratorem klubu. Najpierw nadaj tę rolę innej osobie." Refused with open cash: the reasons are listed.
4. Network error: the form keeps the tick and shows "Nie udało się usunąć konta. Spróbuj ponownie."

### Journey J-GP04 — Deleting from the web without the app (phase 1, completed in phase 2)

1. Someone opens `app.vereino.org/account-deletion` from the store listing; the page explains the steps and offers "Zaloguj się i usuń konto" and the operator e-mail.
2. The button opens the finder with `?next=/club/profile/delete-account`; after sign-in the person lands on J-GP03. Before phase 2 the button leads to "Odejście z klubu" and the e-mail.

### Journey J-GP05 — Notifications in the app (phase 4)

1. After D-053's Today card the guardian taps "Włącz"; Android shows "Zezwolić aplikacji Vereino na wysyłanie powiadomień?"; they allow.
2. A session moves; the notification appears with the Vereino icon; a tap opens the session inside the app.
3. They deny: D-053's denied state applies; inside the app its text names the phone's settings of the Vereino app instead of the browser's (`web_push.profile.state.deniedStoreApp`, #1300). A web page cannot open Android's settings, so there is no link.

### Journey J-GP06 — Release (phase 3)

1. Operator runs `yarn mercato club_core list-origins` on production, checks the output with `scripts/android-origins.mjs check-origins` and sets it as the `ANDROID_TRUSTED_ORIGINS` secret of the `google-play` environment; nothing is committed (DD-GP04). The list's first line `# YYYY-MM-DD` dates it; the release summary shows the date and warns when it is undated or older than one month (Q-GP10, #1296).
2. The owner runs the `android` workflow with the next `versionCode`, approves the `google-play` environment, downloads the signed `.aab` and uploads it to the internal testing track; testers install it; then closed testing; then production. A follow-up PR records the code in `android/released-versions.json`.

## UI and Interaction Contracts

Phone first (D29): every new page is designed at 375 px and works at desktop width. Public pages (`/find-club`, `/privacy`, `/account-deletion`) are frontend pages styled with Tailwind and `@vereino/ui` member components, like `ClubLanding` and `/p/[clubSlug]/privacy`; the member page follows `/club/profile/leave`. Reference guides: `.ai/guides/backend-ui.md` and its `frontend-and-design-system.md` reference.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/find-club` (instance host) | Club finder: "Adres klubu" field + "Dalej"; "Ostatni klub: {address}" button; links "Polityka prywatności", "Usuwanie konta" | `GET /api/club_core/club-finder` | `ClubLanding` (`club_core/components/ClubLanding.tsx`) | public shell of `ClubLanding`, `@vereino/ui` form field and button | loading (button spinner), not found, rate limited, error, success (navigate) | REQ-GP02 |
| `/privacy` (instance host) | Vereino privacy policy; "Polityka prywatności Twojego klubu" → finder `?next=/p/{slug}/privacy` | static i18n texts | `/p/[clubSlug]/privacy` | same layout as the club notice | static | REQ-GP05 |
| `/account-deletion` (instance host) | Explain deletion; "Zaloguj się i usuń konto"; operator e-mail | static | `foundation/frontend/identity/deletion/page.tsx` | same public layout | static | REQ-GP07 |
| `/club/profile/delete-account` | "Usuń konto": what is deleted and kept; tick "Poproś klub o usunięcie moich danych"; type "USUŃ"; destructive button | `GET /api/people/me/account` (blockers), `DELETE /api/people/me/account` | `/club/profile/leave` | member page shell of `/club/profile/*`, `@vereino/ui` destructive confirmation | loading, blocked (reasons), error, success (signed-out page) | REQ-GP06 |
| `/club/profile` | New entry "Usuń konto" under "Odejście z klubu" | — | `/club/profile` | existing list | — | REQ-GP06 |
| `/login` (club host, inside the app only) | Link "Inny klub?" → `app.vereino.org/find-club` | TWA flag | `/login` | existing | — | REQ-GP11 |
| Install entry and iPhone hint | Hidden inside the app | TWA flag | `WebAppClient` | existing | — | REQ-GP11 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Guardian / member (app) | unchanged member navigation; Profile → … → "Odejście z klubu", "Usuń konto" | none new | app → (last club) Today: 0 clicks; first time: finder → sign-in → Today: 2 steps |
| Store reviewer | as guardian in the demo club | — | finder `demo-vereino` → sign-in with the review account → Today |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| `/find-club` | No last club: only the field, with the hint "Adres znajdziesz w zaproszeniu od klubu" | single column, field and button full width at 375 px | autofocus on the field; Enter submits; error announced with `aria-live="polite"` |
| `/club/profile/delete-account` | — | single column; the destructive button full width at the bottom | the button enabled only after "USUŃ"; focus returns to the field on error; result announced |

### `/find-club` — Wybierz klub

```text
┌──────────────────────────────┐
│ [Vereino mark]               │
│ Wybierz swój klub            │
│ ┌──────────────┐             │
│ │ orlik        │.vereino.org │
│ └──────────────┘             │
│ Adres znajdziesz w zaproszeniu od klubu.
│ [            Dalej          ]│
│ ─────────────────────────────│
│ [ Ostatni klub: orlik.vereino.org → ]│
│ Polityka prywatności · Usuwanie konta │
└──────────────────────────────┘
```

- **Behavior:** the label is trimmed and lower-cased; invalid characters are refused client-side with the same rule as slugs; `?next=` is kept only if it is a path on the club origin starting with `/club/` or `/p/` (open-redirect guard); "Ostatni klub" shows the stored club address (the finder returns no name).
- **Localization:** `club_core.finder.*`, `club_core.vereinoPrivacy.*`, `club_core.accountDeletion.*` in `en.json` and `pl.json`.
- **Design-system and theming:** semantic tokens only; light and dark; no brand variant on text.

### `/club/profile/delete-account` — Usuń konto

```text
┌──────────────────────────────┐
│ ← Profil       Usuń konto    │
│ Usuniemy:                    │
│ • logowanie do KS Orlik      │
│ • połączenie z Google/Facebook│
│ • powiadomienia na telefonach│
│ Klub zachowa:                │
│ • dane płatności (przepisy)  │
│ • historię obecności (…)     │
│ [ ] Poproś klub o usunięcie  │
│     moich danych             │
│ Wpisz USUŃ, aby potwierdzić  │
│ [__________]                 │
│ [       Usuń konto        ]  │ (destructive)
└──────────────────────────────┘
```

- **Behavior:** the blockers are read on load; with a blocker the form is replaced by the reasons and a link to the club's contact; a minor sees that the guardians will be told.

## Data Models

N/A — no new entity, column or migration. Existing records used: `people_departure_requests` (`requester_kind = self`, `erasure_requested`), the platform auth user and sessions, `vereino_identity_links`, D-053's push subscriptions. Client-side only: `localStorage['vereino.lastClubOrigin']` on the instance origin, `sessionStorage['vereino.twa']` on each origin, and the one-time `vereino_twa=1` query parameter. New configuration (not data): `VEREINO_ANDROID_PACKAGE`, `VEREINO_ANDROID_CERT_SHA256`, `VEREINO_OPERATOR_CONTACT_EMAIL` (public, shown on `/account-deletion`); repository files `android/twa-manifest.json`, `android/released-versions.json`, `docs/store/google-play/**` (the Gradle project is generated at build time and not committed, DD-GP12).

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/.well-known/assetlinks.json` | none; known host only | — | 200 `[{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name, sha256_cert_fingerprints: [...] } }]` | 404 unset or unknown host | REQ-GP04 |
| `GET` | `/api/club_core/club-finder` | none; instance host only; rate limit 20/min/IP | `?label=` (slug rule, ≤ 63) | 200 `{ origin }` | 400 invalid, 404 unknown or not live, 429 | REQ-GP02 |
| `GET` | `/api/people/me/account` | auth + `people.self` | — | 200 `{ canDelete, blockers: [code], isMinor, canRequestErasure, hasSocialLinks }` | 401 | REQ-GP06 |
| `DELETE` | `/api/people/me/account` | auth + `people.self`; custom guarded command route | `{ confirm: "USUŃ" \| "DELETE", requestErasure: boolean }` | 200 `{ deleted: true }`; cookies cleared; event `people.account.self_deleted` `{ tenantId, organizationId, personId }` (no name, no e-mail) | 400 confirm, 422 `last_club_admin`, 409 `account_delete_blocked` `{ blockers }`, 429 (3/hour) | REQ-GP06 |
| command | `people.accounts.self_delete` | from the route | as above | audit log entry (no undo: a deleted login cannot be restored; the club can invite again) | refuses as above | REQ-GP06 |
| CLI | `yarn mercato club_core list-origins` | shell | `[--json]` | origins of live clubs, one per line | — | REQ-GP03 |

Per-method `metadata` and `openApi` on every route; the two `people` routes and the finder get their cross-club probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/{people,club_core}.json` (the finder and asset links are sessionless; their probes assert the same answer for both clubs' hosts). Error codes go to `people/lib/error-codes.ts` and `club_core/lib/error-codes.ts`. Contracts are additive; `people.account.self_deleted` is a new event (additive).

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `people.account.self_deleted` | `people` | `people` (post-commit) | notification and e-mail to the club administrators: "Osoba usunęła konto" (no data in the body, link to the person card); to the guardians when the person is a minor; confirmation e-mail to the person (sent to the address read before deletion) | outbox; at-least-once; the e-mails keyed by the event id |
| platform user deleted | `auth` | `web_push` (D-053), `foundation` identity links | subscriptions and links deleted | existing |
| departure request filed (with erasure) | `people` | existing notification to administrators | as today | existing |

No scheduled job.

## Security, Privacy, and Compliance

- **Authorization:** "Usuń konto" acts only on the session's own user and person; no id in the request. Feature check, never role names; the last-administrator check reads roles through the existing role service.
- **Tenant isolation:** the finder and asset links never narrow to a tenant and return no club data beyond the origin and the public name of a published club. `list-origins` is shell-only.
- **Asset links:** the statement only names our package; a wrong fingerprint only disables full screen (Chrome shows the bar), it never opens access.
- **Open redirect:** `?next=` on `/find-club` only accepts paths starting with `/club/` or `/p/`, applied on the found club origin.
- **Destructive action:** typed confirmation, rate limit, audit entry, e-mail confirmation; the session cookies cleared in the same response.
- **Data protection:** the event carries ids only; the confirmation e-mail address is read before deletion and not stored again. The club's records stay under its retention (DD-L07, R1) and the page says so (Google allows retention with a disclosed legal reason).
- **Children:** the listing is for adults (D-055 §3). Wards with their own login (R10, default from 16, never under 13) can use the app; the Data safety form says the app handles children's data entered by clubs and guardians (⚠ Q-GP11, lawyer batch).
- **Keys:** the upload key and its password live in the `google-play` environment secrets (`ANDROID_UPLOAD_KEYSTORE_B64`, `ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `ANDROID_UPLOAD_KEY_ALIAS`, `ANDROID_UPLOAD_KEY_PASSWORD`), never in the repository or logs; a copy in the owners' password managers; a row in `docs/compliance/key-inventory.md` (#740) with the reset path (Play Console upload key reset). The app signing key never leaves Play App Signing.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-GP01 | integration (API) | two clubs; env package + two fingerprints; then unset | `GET /.well-known/assetlinks.json` on the instance host, club A, club B, an unknown host | same JSON on the three known hosts with `application/json`; 404 unknown host; 404 when unset | REQ-GP04 |
| TEST-GP02 | integration (API + browser) | two clubs, one unpublished | `GET /api/club_core/club-finder` with A, unpublished B, unknown, invalid, 21 calls; browser `/find-club` at 375 px: type A → lands on A's `/login`; `?next=https://evil` ignored | origin for A and for unpublished B (no name in either); 404, 400, 429; the last club is stored only after a successful lookup and a tampered `localStorage` value is re-checked and dropped; redirect only to the club origin; en/pl; light/dark | REQ-GP02 |
| TEST-GP03 | UI | — | open `/privacy` and `/account-deletion` without a session at 375 px, en/pl | 200, headings, the operator e-mail, links to the finder; axe clean | REQ-GP05, REQ-GP07 |
| TEST-GP04 | UI | the finder opened with `referer` = `android-app://org.vereino.app` (Playwright `goto` option), and once without | type club A → follow the real navigation to A's `/login`, then `/club` | with the launch referrer: A's URL carries `vereino_twa=1` once and loses it after load, the install entry is hidden and "Inny klub?" shown on `/login`; without it: neither | REQ-GP11 |
| TEST-GP05 | integration | club A: guardian with a ward, Google link, a push subscription row; a sole administrator; a coach | guardian `DELETE /api/people/me/account` with `requestErasure: true`; then sign in again; the sole administrator tries with `requestErasure: true`; minor with own login deletes | guardian (who has an active guardianship): 200, sessions and token refused (401), identity link gone (and the push subscription when `web_push` is installed), person and ward records kept, departure request with erasure filed, administrators notified, audit entry; sign-in fails; sole admin 422 `last_club_admin` and no departure request filed; minor: 200 without the tick, guardians notified | REQ-GP06 |
| TEST-GP06 | security | club A and B users | user of A calls `DELETE /api/people/me/account` on B's host with A's token; `GET` likewise | the only effect is on A's own login (scope comes from the token); B's users, persons and departure requests unchanged; isolation inventory probes pass in `ISSUE-628-cross-club-isolation` | REQ-GP06 |
| TEST-GP07 | UI | guardian in club A | profile → "Usuń konto" at 375 px: blockers state for a cash holder, confirm with wrong text, success | button disabled until "USUŃ"; success page signed out; en/pl; light/dark; keyboard only | REQ-GP06 |
| TEST-GP08 | unit (`node --test`, 100 %) | fixtures | `scripts/android-origins.mjs` validate and write | rejects http, paths, wildcards, duplicates, > 500, missing instance origin first; writes `additionalTrustedOrigins` sorted | REQ-GP03 |
| TEST-GP09 | unit (100 %) | listing files | `scripts/check-store-listing.mjs` | title ≤ 30, short ≤ 80, full ≤ 4000 characters per language; required files present; the publisher placeholder `{publisher}` is the only publisher reference in the listing files and catalogs | REQ-GP12 |
| TEST-GP10 | CI build | PR touching `android/**` | `android.yml` unsigned build | `.aab` produced; `bubblewrap` version pinned; no secret used | REQ-GP01, REQ-GP10 |
| TEST-GP11 | manual on a real Android phone (protocol `docs/store/google-play/device-test.md`, evidence screenshots in the phase PR) | a staging build `org.vereino.app.staging` (workflow input `flavour: staging`: own package id, own club origins in the `google-play-staging` secret `ANDROID_TRUSTED_ORIGINS`, signed with a staging key from the `google-play-staging` environment; staging `VEREINO_ANDROID_*` name that package and key), sideloaded; then the production internal-testing build on production for J-GP01 | J-GP01, J-GP02, J-GP05 (allow and deny), J-GP03 in the app; a club not in the list, including a push to it | full screen on trusted origins; address bar on the untrusted one and its notification shown as Chrome's; Android prompt; notification under the app icon opens the target in the app | REQ-GP01, REQ-GP03, REQ-GP09 |

## Implementation Phases

### Phase 1 — Store requirements in the web app (E40-S02)

- **Depends on:** none; Q-GP01 (origin model: O2) and Q-GP04 (system-scope callers: approved) answered by the owner on 2026-12-05.
- **Outcome / value:** the web app has the club finder, the Vereino privacy policy, the public account deletion page, asset links and the TWA flag. Useful without the app: `app.vereino.org` becomes a real entry point.
- **Deliverables:** asset links route; `/find-club` and the finder route; instance manifest `start_url` `/find-club`; `/privacy` and `/account-deletion` pages and texts; TWA flag in `WebAppClient` and "Inny klub?" on `/login`; `club_core list-origins`; isolation inventory and the `AGENTS.md` exception lines (Q-GP04); `VEREINO_STORE_PUBLISHER_NAME` and `VEREINO_OPERATOR_CONTACT_EMAIL` in the env examples.
- **Requirements closed:** REQ-GP02, REQ-GP04, REQ-GP05, REQ-GP07 (button to "Odejście z klubu" until phase 2), REQ-GP11. **Tests:** TEST-GP01, TEST-GP02, TEST-GP03, TEST-GP04.
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter` each test id.
- **Exit gate:** tests green locally and in CI; `/find-club` at 375 px en/pl light/dark; asset links answer on staging hosts.

### Phase 2 — "Usuń konto" (E40-S03)

- **Depends on:** phase 1; Q-GP03 answered (approved as designed, 2026-12-05). Not on D-053: when `web_push` is installed its user-deleted subscriber removes the subscriptions, and TEST-GP05 asserts it only then.
- **Outcome / value:** a person deletes their account in the web app and in the coming app; the store's deletion rule is met.
- **Deliverables:** `GET`/`DELETE /api/people/me/account`, command `people.accounts.self_delete`, event and notifications, `/club/profile/delete-account`, profile entry, `/account-deletion` button switched, error codes, i18n, isolation inventory.
- **Requirements closed:** REQ-GP06, REQ-GP07. **Tests:** TEST-GP05, TEST-GP06, TEST-GP07.
- **Validation:** `yarn verify`; the three tests locally.
- **Exit gate:** tests green; manual check at 375 px en/pl light/dark; the Facebook deletion page text points to "Usuń konto".

### Phase 3 — Android package and release flow (E40-S04)

- **Depends on:** phase 1; Q-GP02 (Bubblewrap, approved 2026-12-05) and Q-GP05 (`org.vereino.app`, 2026-12-05); the owner's publisher account and upload key (outside the repository).
- **Outcome / value:** a signed app on the internal testing track that opens the web app full screen on trusted origins.
- **Deliverables:** `android/` (the Bubblewrap inputs for `https://app.vereino.org/manifest.webmanifest`; the Gradle project is generated at every build, not committed, DD-GP12; package `org.vereino.app`, `fallbackType: customtabs`, `enableNotifications: false` until phase 4), `android/released-versions.json` (the club origins are the environments' `ANDROID_TRUSTED_ORIGINS` secrets, DD-GP04), `scripts/android-origins.mjs` and its tests, `.github/workflows/android.yml` (flavours production and staging), the `google-play` and `google-play-staging` environments (owner), `docs/ops/android-release.md`, key inventory row, production env `VEREINO_ANDROID_*`.
- **Requirements closed:** REQ-GP01, REQ-GP03, REQ-GP10. **Tests:** TEST-GP08, TEST-GP10, TEST-GP11 (J-GP01, J-GP02 part).
- **Validation:** `yarn verify` (the script tests); the workflow run; the device protocol.
- **Exit gate:** internal testing build installed on a real phone; full screen on `app.vereino.org` and a club; address bar on a club not in the list.

### Phase 4 — Notifications in the app, listing and closed test (E40-S05)

- **Depends on:** phase 3; D-053 phase with the permission flow merged; ⚠ Q-GP11, Q-GP12 (lawyer) before production.
- **Outcome / value:** the app on Google Play with push; the closed test (when the publisher is a personal account: 12 testers opted in for 14 days) and the production release.
- **Deliverables:** `enableNotifications: true`, a new release; `docs/ops/demo-club.md` and the demo club with its review account created by the operator on production (DD-GP09); `docs/store/google-play/**` (listing pl/en, data safety, content rating, feature graphic, icon export, screenshots from the demo club at 1080×1920), `scripts/check-store-listing.mjs` and its tests, device protocol for J-GP05.
- **Requirements closed:** REQ-GP08, REQ-GP09, REQ-GP12. **Tests:** TEST-GP09, TEST-GP11 (J-GP05), the runbook's review sign-in check.
- **Validation:** `yarn verify`; device protocol evidence.
- **Exit gate:** notification allowed and denied paths seen on a real phone; listing approved by Play review; production release by the owner.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-GP01 | J-GP01 | `android/` | 3 | TEST-GP10, TEST-GP11 | GP-AC-01 |
| REQ-GP02 | J-GP01, `/find-club` | `GET /api/club_core/club-finder` | 1 | TEST-GP02 | GP-AC-02 |
| REQ-GP03 | J-GP01, J-GP06 | `ANDROID_TRUSTED_ORIGINS`, `list-origins` | 3 | TEST-GP08, TEST-GP11 | GP-AC-03 |
| REQ-GP04 | — | `/.well-known/assetlinks.json` | 1 | TEST-GP01 | GP-AC-04 |
| REQ-GP05 | `/privacy` | static | 1 | TEST-GP03 | GP-AC-05 |
| REQ-GP06 | J-GP03 | `DELETE /api/people/me/account`, `people.account.self_deleted` | 2 | TEST-GP05, TEST-GP06, TEST-GP07 | GP-AC-06, GP-AC-07 |
| REQ-GP07 | J-GP04, `/account-deletion` | static | 1, 2 | TEST-GP03 | GP-AC-08 |
| REQ-GP08 | demo club | runbook | 4 | review sign-in check in the runbook | GP-AC-09 |
| REQ-GP09 | J-GP05 | delegation | 4 | TEST-GP11 | GP-AC-10 |
| REQ-GP10 | J-GP06 | `android.yml` | 3 | TEST-GP10 | GP-AC-11 |
| REQ-GP11 | `/login`, install entry | TWA flag | 1 | TEST-GP04 | GP-AC-12 |
| REQ-GP12 | listing | `docs/store/google-play/**` | 4 | TEST-GP09 | GP-AC-13 |

## Rollout, Migration, and Rollback

- **Migration:** none.
- **Order:** phase 1 and 2 ship as ordinary web releases. The Android app goes internal → closed → production; the production release waits for Q-GP11 and Q-GP12 (lawyer) and for the privacy policy text approved with them.
- **Rollback:** web parts are additive and roll back with a web release. The app: halt the staged rollout in Play Console; unpublish if needed. Unsetting `VEREINO_ANDROID_PACKAGE` makes every origin unverified (the app shows the address bar) without breaking it. A deleted account cannot be restored; the club can invite the person again.
- **Observability:** count of finder lookups (by outcome), `people.account.self_deleted` events, Play Console vitals and reviews.
- **Upkeep:** each year bump Bubblewrap and the target API level Google Play requires (an app release); refresh the origin list when clubs join (a release every few weeks is enough, DD-GP01).

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Clubs newer than the release show an address bar | cosmetic, possible confusion | release when ≥ 5 % of live clubs are missing; leading indicator "share of trusted clubs" | accepted |
| Play rejects the app as "a website wrapper" (minimum functionality) | release delayed | the app is a full member app with sign-in, push, offline page; demo club shows it | possible re-review |
| Play considers "Usuń konto" insufficient because club records are kept | release blocked | the page and Data safety state the retention reasons (accounting law, club records) — lawyer review Q-GP11; option (b) of Q-GP03 as a fallback | depends on review |
| Upload key lost | no new release | copy in two password managers; Play upload key reset | days of delay |
| Chrome missing or disabled | no TWA | Custom Tabs fallback (DD-GP11) | push and passkeys depend on the browser |
| Duplicate install (installed web app + store app) | two icons, two notification streams | the store app hides the install entry; the installed web app shows nothing new; D-053 subscriptions are per origin and per browser profile, so a device gets one subscription per origin | a person may keep both icons |
| Demo club gets real data | privacy | runbook rule, quarterly check by the operator | low |
| The signed bundle reveals the live clubs of the release (M-17) | anyone who installs the app (or downloads the release artifact) can list the clubs, including unpublished pilot clubs | the list is never committed (DD-GP04: secret, `android:check` refuses `android/trusted-origins*`, `.gitignore`); it holds origins only; validation errors name entry numbers, never an origin, so public run logs carry none; the release artifact is kept 1 day (`android.yml`) | accepted by the owner (PR #1254, 2026-12-06): every club host gets its own certificate (Caddy on-demand TLS), and Certificate Transparency logs publish those host names, so the club list is already public; Android needs the list in the package; listing only published clubs would leave pilot clubs with the address bar |
| Notifications of a club newer than the release show as Chrome's | a guardian may not recognise them | Q-GP10 release trigger; TEST-GP11 checks it | until the next release |
| The publisher's name leaks into the repository | breaks D-055 §5 | name only in `/etc/vereino/app.env`; TEST-GP09 placeholder check | low |
| Last club in `localStorage` shared on a family phone | another family member opens the last club | it opens the club's sign-in or Today only with that origin's session, as in the browser | as in the web app |

## Acceptance Criteria

- [ ] **GP-AC-01** — The internal testing build opens `app.vereino.org/find-club` full screen on a real Android phone; no native screen exists beyond the splash.
- [x] **GP-AC-02** — Typing a live club's label on `/find-club` opens its sign-in; an unknown label shows the not-found message; 21 lookups in a minute answer 429; `?next=` never leaves the found club origin. — #1191, `club_core/TEST-GP02-club-finder.spec.ts`
- [ ] **GP-AC-03** — A trusted club origin opens without an address bar; a club not in the list opens with the address bar and works; `scripts/android-origins.mjs` refuses an invalid list.
- [x] **GP-AC-04** — `/.well-known/assetlinks.json` answers the same statement on the instance and every club host, and 404 on an unknown host or when unset. — #1191, `club_core/TEST-GP01-asset-links.spec.ts`
- [x] **GP-AC-05** — `app.vereino.org/privacy` is public, in Polish and English, and links to each club's notice through the finder. — #1191, `club_core/TEST-GP03-privacy-and-account-deletion.spec.ts`
- [x] **GP-AC-06** — A guardian deletes their account in the app: the old session and token are refused, the identity links and push subscriptions are gone, the club records stay, the administrators are told, and with the tick an erasure request is filed. — #1192, `people/TEST-GP05-delete-own-account.spec.ts`, `people/TEST-GP07-delete-account-page.spec.ts`
- [x] **GP-AC-07** — The sole administrator cannot delete their account (422 `last_club_admin`, BR-GP2); a call on another club's host changes nothing there. — #1192, `people/TEST-GP05-delete-own-account.spec.ts`, `people/TEST-GP06-delete-account-scope.spec.ts`
- [x] **GP-AC-08** — `app.vereino.org/account-deletion` is public and leads to "Usuń konto" after sign-in, and names an operator e-mail. — #1191, #1192 (the button switched to "Delete account"), `club_core/TEST-GP03-privacy-and-account-deletion.spec.ts`, `people/TEST-GP07-delete-account-page.spec.ts`
- [ ] **GP-AC-09** — The reviewer signs in to the demo club on production with the review account and sees Today, a session and a child's card filled with fictional data only.
- [ ] **GP-AC-10** — On a real Android 13+ phone, "Włącz powiadomienia" shows Android's prompt for Vereino, a test notification appears under the app and opens its target inside the app; denying shows D-053's denied state.
- [x] **GP-AC-11** — The `android` workflow builds an unsigned bundle on a PR and a signed bundle only in the owner-approved `google-play` environment; no key appears in logs or the repository. — #1193, #1241, `.github/workflows/android.yml` (pull requests: unsigned, no secret, no environment, TEST-GP10; dispatch: the `google-play` / `google-play-staging` environment and its secrets), `yarn android:check` refuses committed origin lists (`packages/app/scripts/__tests__/android-origins.test.mjs`)
- [x] **GP-AC-12** — Inside the app the install entry is hidden and the club sign-in shows "Inny klub?"; in a browser neither changes. — #1191, `club_core/TEST-GP04-twa-flag.spec.ts`
- [ ] **GP-AC-13** — The listing files pass the length check and match what Play Console shows; target audience 18+. — open: the repository half is met (#1194: `yarn store-listing:check` with `packages/app/scripts/__tests__/check-store-listing.test.mjs`, TEST-GP09; 18+ in `docs/store/google-play/content-rating.md`); matching Play Console waits for the owner's listing
- [ ] Every listed surface uses the recorded references, semantic tokens and complete loading, error, keyboard, accessibility, responsive, light and dark states. — gap: in the browser the web surfaces are covered (`/find-club`, `/privacy`, `/account-deletion`, the in-app sign-in and the account deletion page: `club_core/TEST-GP02`, `TEST-GP03`, `TEST-GP04`, `people/TEST-GP07`, with axe and 375 px checks; phases #1191, #1192); open: the same surfaces inside the app on a real Android phone (GP-AC-01, GP-AC-10), which stay with the owner (#1118; close-out round 2, #1875)
- [ ] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes. — gap: every phase (#1191, #1192, #1193, #1194, #1241) merged through a PR with `yarn verify` green, and the API and UI paths are covered by TEST-GP01 … TEST-GP07, TEST-GP09 and TEST-GP10; open: the device, production and Play Console paths (GP-AC-01, GP-AC-03, GP-AC-09, GP-AC-10, the Play Console half of GP-AC-13), which no integration test can reach and which stay with the owner (#1118; close-out round 2, #1875)

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `om-spec-writing`, `om-auto-write-spec`, the specs listed in Related |
| Data models, APIs, events, UI, and tests are internally consistent | pass | Requirement Traceability |
| Every workflow completes end to end without a catch-all integration phase | pass | J-GP01…06, phases 1–4 |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse map: account closing, departure request, manifest, D-053 |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |

Verdict: `Ready for implementation — Q-GP01…Q-GP05 answered by the owner on 2026-12-05 (#1119); Q-GP11, Q-GP12 wait for the lawyer and block the store release only`.

## Open Questions

Each question carries a recommended default that the design above assumes. Under the auto-decide policy of #1118 the defaults of Q-GP06…Q-GP10 apply unless the owner overrides them; the ⚠ questions (an owner choice the issue reserved, a new tool, data deletion, a security exception, law) waited for the owner. The owner answered Q-GP01…Q-GP05 on 2026-12-05 (comment "Owner decision (2026-12-05)" on #1119), all with the recommended option; that comment also approves the Ask First items they carry (the Bubblewrap build tool, the data-deletion command, the three system-scope callers). The owner answered Q-GP06, Q-GP07 and Q-GP09 on 2026-12-06 (comment "Owner decision (2026-12-06)" on #1193), all with the recommended option. The owner answered Q-GP08 and Q-GP10 on 2026-12-06 (comment "Owner decision (2026-12-06)" on #1194), both with the recommended option. Q-GP11 and Q-GP12 stay with the lawyer and block the store release only.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-GP01 | ⚠ Store origin: **O2** keep per-club origins, the app starts at `app.vereino.org/find-club` and trusts the instance origin plus every live club origin at release time, newer clubs with an address bar until the next release (recommended, DD-GP01); or **O1** one origin `app.vereino.org` serving every club (the default named in #1119; supersedes D-036 §3 and the many-clubs cross-club redirect, reworks D-054's switch; needs its own decision record and spec)? | Władek Kuć | phases 1, 3 | resolved 2026-12-05 — **O2** (owner, #1119): keep the club origins, start at `app.vereino.org/find-club`, trust `app.vereino.org` plus every live club origin regenerated at each release; O1 rejected |
| Q-GP02 | ⚠ New build tool: Bubblewrap CLI (`@bubblewrap/cli`, Apache-2.0, Google Chrome Labs, v1.28.1 of 2026-12-01, active, "not an officially supported Google product"), pinned and run with `npx` in CI only, plus JDK 17 and the Android SDK in the workflow; the generated Gradle project committed in `android/` (androidbrowserhelper, Apache-2.0)? | Władek Kuć | phase 3 | resolved 2026-12-05 — **approved** (owner, #1119): `@bubblewrap/cli` pinned, run through `npx` in CI only, not a yarn dependency |
| Q-GP03 | ⚠ Data deletion: (a) self-service "Usuń konto" closes the person's own login in this club at once and may file an erasure request; the club keeps its records under its retention (recommended, DD-GP06); or (b) "Usuń konto" files a departure request with erasure that the club must complete within 30 days and may not decline; or (c) both the login and the club's records of the person (an immediate erasure without the club)? Also: may a minor with own login (R10) delete their login (recommended: yes, guardians told)? | Władek Kuć | phase 2 | resolved 2026-12-05 — **(a), approved as designed** (owner, #1119), minors with own login yes (guardians told); public page `app.vereino.org/account-deletion` |
| Q-GP04 | ⚠ Security exception: add three callers to the system-scope exceptions in `AGENTS.md` — the club finder (`GET /api/club_core/club-finder`: one public slug, returns the origin or 404), the asset links route (`isKnownHost` from a request: returns the fixed statement or 404), and the shell-only `club_core list-origins` (lists every live club's public slug, prints origins only); none reads further or narrows to a tenant? | Władek Kuć | phases 1, 3 | resolved 2026-12-05 — **approved** (owner, #1119): the three callers return public club data only |
| Q-GP05 | ⚠ Package name `org.vereino.app` (permanent once published) and app name "Vereino"? | Władek Kuć | phase 3 | resolved 2026-12-05 — **`org.vereino.app`** (owner, #1119; permanent once published), app name "Vereino" |
| Q-GP06 | Release by hand from a CI artifact, no Play API key in CI (recommended, DD-GP05), or CI uploads to the internal track with a service account? | Władek Kuć | phase 3 | resolved 2026-12-06 — **by hand** (owner, #1193): the owner uploads the signed `.aab` from the CI artifact to Play Console; no Play API key or service account in CI (DD-GP05) |
| Q-GP07 | The upload key in the GitHub environment `google-play` with a copy in the owners' password managers and a key inventory row (recommended), or in Vault (#740) fetched by the workflow? | Władek Kuć | phase 3 | resolved 2026-12-06 — **GitHub environment `google-play`** (owner, #1193), with a copy in the owners' password managers and a row in the key inventory; not in Vault |
| Q-GP08 | Demo club "KS Demo Vereino" (slug `demo-vereino`; asked as `demo`, a reserved label) on production created by a runbook with fictional data (recommended, DD-GP09), or allow `seed-pilot` on production for a demo-flagged club? | Władek Kuć | phase 4 | resolved 2026-12-06 — **runbook** (owner, #1194): the operator creates the demo club on production with fictional data following `docs/ops/demo-club.md` (DD-GP09); `seed-pilot` never on production; no agent touches production. Slug `demo-vereino`, since `demo` is reserved |
| Q-GP09 | Fallback Custom Tabs (recommended, DD-GP11) or WebView? | Władek Kuć | phase 3 | resolved 2026-12-06 — **Custom Tabs** (owner, #1193), not WebView (DD-GP11) |
| Q-GP10 | When a club joins, release a new app only when ≥ 5 % of live clubs are missing from the list or monthly, whichever comes first (recommended), or at every new club? | Władek Kuć | no | resolved 2026-12-06 — **≥ 5 % or monthly** (owner, #1194): a new app release when at least 5 % of live clubs are missing from the trusted-origins list, or monthly, whichever comes first (`docs/ops/android-release.md`) |
| Q-GP11 | ⚠ Law: Data safety answers (data types, purposes, sharing, children's data entered by clubs and guardians, wards' own logins from 16), the target audience 18+, the content rating, the Vereino privacy policy text and the retention wording on "Usuń konto" and `/account-deletion`; the lawyer confirms. | Władek Kuć (lawyer) | no | open — batched into the owner's lawyer consultation; blocks the production release only, never building |
| Q-GP12 | ⚠ Law: Vereino's role in the privacy policy (processor for the clubs, controller of its own operation and of the store app's sign-in data?) | Władek Kuć (lawyer) | no | open — lawyer batch; blocks the production release only |

The publisher account is the owner's choice and is recorded outside this repository (D-055 §5). If it is a personal account, Google requires a closed test with at least 12 testers opted in continuously for 14 days before production access (phase 4 plans for it); an organisation account (D-U-N-S) does not.

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-03-vereino-google-play-android-app/`; the first is `2026-12-03-issue-1119-spec-created.md`.
