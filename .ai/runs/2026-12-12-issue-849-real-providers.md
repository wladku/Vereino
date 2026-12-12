# Run: #849 — social sign-in real-provider exit gates on staging (docs only)

- **Trigger:** cezar quick-task run `5ef57ee0-a373-4723-9990-aa36be08e17b`, 2026-12-12, queued by the owner's comment on #849 (2026-12-12, evening).
- **Spec:** `.ai/specs/2026-10-27-vereino-social-sign-in.md` (In progress), phase 1 and phase 2 exit gates; AC-S03 names #849 as its real-provider gate.
- **Issue:** #849 (stays open, parked until Vereino sp. z o.o. exists).
- **Branch:** `docs/social-sign-in-real-providers`.
- **Duplicate guard:** no other queued or running run for #849.

## Evidence (from the owner's comments on #849)

All real-provider checks were done by the owner on staging (`app.staging.vereino.org`); no secret is recorded here.

| Date | Provider | What was done |
|---|---|---|
| 2026-12-05 | Google | Real Google OAuth client configured; the owner signed in with Google on staging — works (phase 1 exit gate: real Google user on staging). |
| 2026-12-09 | Facebook | Meta app **Vereino** created (App ID `1121368664271470`, development mode, no business portfolio), use case Facebook Login, permissions `public_profile` + `email`. |
| 2026-12-09 | Facebook | Valid OAuth redirect URIs (strict mode): `https://app.staging.vereino.org/api/foundation/identity/facebook/callback` and `https://app.vereino.org/api/foundation/identity/facebook/callback`. |
| 2026-12-09 | Facebook | Privacy policy URL `https://app.staging.vereino.org/privacy` (names Google and Facebook sign-in); data-deletion callback URL `https://app.staging.vereino.org/api/foundation/identity/facebook/deletion`. Meta allows one of each. |
| 2026-12-09 | Facebook | `VEREINO_OAUTH_FACEBOOK_CLIENT_ID` / `_SECRET` set on the staging app service and deployed; `/api/foundation/identity/facebook/start` redirects to the Graph v26.0 OAuth dialog with the right client id and redirect URI; the deletion callback answers 400 to a bad signature. |
| 2026-12-09 | Facebook | The owner connected Facebook from `/club/profile` and signed in with Facebook on staging — real-user sign-in works (phase 2 exit gate in development mode; this also exercised the pinned Graph version's token exchange and `/me`). |
| 2026-12-12 | Facebook | App icon (1024x1024) uploaded in the Meta app's Basic settings. |

## Decisions

- **Owner, 2026-12-12:** Facebook App Review (`email`, `public_profile`), business verification and Live mode move to **Vereino sp. z o.o.** and start with production (B-007: contracts only through the company). Until then Facebook sign-in stays in development mode on staging, for app roles and test users only. #849 holds no open owner question until then.
- **Spec status line unchanged.** The spec stays `In progress`: Facebook is not live for real users yet. Per the *Spec status line* rule in `AGENTS.md`, the gate state goes into the phase exit-gate notes, the rollout prerequisites and a changelog file, not into the status line.

## Steps

1. Read the #849 comments of 2026-12-05, 2026-12-09 and 2026-12-12.
2. Spec: exit-gate notes under phase 1 and phase 2, the operational prerequisites in *Rollout*, and the AC-S03 evidence line now record what was met on staging and what is left.
3. Changelog file `.ai/specs/changelog/2026-10-27-vereino-social-sign-in/2026-12-12-issue-849-real-providers-staging.md`.
4. Docs checks and `yarn guard` (results below).

## Commands and results

- `yarn secrets:check` — "No secrets or real e-mail addresses found".
- `yarn format:check` — 3900 Vereino files, 0 unformatted.
- `yarn glossary:check` — 0 problems.
- `yarn lessons:check` — catalog valid.
- `yarn spec-changelogs:check` — valid.
- `yarn spec-questions:check` — valid.
- `yarn guard` — "No blocking findings" (compared with `7e82ee83e`).
- Code steps of `yarn verify` (typecheck, lint, tests, build) not run: the change touches only Markdown under `.ai/`.

## Files changed

- `.ai/specs/2026-10-27-vereino-social-sign-in.md`
- `.ai/specs/changelog/2026-10-27-vereino-social-sign-in/2026-12-12-issue-849-real-providers-staging.md`
- `.ai/runs/2026-12-12-issue-849-real-providers.md` (this log)

## Open problems / next steps (with Vereino sp. z o.o., at production start)

- Facebook App Review for `email` + `public_profile` (screencast, reviewer account), business verification, then Live mode.
- Switch Meta's privacy policy URL and data-deletion callback URL from `app.staging.vereino.org` to `app.vereino.org` (the production redirect URI is already registered).
- Google: consent-screen verification before production (spec *Rollout*).
- Close #849 once Facebook is live for real users.
