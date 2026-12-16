# Security report — merges since 29 November 2026 (#1208)

Window: **2026-11-29 → 2026-12-06** (base: `main`, analysis ref `fe029a07`) · PRs merged in the window: 158 · Units analyzed in this run: 88 PRs (72 with code, configuration or CI; 16 docs-only) · Carried over from the previous report: 59 · Excluded: 11 (the previous security report #1065, and the run-log-only PRs #931, #932, #933, #952, #1088, #1091, #1092, #1093, #1162, #1202) · Merged into other bases: 0 · Residue past `--max-units`: 0
Partial or failed units: none.

The window covers volunteer duties (E36), open tournaments and camps (E37), web push (E38), one guardian account across clubs (E39), Google Play (E40), and the fixes, operations, CI and dependency changes merged alongside them.

The repository is public, so this report follows the `withhold-live` disclosure policy: a live high or critical finding appears only as a placeholder, and its detail goes to the maintainers through a private draft GitHub security advisory (`SECURITY.md`). Severity names follow the skill: blocker = critical, major = high, minor = medium. Production is out of scope: workflow, runner and hosting findings are judged from repository files only.

## Executive summary

- **Total findings (88 units): 0 blocker, 1 major (high), 17 minor (medium), 44 nit, 213 info; 1 withheld for private disclosure** (W-3 in #1222, with a private draft advisory).
- **Top OWASP categories (minor and above):** A04 Insecure Design (7), A01 Broken Access Control (3), A07 (1 major + 1 minor), A02 (2), A08 (2), A09 (2).
- **Focus areas of the window:**
  - **Guardian account across clubs (E39, `account_links`):** every new system-scope read listed in `AGENTS.md` (`membershipsOfAccount`, the handoff code lookup, `deleteLoneRows`) starts from a row read in one club's scope and narrows to one club; handoff codes are bound to their host club, single-use and short-lived. The one high finding of the window (W-3, withheld) is here; production keeps the feature switch off. Medium gaps: a user blocked in one club still sees it in "All clubs" (M-9), the merge's password write is not audited in the joining club (M-10), the link does not end the origin club's sessions when a stricter rule applies (M-11).
  - **Volunteer duties (E36):** a person acts only for themselves; capacity races are closed by row locks and constraints; every route has a cross-club probe and refuses while the switch is off. Gap: an unknown birth date counts as an adult (M-8, same rule in `lifts`).
  - **Open tournaments and camps (E37):** confirmation and status links are random, hashed, compared in constant time and rate-limited; no child's data is public; fees are computed on the server under row locks. Club-entered Stripe keys are encrypted and never returned. Gap: unconfirmed entries count against the per-event cap (M-6).
  - **Web push (E38):** the server sends only to the four push-service hosts over https, without redirects; the VAPID key stays in Vault; payloads are fixed templates. Gap: no per-user cap on subscriptions (M-7).
  - **Google Play (E40):** the club finder and `/.well-known/assetlinks.json` return only what Q-GP04 approves. Gaps: the asset links statement also trusts the upload certificate (M-14), the upload-key secrets reach the whole build step (M-16), and the runbook would publish every live club in a public file (M-17).
  - **Fixes of the previous report (#1048–#1064):** all 17 issues are closed. W-1 and W-2 are fixed on `main` (#1190, #1188); their private advisories are still drafts. Three fixes left a gap: the reach check of #1190 runs at sharing, not at use (M-13); the slug cache of #1087 does not stop a flood of distinct slugs (M-5); the audit fix of #1071 covers only a newly created operator (M-3).
  - **Pilot lapse rule (#1068):** the guards fail closed and take the club from the session only. Two design gaps need a legal decision before the switch goes on (M-1, M-2).
- **Deep vectors surfaced:** cross-club credential boundary (withheld), time-of-check gaps between sharing and use, fail-open on missing data, unbounded per-user resources, cache eviction by distinct keys, secrets in build-step environments, persistent runner state.
- **Riskiest remaining area:** the cross-club account features — the withheld W-3 and M-9 to M-11 all sit there — before `VEREINO_ACCOUNT_LINKS` is switched on for real clubs.

## Filed issues

Every high or critical finding has its own issue, labelled `security`. The one high finding needs an owner decision, so it carries `question` and no `cezar` (an autonomous run cannot read the private advisory). The 17 medium findings are listed together in one follow-up issue without `cezar`, as #1208 asks.

| Issue | Severity | OWASP | Finding | Found in | `cezar` |
|---|---|---|---|---|---|
| #1222 | Major | A07 | withheld — private advisory W-3 | #1146 | no (owner decision; private advisory) |
| #1223 | Minor ×17 | A04, A01, A02, A07, A08, A09 | M-1 … M-17, one table with an owner-decision column | see the table below | no |

| Id | Found in | OWASP | Finding |
|---|---|---|---|
| M-1 | #1068 | A04 | lapsed club: nobody can withdraw a consent, ask for erasure or correct data |
| M-2 | #1068 | A04 | lapsed club: sessionless public flows keep collecting new data |
| M-3 | #1071 | A09 | operator role given to an existing user without an audit entry |
| M-4 | #1084 | A04 | new child attached to a reused existing guardian without a warning |
| M-5 | #1087 | A04 | distinct-slug flood still runs one lookup each and evicts real clubs |
| M-6 | #1121 | A04 | unconfirmed entries count against the per-event cap |
| M-7 | #1134 | A04 | no cap on push subscriptions per user |
| M-8 | #1135 | A04 | unknown birth date counts as an adult (duties, lifts) |
| M-9 | #1168 | A01 | a user blocked in one club still sees it in "All clubs" |
| M-10 | #1169 | A09 | merge's password write not audited in the joining club |
| M-11 | #1185 | A07 | link does not end the origin club's sessions on a stricter rule |
| M-12 | #1188 | A08 | runner Docker state survives between jobs; mutable image tag |
| M-13 | #1190 | A01 | narrowed reach checked when a link is shared, not when it is used |
| M-14 | #1198 | A02 | asset links trust the upload certificate |
| M-15 | #1201 | A02 | staging backup key beside the staging hosting token |
| M-16 | #1206 | A08 | upload-key secrets in the environment of the whole build step |
| M-17 | #1206 | A01 | runbook publishes every live club in a public file and bundle |

## Consolidated next steps — go deeper

Deduplicated from the per-unit lists below and ordered by expected impact (the full per-unit lists stay in each fragment). Exactly one is **[recommended]**.

- **[recommended]** Fix the withheld major finding W-3 (#1222) through its private advisory before the cross-club account switch goes on anywhere with real data, then re-run `om-auto-sec-report-pr` on the fixing PR.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` — check the spec's *Security* section end to end against all merged phases.
- `om-auto-sec-report-pr pr:1169` — the merge flow is the other way two club users become one account; re-run it once M-10 and W-3 are fixed.
- Audit how unconfirmed entries count against caps and quotas across every public sign-up form (open events, section sign-up, facility requests) — M-6.
- Decide one rule for a participant with an unknown age across `duties`, `lifts` and `activities` — M-8.
- Audit the self-hosted runner and Android release pipeline against the live GitHub settings, not only the repository files — M-12, M-16.
- Publish the private advisories of #1048 and #1049 once M-13 is fixed or accepted.
- Get the owner's explicit confirmation of the auto-decided security exceptions Q-GA01 and Q-GA04 (#1082).

## Risk heatmap

| OWASP category | Blocker | Major | Minor | Notes |
|---|---|---|---|---|
| A01 Broken Access Control | 0 | 0 | 3 | blocked users across clubs, reach checked only at sharing, club list in a public file; 8 nits |
| A02 Cryptographic Failures | 0 | 0 | 2 | Android signing trust and staging backup key placement |
| A03 Injection | 0 | 0 | 0 | 1 nit; translations add no markup |
| A04 Insecure Design | 0 | 0 | 7 | fail-open on missing data, unbounded per-user resources, lapse rule gaps; 19 nits |
| A05 Security Misconfiguration | 0 | 0 | 0 | 4 nits (headers on sessionless pages) |
| A06 Vulnerable and Outdated Components | 0 | 0 | 0 | 1 nit (stale advisory register row) |
| A07 Identification and Authentication Failures | 0 | 1 | 1 | session ending on a stricter rule |
| A08 Software and Data Integrity Failures | 0 | 0 | 2 | CI runner state, build-step secrets |
| A09 Security Logging and Monitoring Failures | 0 | 0 | 2 | unaudited privileged writes; 6 nits |
| A10 Server-Side Request Forgery | 0 | 0 | 0 | push endpoints limited to four hosts |
| Out of scope (not OWASP) | — | — | — | 3 nits, 21 info |

Withheld findings count in their row; the notes never describe them.

## Deep vectors — coverage matrix

Abbreviated to the vectors that surfaced a risk at minor or above; the full tables stay in the per-unit fragments below.

| Vector | Units where it surfaced | Elsewhere |
|---|---|---|
| Withheld vector | #1146 | covered in the other `account_links` units |
| TOCTOU between check and use | #1190 (minor), #1073 and duties overlap (nits) | covered for capacity and fees |
| Fail-open on missing data | #1135 (minor) | covered in `activities` |
| Unbounded per-user or per-key resources | #1134, #1121, #1087 (minor) | rate limits present on sessionless routes |
| Session revocation after privilege change | #1185 (minor) | covered for merge |
| Audit of privileged writes | #1071, #1169 (minor) | covered elsewhere |
| Secrets and keys in build or host environments | #1206, #1201, #1198 (minor) | no token in image layers (#1120) |
| Persistent CI runner state | #1188 (minor) | — |
| Legal duties during a lapse | #1068 (minor) | — |

## Carried over from the previous report

The 59 PRs merged from 2026-11-29 up to `f8aa814f` (2026-12-02) were already analysed in [`.ai/analysis/sec-report-since-2026-11-27.md`](../../.ai/analysis/sec-report-since-2026-11-27.md) (#1032) and are not repeated here: #925, #926, #928, #929, #930, #936, #937, #939, #940, #943, #946, #947, #948, #949, #950, #951, #953, #954, #957, #958, #959, #960, #962, #963, #964, #965, #966, #969, #971, #973, #975, #979, #981, #982, #985, #986, #987, #988, #990, #991, #992, #996, #998, #1000, #1001, #1002, #1004, #1007, #1008, #1010, #1011, #1012, #1013, #1014, #1015, #1018, #1019, #1024, #1028. Every issue filed from that report (#1048–#1064) is closed; the fixes merged in this window are analysed below.

## Per-unit findings

Newest merge first.

### #1206 — feat(ops): Android package and release flow for Google Play (#1193)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 2 minor, 1 nit, 3 info; 0 withheld.
- Scope: `.github/workflows/android.yml` (unsigned PR build, owner-approved signed release), `scripts/android-build.sh`, `scripts/android-origins.mjs` with the committed trusted-origin lists, the Bubblewrap manifest, the release runbook and a key-inventory row. Workflow and settings findings are judged from repository files only; the live GitHub environment configuration was not read.
- Top OWASP categories: A08, A01. Deep vectors surfaced: signing secrets exposed to unlocked build tooling; a public, complete club list.
- Recommended next run: audit the live `google-play` and `google-play-staging` environments against `docs/ops/android-release.md` step 3.

#### [Minor] A08 Software and Data Integrity Failures — `.github/workflows/android.yml:95`

- **What:** The four upload-key secrets are set in the environment of the whole build step, which first runs `npx --yes @bubblewrap/cli@1.28.1` (`scripts/android-build.sh:60`; the CLI version is pinned but its transitive dependencies resolve fresh at every run, with no lockfile and no release-age gate) and then the generated Gradle build with its downloaded plugins (`scripts/android-build.sh:63`), before `jarsigner` uses them.
- **Why:** Any compromised package in that unlocked tree, or a Gradle plugin, can read the keystore and both passwords from the process environment during an approved release run; `persist-credentials: false` and the deleted key file do not help.
- **Fix:** Split the release job so the build step gets no secret and a separate signing step (or job taking the unsigned bundle as an artifact) receives the secrets only for `jarsigner`; lock Bubblewrap's tree (a committed lockfile or a vendored, checksummed CLI) as the yarn tree is.
- **Apply elsewhere:**
  - None found: the other workflows pass secrets to pinned actions or to repository scripts only.

#### [Minor] A01 Broken Access Control — `android/trusted-origins.json:1`

- **What:** The runbook makes the operator paste the full `club_core list-origins` output (every live club, published or not) into `android/trusted-origins.json`, a committed file in a public repository that is also baked into the public app bundle; today the file holds only the instance origin, so nothing has leaked yet.
- **Why:** It publishes the complete club list the spec itself rejects twice for enumerating every club (DD-GP02 "A list of all clubs", DD-GP04 "a public list of every club"), including unpublished pilot clubs that never asked to be listed, and keeps it forever in git history.
- **Fix:** Owner decision: either accept and record that the store app discloses the club list (and list only published clubs), or keep the list out of the public repository (a private release input fetched by the owner-approved job) and accept that it is still extractable from the bundle.
- **Apply elsewhere:**
  - `docs/ops/android-release.md:68` — same pattern, same risk — the refresh step that copies the listing into the committed file.
  - `packages/app/src/modules/club_core/cli.ts:187` — same pattern, different context — worth a look: `list-origins` lists unpublished clubs too.

#### [Nit] A05 Security Misconfiguration — `docs/ops/github-settings.md:132`

- **What:** The two new environments (owner as required reviewer, deployment branch `main`) are described only in `docs/ops/android-release.md:54`, not in the repository's settings checklist next to `staging` and `production`.
- **Why:** The release job relies entirely on that reviewer (it has no `github.triggering_actor` check like `restage-staging`), so a settings audit that follows the checklist would miss it.
- **Fix:** Add `google-play` and `google-play-staging` to `docs/ops/github-settings.md` section 10 with their reviewer, branch policy and secret names.
- **Apply elsewhere:**
  - None found.

- **Info:** The pull-request build uses `pull_request` (not `pull_request_target`), GitHub-hosted runners, no secrets and `contents: read`; the release job requires `workflow_dispatch` on `refs/heads/main`; inputs reach `run:` only through `env:`; actions are pinned by SHA.
- **Info:** Passwords reach `jarsigner` through `-storepass:env`/`-keypass:env`, never argv; the decoded keystore is deleted by an `EXIT` trap.
- **Info:** The upload-key leak impact is understated in `docs/compliance/key-inventory.md:38`; see the minor finding of #1198 on the asset links fingerprints.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Untrusted PR code with secrets (`pull_request_target`) | covered | `pull_request` only, no secrets in the PR job |
| Secret exposure to build tooling | risk surfaced | `.github/workflows/android.yml:95` |
| Secret exposure in logs / argv | covered | `:env` password form, output suppressed |
| Release authorization | inconclusive (next step) | relies on live environment reviewer and branch policy |
| Supply chain (unlocked npx tree, Gradle downloads) | risk surfaced | `scripts/android-build.sh:60` |
| Information exposure (club list) | risk surfaced | `android/trusted-origins.json:1` |
| Origin list validation (wildcards, paths, ports) | covered | `scripts/android-origins.mjs` rejects them, unit-tested |
| Artifact exposure | covered | a signed bundle is not a secret; upload still needs the Play account |
| all other vectors | not applicable | no app route or data change |

**Next steps — go deeper**

- **[recommended]** Audit the live `google-play` and `google-play-staging` environments (required reviewer, `main`-only deployment branches, no repository-level copies of the secrets) — the release job's only gate.
- `om-auto-sec-report-pr pr:1198` — the asset links statement that trusts the upload key.
- Audit Bubblewrap 1.28.1's generated Gradle wrapper for a pinned distribution checksum — not checked here.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-03-vereino-google-play-android-app.md` — phase 4 notification delegation and Q-GP08/Q-GP10.

### #1204 — fix(ops): a platform stop ends the start script with 0, not a crash
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: `scripts/vereino-start.sh` runs `yarn start` as a child, forwards `TERM`/`INT`, and exits 0 when the stop was requested; any other exit keeps its status.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none needed beyond the monitoring check below.

- **Info:** A crash that happens after a stop signal is reported as a clean exit (0); this only affects the shutdown window and hides no security event, since the process is being replaced anyway.
- **Info:** No input reaches the trap; the child PID comes from `$!`. Nothing is logged beyond a fixed line.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Signal handling / command injection | covered | fixed commands only |
| Crash visibility | covered | non-stop exits keep their status |
| all other vectors | not applicable | start script only |

**Next steps — go deeper**

- **[recommended]** Confirm the uptime alerts (not the platform's crash flag) are what pages the owner, so a masked shutdown crash cannot hide an outage.
- Remove the wrapper once the platform release with `isExpectedManagedExit` is installed (as the comment plans).
- `om-auto-sec-report-pr pr:1107` — the host monitoring that replaces crash flags on the VPS.

### #1205 — docs(specs): record owner decisions Q-GP06, Q-GP07, Q-GP09 (#1193)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: docs-only — the Google Play spec's Open Questions table: release by hand without a Play API credential in CI (Q-GP06), upload key in the GitHub environment `google-play` (Q-GP07), Custom Tabs fallback (Q-GP09).
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1206` — the implementation of these decisions.

- **Info:** Q-GP06 keeps any Play publishing credential out of CI, which bounds an upload-key compromise; Q-GP09 keeps the Custom Tabs fallback, avoiding a WebView with its own cookie and script-injection surface.
- **Info:** Q-GP07 places the upload key in a GitHub environment rather than Vault; the risk that the release step exposes it to unlocked build tooling is reported on #1206, and its trust in asset links on #1198.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Key custody decisions | covered | Q-GP06, Q-GP07 |
| WebView vs Custom Tabs | covered | Custom Tabs chosen |
| Secrets or personal data in docs | covered | none present |
| all other vectors | not applicable | docs only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1206` — how the chosen key custody is implemented.
- `om-auto-sec-report-pr pr:1198` — the fingerprints the key custody feeds.
- Revisit Q-GP08 and Q-GP10 when phase 4 lands (notification delegation, release trigger).

### #1200 — feat(open_events): start list, check-in and final standings (#1114)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: the organiser's start list (screen, print, CSV), check-in on the day, final standings of team categories, and the public block extended with accepted team names and published standings; spec moved to `implemented/`.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/open_events/services/public-results.ts:48`

- **What:** checked: the public part reads plain columns only — accepted teams' `team_name` and `club_name` (published by design, REQ-OE14) and, for individual categories (children), only a count; child names, birth years and contacts are never read; standings of entries no longer accepted are dropped.
- **Why:** no minor's personal data reaches the sessionless block; residual risk is a team name an entrant typed that names a child, which the organiser sees before accepting.
- **Fix:** none; optionally remind organisers in the accept sheet that team names become public.
- **Apply elsewhere:**
  - None found.

#### [Info] A03 Injection — `packages/app/src/modules/open_events/lib/start-list.ts:57`

- **What:** checked: the CSV export neutralises cells starting with `=`, `+`, `-`, `@`, tab or carriage return, and the download file name is reduced to `[a-z0-9-]` (`startListFileName`), so entrant-typed names cannot inject spreadsheet formulas or response headers.
- **Why:** the export mixes public input (team and child names) with the guardian's phone and opens in spreadsheet software.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/open_events/commands/day.ts:131`

- **What:** checked: check-in goes through `organisedEntry` with a version check; standings lock the category, require BR-OE5 on today's grants and validate that every place names an accepted entry of that category (`standingsProblem`); undo re-authorizes; the start-list, standings and check-in answers are `no-store`.
- **Why:** no IDOR between events or clubs, no foreign entry id in a published standing.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Minors' data on public surfaces | covered | counts only for individual categories (`public-results.ts:69`) |
| Organiser-only exports | covered | `requireFeatures` plus BR-OE5; CSV `private, no-store` |
| CSV formula injection | covered | `csvField` (`lib/start-list.ts:57`) |
| Header injection in file name | covered | `startListFileName` |
| Mass assignment / foreign ids in standings | covered | `standingsProblem` against the category's accepted entries |
| Retention of check-in and standings | covered | deleted with the entries 30 days after the event (R28) |
| Concurrency | covered | category row lock and standings version token |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1121` — the sessionless sign-up that feeds these lists remains the riskiest surface of the module.
- Audit the print page (`/club/open-events/{id}/start-list/print`) for browser caching of the decrypted list on shared devices.
- Audit published team names for content moderation needs before production enablement (Q-OE11).

### #1201 — docs(ops): phase E4 exit gate on staging and first restore drill (#855)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 1 nit, 2 info; 0 withheld.
- Scope: docs-only — three run logs of the staging exit gate, the first restore drill record (`docs/ops/restore-drills.md`), a staging-only backup key section in `docs/ops/backups.md`, an engineering-standards update and a lesson. Infrastructure findings are judged from repository files only.
- Top OWASP categories: A02, A09. Deep vectors surfaced: decryption key colocated with autonomous agents; operator details in public run logs.
- Recommended next run: audit the build host's secret files and which processes can read them.

#### [Minor] A02 Cryptographic Failures — `docs/ops/backups.md:172`

- **What:** The owner decision lets the private age key of the staging backups live in a plain environment file in a user's home on the build host, next to the staging Railway project token, on the premise that "staging holds only fictional pilot club data"; the same host and account run the autonomous agents that read untrusted issue and PR content (the run logs show an agent reading that file).
- **Why:** A prompt-injected or compromised agent session can read both the key and the token; staging is not guaranteed to be fictional-only, because each pilot club is created with the pilot coach's own e-mail as its administrator (`docs/ops/clubs.md:280`), so a decrypted staging dump exposes real contact data and password hashes.
- **Fix:** Keep the staging identity outside the agents' reach (a separate account or a hardware- or passphrase-protected identity used only by the drill), or state and enforce that staging accounts use synthetic addresses only; owner decision either way.
- **Apply elsewhere:**
  - `docs/ops/backups.md:178` — same pattern, same risk — the staging Railway token stored in the same file.

#### [Nit] A09 Security Logging and Monitoring Failures — `.ai/runs/2026-12-05-issue-855-e4-exit-gate-live-2.md:4`

- **What:** The public run logs record the operator's home path and user name, the secret file's path, and the staging token's type prefix and length.
- **Why:** Not secrets, but they map the build host for an attacker and help target the file above; the repository is public.
- **Fix:** Refer to secret files by role ("the staging drill env file") in run logs and docs, and drop token shape details.
- **Apply elsewhere:**
  - `docs/ops/backups.md:178` — same pattern, same risk — the same path in the runbook.

- **Info:** No token value, connection string with credentials or private key appears; the database URL in the drill record is redacted to `postgres://…@…`, and the published age key is a public recipient key.
- **Info:** The temporary drill service and its public domain were deleted after the drill (per `docs/ops/restore-drills.md`); production keeps the rule "private key never on a host".

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets in published docs | covered | values absent; shapes and paths present (nit) |
| Backup decryption key custody | risk surfaced | `docs/ops/backups.md:172` |
| Agent access to operator secrets (prompt injection) | risk surfaced | same finding |
| Personal data in staging | inconclusive (next step) | real tester accounts possible |
| Temporary exposure during the drill | covered | service and domain deleted |
| all other vectors | not applicable | docs only |

**Next steps — go deeper**

- **[recommended]** Audit the build host: which secret files the agents' account can read (staging token, staging age identity, others) and whether any belongs to a separate account.
- Confirm (owner) whether staging holds any real person's data (tester sign-ins, invitation e-mails) and record the answer next to the staging key decision.
- `om-auto-sec-report-pr pr:1096` — the production key custody the staging exception departs from.

### #1199 — fix(foundation): the sign-in code e-mail names the club it is for (#1195)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Scope: the second-factor code e-mail's subject and intro now name the club's public short name, read through `club_core`'s optional settings service in the sign-in's own tenant and organization. The Vereino wording is kept without a short name.

#### [Nit] A03 Injection — `packages/app/src/modules/club_core/lib/settings.ts:191`

- **What:** The club short name is validated only as a trimmed string of 1–100 characters, so line breaks and other control characters inside it are allowed. Since this PR it goes into the subject of a security e-mail.
- **Why:** Mail libraries usually encode or strip CR/LF in a subject, so header injection is unlikely. But a club administrator can still put misleading text into the sign-in code mail of their own club (for example asking people to forward the code).
- **Fix:** Refuse control characters in `shortName` (and the club name) in the settings schema. Optionally show the club name in the body only, in a fixed sentence, as the PR already does.
- **Apply elsewhere:**
  - `packages/app/src/modules/foundation/services/second-factor/challenge.ts:224` — same pattern, different context, worth a look — the read that feeds the subject.

#### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/services/second-factor/challenge.ts:209`

- **What:** The short name is read in the sign-in's own scope. A missing service or a failed read is logged and falls back to the Vereino wording, and the code is still sent. Code, expiry and "not you" lines are unchanged.
- **Why:** The change cannot block a sign-in or leak another club's name.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Header or template injection through the club name | risk surfaced | nit, `club_core/lib/settings.ts:191` |
| Cross-club name in another club's mail | covered | read in the sign-in's own scope |
| Fail-closed vs fail-open | covered | fallback wording; the code still goes out |
| Code leakage | covered | code unchanged, not logged |

**Next steps — go deeper**

- **[recommended]** Tighten the club settings schema against control characters and re-run `om-auto-sec-report-pr pr:1199`.
- Audit every e-mail subject that carries club-provided text (invitations, merge codes) for the same pattern.
- `om-auto-sec-report-pr pr:1172` — the other place where the club short name reaches a person.

### #1198 — feat(club_core): store requirements in the web app for Google Play (#1191)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 1 nit, 3 info; 0 withheld.
- Scope: sessionless `/.well-known/assetlinks.json` and `GET /api/club_core/club-finder`, the `/find-club`, `/privacy` and `/account-deletion` pages, the TWA flag, `club_core list-origins`, and the `VEREINO_ANDROID_*` settings.
- Top OWASP categories: A02, A04. Deep vectors surfaced: signing-key blast radius of the Digital Asset Links statement.
- Recommended next run: `om-auto-sec-report-pr pr:1206` — the release flow that handles the upload key this statement trusts.

#### [Minor] A02 Cryptographic Failures — `deploy/vps/env/app.env.example:20`

- **What:** The production asset links statement is documented to list the upload certificate next to the Play app signing certificate (`VEREINO_ANDROID_CERT_SHA256=<Play app signing SHA-256>,<upload key SHA-256>`, also `packages/app/.env.example:186`), so an APK signed with the upload key becomes a verified handler of every Vereino origin (`delegate_permission/common.handle_all_urls`), not only a bundle Play accepts.
- **Why:** A leaked upload key (it sits in a CI environment secret and two password managers) then lets a sideloaded app with the production package id open club origins full screen as "Vereino" and claim their links, which contradicts the key inventory's "a leak alone publishes nothing" (`docs/compliance/key-inventory.md:38`).
- **Fix:** List only the Play app signing fingerprint on production hosts (Play installs carry that signature) and keep upload- or staging-key sideloads on the staging package and staging hosts; correct the key inventory's leak impact either way.
- **Apply elsewhere:**
  - `docs/ops/android-release.md:60` — same pattern, same risk — the runbook tells the operator to publish "both fingerprints".
  - `docs/compliance/key-inventory.md:38` — same pattern, different context — worth a look: the leak-impact column understates the risk.

#### [Nit] A04 Insecure Design — `packages/app/src/app/.well-known/assetlinks.json/route.ts:32`

- **What:** Every request to a club host runs the system-scope slug lookup without a rate limit, and a 404 answers `no-store`; same class as #1060 (sessionless icon and manifest routes).
- **Why:** Cheap unauthenticated database work per request; low impact because the TLS gate refuses unknown hosts before HTTPS reaches the app and the lookup is index-backed.
- **Fix:** Apply the #1060 remedy here too (a per-client limit or a short in-process cache of the yes/no answer).
- **Apply elsewhere:**
  - None found beyond the routes #1060 already tracks.

- **Info:** The two new callers return exactly what `AGENTS.md` approves (Q-GP04): the finder answers only the deterministic origin or 404, only on the instance host, rate-limited to 20 a minute per client (`packages/app/src/modules/club_core/lib/store-app.ts:35`, proxy depth from the platform's trusted-proxy setting); the asset links route answers the fixed statement or 404 and narrows to no tenant.
- **Info:** The finder also answers for unpublished clubs (TEST-GP02); this is the spec's accepted design, since DNS and the TLS gate already reveal whether a label is live.
- **Info:** `?next=` is limited to `/club/` and `/p/` paths without scheme, backslash or control characters (`finderNextPath`), the target URL is built on the server-returned origin, and the stored last club is re-validated and re-looked-up before use; no open redirect found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| System-scope lookups stay within the approved shape | covered | `isKnownHost` yes/no only; no tenant narrowed |
| Club enumeration through the finder | covered | rate-limited, instance host only, reveals no more than DNS and the TLS gate |
| Signing-key blast radius of asset links | risk surfaced | `deploy/vps/env/app.env.example:20` |
| Open redirect (`?next=`, last club) | covered | `finderNextPath`, `lastClubLabel` |
| Cache-key scope leakage | covered | `public, max-age=3600` only on the identical statement; the cache key includes the host |
| Unauthenticated DB work / rate limiting | risk surfaced | `assetlinks.json/route.ts:32` (nit) |
| Isolation inventory for new routes | covered | `club_core.json` gains probes for the finder |
| Error shape | covered | coded errors only, `no-store` |
| all other vectors | not applicable | no write path, no file handling |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1206` — the release flow that holds the upload key this statement trusts.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-03-vereino-google-play-android-app.md` — phase 2 self-deletion (`DELETE /api/people/me/account`) before it is built.
- Audit the Caddy on-demand TLS path together with the finder for combined enumeration throughput — not measured here.

### #1196 — fix(i18n): apply the owner's Polish wording review (#603)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: 225 Polish catalog strings reworded across 15 Vereino modules (`i18n/pl.json`), a glossary-check hint, one test literal replaced by `uiTextIn`, and the navigation-and-naming spec moved to `implemented/`.

#### [Info] A03 Injection — `packages/app/src/modules/club_core/i18n/pl.json:89`

- **What:** markup injection through translations: no changed string adds HTML tags, entities or URLs, every changed string keeps exactly the `{placeholders}` it had, no key is added, and no Vereino module renders catalog text through raw HTML (no `dangerouslySetInnerHTML` under `packages/app/src/modules`).
- **Why:** catalog text reaches pages and e-mails as escaped React text only.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/payments/i18n/pl.json:1`

- **What:** wording that could leak data: the signed-out order-link texts keep their non-committal form ("if this address belongs to a guardian of a child in this club order, a personal link is on its way"), and the not-found texts keep one message for "does not exist" and "not taking orders".
- **Why:** no new account- or person-existence oracle in the reworded texts.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/club_core/i18n/pl.json:89`

- **What:** the built-in lifts consent text changes its wording ("przewozach" to "podwózkach") without a new consent version; the run log reasons that a consent records only a change of a club's own text.
- **Why:** meaning is unchanged, but a consent given earlier was given to a different literal text; for GDPR accountability the record should show which text a person agreed to.
- **Fix:** optional — record a version or hash of the built-in consent text with each consent so wording changes stay traceable.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| XSS / markup through translations | covered | no markup added; React text rendering |
| Placeholder injection or loss | covered | placeholders identical in all 225 changed strings |
| Enumeration through error wording | covered | non-committal texts kept |
| Consent text traceability | covered (info) | built-in text reworded without a version |

**Next steps — go deeper**

- **[recommended]** Add a `yarn verify` check that a catalog string never gains HTML tags and keeps its placeholders against `en.json`, so a later wording PR cannot introduce markup unnoticed.
- Audit how consents record the text a person agreed to (club's own text vs built-in catalog text).
- Audit e-mail templates that interpolate catalog strings with user-supplied values for escaping.

### #1189 — docs(i18n): Polish wording review sheet for the owner (#603)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Scope: a review sheet `docs/i18n/pl-review-2026-12.md` (840 lines) listing Polish UI terms with their English source, catalog keys and route patterns, plus a run log; no code or catalog changed.

#### [Info] A05 Security Misconfiguration — `docs/i18n/pl-review-2026-12.md:189`

- **What:** the sheet names route patterns of the token pages (`/club/i/[token]`, `/club/d/[token]`, `/club/o/[token]`, the application and rental token pages) with placeholders only; it holds no real token, address, host name or personal data, and no markup that a renderer would execute.
- **Why:** the route patterns are already public in the source tree; nothing new is disclosed.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets, tokens, personal data in docs | covered | placeholders only |
| Host names in docs | covered | none |
| Markup in review sheet | covered | plain markdown tables |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1196` — the PR that applied this sheet's wording to the catalogs.
- Audit `docs/` for other review sheets or runbooks that quote real tokens or host names.
- Keep future review sheets under the same placeholder-only rule.

### #1197 — docs(compliance): record the staging default account check for V6.3.2 (#747)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: docs only — the ASVS V6.3.2 evidence row records a read-only default-account check on staging (variable names and password-policy values read, 12 sign-in attempts with default users and weak passwords, all refused), plus the run log.

#### [Nit] A05 Security Misconfiguration — `.ai/runs/2026-12-05-issue-747-staging-default-account-check.md:17`

- **What:** the run log in this public repository records the staging host name, the hosting project and environment names, the service inventory (app, worker, database, cache) and the exact password-policy values (minimum length, no composition rules).
- **Why:** each item is low-value on its own, but together they give a ready reconnaissance map of staging; the repository's own brief for these reports treats host names in runbooks as something to redact.
- **Fix:** refer to "the staging app service" instead of the host and project names in run logs; keep the infrastructure inventory in the private ops notes.
- **Apply elsewhere:**
  - `.ai/runs/2026-12-05-issue-747-staging-default-account-check.md:24` — same pattern, same risk — the sign-in URL with the host.

#### [Info] A07 Identification and Authentication Failures — `docs/compliance/asvs-requirements.md:171`

- **What:** the check proves only that the three default users cannot sign in with four weak passwords each; it does not prove that no default row exists (a 401 is the same for an unknown address), and the status correctly stays `partial`.
- **Why:** honest evidence; the remaining check (listing users from a shell) is named as an owner step.
- **Fix:** none needed; run the user listing on staging and production as the run log suggests.
- **Apply elsewhere:** None found.

#### [Info] A07 Identification and Authentication Failures — `.ai/runs/2026-12-05-issue-747-staging-default-account-check.md:24`

- **What:** an agent ran live sign-in attempts against staging on the owner's explicit decision, kept below the per-address and per-IP sign-in limits, and printed no secret value.
- **Why:** within the approved scope; no account was locked.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Default accounts and secrets | covered | evidence recorded, status partial |
| Secrets in docs | covered | no value printed |
| Host names / infrastructure in public docs | risk surfaced | run log (nit) |
| Auth errors reveal account existence | covered | same 401 for unknown and wrong |

**Next steps — go deeper**

- **[recommended]** Run the default-account user listing on staging and on production at its first deploy, and record only the result (no host names) — the sign-in probe cannot prove absence.
- Audit `.ai/runs/` and `docs/ops/` for host names, project names and service inventories of staging and production.
- Audit the password policy (length only, no breached-password check) against ASVS V6.2.

### #1190 — fix(people): narrow who may take an invitation link to guardians fully in reach
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 0 nit, 1 info; 0 withheld.
- Scope: the public fix of the earlier withheld W-1 (#1048). A coach or coordinator may take a guardian's personal invitation link, or see the family in the pending list, only when every active ward is in their groups or sections and the guardian holds no current or future staff role. The club administrator is unchanged.

#### [Minor] A01 Broken Access Control — `packages/app/src/modules/people/services/invitation-links.ts:155`

- **What:** The narrowed reach check (`shareActingRole`, `people/commands/accounts.ts:238`) runs only when the link is taken. When the link is used (`startInvitationLink`, and `linkValid` at `:233` for the account-links path), it checks expiry, revocation, the person's state and the account's state, but not whether the person meanwhile got a staff role or a ward outside the coach's reach. `wardGroupsOf` also counts only wards active today, so a guardianship that starts later is not considered.
- **Why:** A coach or coordinator who took a link while the guardian was in reach can still activate the account after an administrator gives that person a staff role (for example coordinator or facility operator, which do not require the second factor) or a ward in another section. The coach then signs in with that role or reach. The club administrator and treasurer roles are protected by the second factor, which goes to the person's own address.
- **Fix:** Revoke the person's unrevoked invitation links when a role assignment or guardianship is added to an invited account. Alternatively, record the acting role that took the link and re-run `shareActingRole` when the link is used, and count future guardianships in `wardGroupsOf` for the share check.
- **Apply elsewhere:**
  - `packages/app/src/modules/people/services/invitation-links.ts:108` — same pattern, different context, worth a look — `hasStaffRole` counts future roles, but `wardGroupsOf` (`:78`) does not count future wards.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/people/lib/invitation-links.ts:45`

- **What:** At share time the fix refuses a guardian with no ward in reach, with any ward outside the reach, or with any staff role, and the pending list applies the same rule. Refusals answer 404 like an unknown id (D-034).
- **Why:** Closes the escalation reported as W-1 (#1048) for the time of sharing.
- **Fix:** None needed beyond the minor finding above.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Privilege gain through activation of another person's account | covered at share time | `lib/invitation-links.ts:45` |
| TOCTOU between share and use | risk surfaced | minor, `services/invitation-links.ts:155` |
| IDOR / D-034 answer | covered | 404 like an unknown id |
| List and action rule parity | covered | `pendingFamilies` uses the same rule |
| Magic link expiry and single newest link | covered | earlier links revoked on issue; password-setup links ended (#1054) |

**Next steps — go deeper**

- **[recommended]** Revoke outstanding invitation links when a role or guardianship is added to an invited account, and cover it in TEST-IL03.
- `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md` — re-check IL-D03 against the share-time-only check.
- Publish the private advisory of #1048 only after the TOCTOU residual is fixed or recorded as accepted.

### #1188 — fix(ci): runner-side job guard and a fresh slot for every self-hosted job
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 0 nit, 3 info; 0 withheld.
- Scope: `scripts/ci-runner-setup.sh` installs a root-owned job-started hook (only `push`, or `pull_request` whose head repository is this one) and rebuilds every slot (runner, Node, empty `HOME`) before each job; `ci-runners:check` keeps those lines; runbooks. Closes #1049. Runner and settings findings are judged from repository files only; the factory server was not inspected.
- Top OWASP categories: A08. Deep vectors surfaced: state shared between jobs through the persistent rootless Docker daemon.
- Recommended next run: audit the factory server's live runner setup against `docs/ops/ci-runners.md` before `CI_SELF_HOSTED` is turned on again.

#### [Minor] A08 Software and Data Integrity Failures — `docs/ops/ci-runners.md:50`

- **What:** The slot reset covers the runner, Node and `HOME`, but the runner user's rootless Docker daemon (images, containers, build cache) persists across jobs for up to two days, and the guard admits every same-repository pull request, including the dependency bot's branches that run newly published third-party code; the integration database image is referenced by a mutable tag (`packages/app/scripts/vereino-ephemeral.mjs:23`), against the runbook's own advice to pin by digest.
- **Why:** Code from one admitted job (for example a compromised dependency in a bot update) can re-tag or plant images and containers that later jobs, including `push` runs on `main` whose results are required checks, then use, so CI verdicts on `main` can be silently influenced.
- **Fix:** Reset or prune the rootless Docker state per job (or a daemon per slot), pin every Testcontainers image by digest, and decide whether bot branches may use the self-hosted runners at all (owner decision).
- **Apply elsewhere:**
  - `packages/app/scripts/vereino-ephemeral.mjs:23` — same pattern, same risk — `pgvector/pgvector:pg17-trixie` resolved from the shared daemon by tag.
  - `packages/app/scripts/vereino-ephemeral-vault.mjs:35` — same pattern, different context — worth a look: takes the digest from `docker/vault/Dockerfile`, so it is pinned.

- **Info:** Closes #1049 (withheld in the previous report): the decision now sits in a root-owned hook outside any checkout, so a pull request editing `ci.yml` can no longer route itself onto the server; the hook fails closed on a missing payload, another repository or any other event.
- **Info:** The runner user has no sudo, no docker group, a 0750 home, its own subordinate ID range and per-slot `ProtectHome=tmpfs`; the JIT configuration and token directories are root- or instance-only.
- **Info:** `CI_SELF_HOSTED` stays unset until the owner turns the runners on again (per the PR description), so nothing here is live yet.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Fork PRs reaching self-hosted runners | covered | runner-side hook plus fork-approval setting |
| `pull_request_target` / `workflow_run` on the server | covered | denied by the hook |
| Persistence between jobs (files, Node, `HOME`) | covered | per-job slot rebuild |
| Persistence between jobs (Docker state) | risk surfaced | `docs/ops/ci-runners.md:50` |
| Mutable container image tags | risk surfaced | `packages/app/scripts/vereino-ephemeral.mjs:23` |
| Cross-instance isolation | covered | homes 0750, separate sub-IDs, audits in `status` |
| Resource exhaustion | covered | slice caps (CPU, memory, tasks) |
| all other vectors | not applicable | runner tooling only |

**Next steps — go deeper**

- **[recommended]** Audit the live factory server (hook installed, slots reset, Docker state, runner token scope) before `CI_SELF_HOSTED` is set again.
- `om-auto-sec-report-pr pr:1105` — the capacity change that doubled the slots sharing one daemon.
- Decide (owner) whether the dependency bot's branches run on GitHub-hosted runners only.

### #1187 — feat(account_links): club switcher in the admin panel for staff linked to several clubs (#1148)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: a panel widget on `backend:topbar:actions` reusing the club switcher; the switch code's return path may now be a `/backend/...` path; the landing keeps a panel path only when the target club's own user holds a staff role there.

#### [Nit] A01 Broken Access Control — `packages/app/src/modules/account_links/lib/rules.ts:116`

- **What:** `switchLanding` decides between `/backend` and `/club` by the target user's role names (`isStaffAccount(roles)`). AGENTS.md lists role-name guards among the things not to use.
- **Why:** Only the landing page depends on it. `/backend` access is still enforced by the panel's own feature checks, so a wrong answer sends a member to a panel that refuses them, or a staff member to `/club`. It is not an access decision.
- **Fix:** Check a backend feature through RBAC in the target club's scope instead of role names, or record why the role-name check is accepted for landing only.
- **Apply elsewhere:**
  - None found in this PR.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/account_links/lib/rules.ts:91`

- **What:** The return path allow-list accepts only `/club` or `/backend` paths with segments of `[A-Za-z0-9._~-]`, an optional simple query, no `..`, no `//`, no backslash and no fragment, at most 512 characters. The route answers 422 for anything else.
- **Why:** No open redirect: a code can never send the person to another host or scheme.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/account_links/widgets/injection/panel-club-switcher/widget.ts:1`

- **What:** The panel widget is shown only with `account_links.use`, only while the module is on, and only for a linked account. The session at the other club is issued by that club for its own user, through its second-factor gate and with the staff idle timeout (TEST-GA12 asserts B's second factor and that A's audit log holds nothing of B).
- **Why:** The panel switch adds no new credential path beyond the phase 1 switch.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Open redirect via return path | covered | `lib/rules.ts:91` |
| Role-name guard | risk surfaced | nit, landing only, `lib/rules.ts:116` |
| Staff second factor on the target club | covered | gate on redeem; TEST-GA12 |
| Cross-club audit leakage | covered | A's audit log holds nothing of B (TEST-GA12) |
| Widget calls refused by the caller (403 toast) | covered | widget hidden without the feature |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1146 --deep-scan` — the panel switch reuses the phase 1 handoff, whose review covers the shared path.
- Replace the role-name landing check with an RBAC feature check of the target club.
- Browser-check the panel switcher at 375 px once the admin top bar is used on mobile (the PR skipped it).

### #1151 — feat(open_events): entry fees as payments charges, cash and transfer recorded by the organiser (#1113)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Scope: an accepted entry creates a `payments` charge (amount from the category and the organiser-confirmed tier), withdrawal and event cancellation cancel unpaid charges, organisers record cash or transfer through the new `payments.chargeService.recordSourcePayment`, and cancel fees by hand.

#### [Nit] A04 Insecure Design — `packages/app/src/modules/open_events/commands/entries.ts:915`

- **What:** any organiser of the event — including a named organiser holding only the `self` grant and no `payments` feature — can record a fee as paid by transfer, dated any past day, and `recordSourcePayment` (`payments/services/charge-service.ts:264`) trusts the caller's vouching without a treasurer step.
- **Why:** a "paid by transfer" record needs no money to arrive and no treasurer confirmation, so a wrong or false entry settles the charge; the audit entry and the payments ledger record who did it, so this is a segregation-of-duties gap, not a bypass (Q-OE06 approved the organiser recording).
- **Fix:** let organisers record cash only, or mark organiser-recorded transfers as "to be confirmed" for the treasurer, and bound `paidOn` to the event window (owner decision).
- **Apply elsewhere:**
  - None found — `payments.cash.record` requires the payments feature and a payer person.

#### [Info] A04 Insecure Design — `packages/app/src/modules/open_events/services/fees.ts:89`

- **What:** checked: the charge amount comes only from the category fee and the confirmed tier (`acceptedFee`), never from the request; the accept runs under the entry and category row locks; `record_fee` locks the entry and `recordSourcePayment` locks the live charge, settles exactly the remaining amount and refuses a second payment (`charge_already_paid`) and a future date.
- **Why:** no amount tampering, double charge or double payment path found.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/open_events/services/fees.ts:70`

- **What:** checked: the entrant's own withdrawal (sessionless) cancels the fee through a job context of the club whose slug lookup and scoped token redeem found the entry (`chargeContext`); no request field supplies the scope.
- **Why:** the job context grants `payments` system power in that club, so its scope must be the token's — it is.
- **Fix:** none (recorded as lesson `sessionless-command-passes-a-job-context-to-another-module`).
- **Apply elsewhere:**
  - None found.

#### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/open_events/commands/entries.ts:969`

- **What:** `accept`, `add`, `record_fee` and `cancel_fee` are `replayable: false` with ids-only snapshots (tier, amount, state); the payer label on the charge is the team and club or the guardian, never the child.
- **Why:** money actions are audited without entrant personal data in `action_logs`.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Amount tampering | covered | server-side `acceptedFee`; `recordFeeSchema` carries no amount |
| Double charge / double payment | covered | entry state machine plus row locks; charge locked in `recordSourcePayment` |
| TOCTOU withdraw vs record | covered | both lock the entry row before reading the fee state |
| Segregation of duties | risk surfaced | `commands/entries.ts:915` (nit) |
| Cross-module contract | covered | optional DI `payments.chargeService`, no import; structural type kept equal |
| Scope of sessionless money writes | covered | `chargeContext` from the token's club |
| Money representation | covered | integer minor units throughout |

**Next steps — go deeper**

- **[recommended]** Audit `payments.chargeService.recordSourcePayment` callers and the treasurer's view of organiser-recorded transfers — the one money path without a `payments` feature.
- `om-auto-sec-report-pr pr:1121` — the accept command this PR extends.
- Audit receipt numbering when cash is recorded with a past `paidOn` in an already reported month.

### #1122 — docs(specs): Vereino on Google Play as a packaged Android app (D-055, #1119)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: docs-only — the Google Play spec (TWA per-club origins, club finder, asset links, origin list, release flow, self-deletion, Q-GP01…Q-GP12) and its owner decisions.
- Top OWASP categories: A01. Deep vectors surfaced: club-list disclosure in the design.
- Recommended next run: `om-auto-sec-report-pr pr:1206` — where the design's origin list is built.

#### [Nit] A01 Broken Access Control — `.ai/specs/2026-12-03-vereino-google-play-android-app.md:81`

- **What:** DD-GP04 commits every live club origin to `android/trusted-origins.json`, while DD-GP02 and DD-GP04 reject alternatives for enumerating every club; the spec does not say that the committed list (in a public repository and in the public bundle) is itself such a list, nor whether unpublished clubs belong in it.
- **Why:** The design intent is inconsistent; the implementation followed it (see the minor finding of #1206).
- **Fix:** Add an explicit decision on the club list's publicity (published clubs only, or a private release input) to DD-GP04.
- **Apply elsewhere:**
  - `.ai/specs/2026-12-03-vereino-google-play-android-app.md:122` — same pattern, different context — worth a look: the Q-GP04 wording "return public club data only" does not cover unpublished clubs.

- **Info:** The spec states guards for each new surface: phase 2 self-deletion derives scope from the token (TEST-GP06), is rate-limited (3/hour), audit-logged and refuses minors' erasure requests; the asset links and finder callers are added to the `AGENTS.md` system-scope exceptions (Q-GP04, owner-approved).
- **Info:** Keys: the app signing key stays in Play App Signing; the upload key lives in an owner-approved GitHub environment with a key-inventory row (DD-GP05, Q-GP07). See #1198 for the fingerprint list's blast radius.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New routes declare auth and permission | covered | API table, spec lines 278–282 |
| New system-scope callers approved | covered | Q-GP04, owner 2026-12-05 |
| Information exposure (club list) | risk surfaced | DD-GP04 (nit; implementation finding in #1206) |
| Self-deletion abuse and scope | covered | rate limit, token scope, last-admin and minor rules |
| Signing keys | covered | Play App Signing; upload key in an environment |
| Personal data in the store listing | covered | publisher name and operator address from configuration, never committed |
| all other vectors | not applicable | docs only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1206` — the implemented origin list and release flow.
- `om-auto-sec-report-pr pr:1198` — the implemented finder and asset links.
- Re-run on the phase 2 PR (`DELETE /api/people/me/account`) once it lands — irreversible account deletion.

### #1186 — feat(ops): dockerfiles:check flags a COPY without a mode into a non-root stage (#1184)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: `scripts/check-dockerfiles.mjs` fails on a `COPY` into a stage that runs as a non-root user without `--chmod`/`--chown` or a later `chmod`; the app `Dockerfile` gives the Enterprise package copy `--chown=1001:1001`; tests, lesson, `AGENTS.md` rule. Infrastructure findings are judged from repository files only.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1120` — the Enterprise overlay whose copy this PR moded.

- **Info:** `--chown=1001:1001` gives `omuser` ownership of the Enterprise package sources in the runner stage, so the app user could rewrite them at run time; the same already holds for the rest of `/app` (the existing `chown -R omuser`), so this adds no new write surface.
- **Info:** The check is a static guard in `yarn verify`; it runs inside the PR it checks, so it prevents mistakes, not a deliberate bypass.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| File ownership in the runner image | covered | consistent with the existing `/app` ownership |
| Non-root final stage | covered | unchanged rule in the same script |
| Guard bypass | not applicable | static check by design |
| all other vectors | not applicable | build tooling only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1120` — the overlay build path.
- Consider a read-only application tree in the runner image (sources owned by root, only cache and storage writable by `omuser`) — hardening, owner decision.
- `om-auto-sec-report-pr pr:1158` — the Vault image under the same rule.

### #1185 — fix(account_links): end sessions at once when a merge raises the strictest role (#1183)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 0 nit, 2 info; 0 withheld.
- Scope: the merge command reads each side's strictest rule before its writes and, in the same transaction, ends the sessions of every club user of a side whose rule the merge raises. Adds the pure helper `raisesRule` and exports `strictestRuleOf` / `endSessionsOf` from the session-policy service.

#### [Minor] A07 Identification and Authentication Failures — `packages/app/src/modules/account_links/commands/memberships.ts:148`

- **What:** The link command (phase 1) has the same gap this PR closed for the merge. When the invited club user holds a stricter rule (for example a treasurer or club administrator invitation that requires the second factor, or a staff session), the origin club user's existing sessions keep running unchallenged after the link. That includes long "remember me" sessions. Nothing calls `endSessionsOf` or `raisesRule` on this path.
- **Why:** BR-GA7 and the spec's *Security* section say gaining a stricter role in any linked club ends the person's sessions in every linked club. On the link path an old session of the origin club keeps the weaker rule (no second factor, guardian idle timeout) until it ends by itself.
- **Fix:** Read the origin account's rule and the invited user's rule before the writes (as the merge now does) and call `endSessionsOf` on the origin side when `raisesRule` is true. Extend TEST-GA04 or TEST-GA09 with the case.
- **Apply elsewhere:**
  - None found (the role-gain path in `foundation/services/roles.ts:102` and the merge path already end linked sessions).

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/account_links/services/session-policy.ts:57`

- **What:** `endSessionsOf` deletes sessions by user id only, without a tenant filter. The user ids come from membership rows read in each club's scope and are globally unique UUIDs.
- **Why:** No other club's sessions can be hit.
- **Fix:** None needed. A tenant filter would only add defence in depth.
- **Apply elsewhere:**
  - None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/account_links/lib/rules.ts:193`

- **What:** `raisesRule` counts both the second factor and the staff session as a raise. The merge's rollback keeps the sessions, because the deletes run in the merge's transaction.
- **Why:** Fails toward ending sessions, which is the safe direction.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Session revocation after privilege change (merge) | covered | this PR |
| Session revocation after privilege change (link) | risk surfaced | minor, `commands/memberships.ts:148` |
| Cross-tenant session deletion | covered | user ids from own-scope rows |
| Transaction atomicity of revocation | covered | same transaction as the merge writes |
| Fail-closed rule evaluation | covered | a failing rule read throws and the merge rolls back |

**Next steps — go deeper**

- **[recommended]** Apply the #1185 pattern to `account_links.memberships.link` and cover it in an integration test.
- Audit API keys or tokens that outlive session deletion for linked users (does deleting `Session` rows end every credential the person holds?).
- `om-auto-sec-report-pr pr:1161` — the sign-in page's reason for an ended session relies on this rule.

### #1182 — feat(duties): show Duties in the member bar's More menu only while duties are on (#1181)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: `GET /api/people/me` gains the boolean `dutiesEnabled` read through the optional DI contract `people.dutiesSwitch` (registered by `duties`); eleven member frames pass it to `memberNav`, which lists Duties behind More only while it is true.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1135` — the switch's server-side enforcement lives there.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/duties-switch.ts:17`

- **What:** the switch is read for the trusted scope of the profile request and defaults to false without the `duties` module; it only hides a menu entry, while every duties route except `status` still refuses with 404 `duties_disabled` while duties are off.
- **Why:** UI visibility is not the control; the API enforcement verified under #1135 is.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/people/api/me/route.ts:183`

- **What:** an additive boolean on an existing response; no personal data and no contract break.
- **Why:** backward compatible.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Feature-flag bypass | covered | API enforcement independent of the menu |
| Scope of the switch read | covered | trusted scope of the profile request |
| Optional module coupling | covered | `hasRegistration`, false when absent |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1135` — confirms the API side of the switch.
- Audit other member-bar entries for menu-only gating without an API check.
- Audit `GET /api/people/me` response size and fields after the many additive flags.

### #1169 — feat(account_links): merge an existing second account, and unlink (#1142)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 0 nit, 3 info; 0 withheld.
- Scope: phase 4 of the guardian account spec: `POST merges` (joining club issues a `merge` code), `POST merges/requests` (receiving club opens a request; a six-digit code goes to each account's address), `POST merges/confirm` (command `account_links.memberships.merge`, which gives the joining club user the receiving user's password hash), `DELETE memberships/{id}` (unlink with a version check), merge requests table, e-mails and events.

#### [Minor] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/account_links/commands/memberships.ts:365`

- **What:** The merge command overwrites the joining club user's `passwordHash` in the joining club's scope (and creates that club's membership row). The only audit entry is the one `buildLog` writes in the receiving club (`:409`). The joining club, whose user's credential changed, records nothing.
- **Why:** The spec's *Security* section says "every write outside the request's club runs in that club's scope with its own audit entry", and the phase 2 copy (`account_links.password.copy`) does exactly that. Here club J's administrators cannot see in their own audit log why or when their user's password changed.
- **Fix:** Run the joining side's write as a per-club command in the joining club's job scope (as `account_links.password.copy` does), or write a second audit entry in that scope with its own ids only.
- **Apply elsewhere:**
  - `packages/app/src/modules/account_links/commands/memberships.ts:155` — same pattern, different context, worth a look — the link command creates the origin club's row in the origin club's scope with no audit entry there (a row write, not a credential).

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/account_links/services/merges.ts:111`

- **What:** A merge needs a live session at the joining club (start), a live session at the receiving club (open and confirm), and both six-digit codes sent to the two accounts' own addresses. The codes are stored hashed and bound to the request id. Five wrong entries lock the request for 15 minutes, a new request replaces an open one, and starts are limited to three per user per day (fail-closed limiter).
- **Why:** Neither side can pull in the other's account without proof of both mailboxes and both sessions. Guessing costs at most 5 tries per request and 3 requests per day.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/account_links/commands/memberships.ts:440`

- **What:** Unlink reads the caller's own row in the session scope, locks the account, and accepts only a row id of that account at the version the caller saw. Any other id answers 404 like an unknown one (D-034).
- **Why:** No other person's link can be removed. The account lock and the version check stop concurrent edits.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/account_links/commands/memberships.ts:391`

- **What:** As merged, a merge that brought a stricter role (second factor, staff session) to one side left that side's existing sessions running until their next sign-in. #1185 fixed this within the window: the command now ends those sessions in the same transaction.
- **Why:** Already fixed at the tip (`fe029a07`).
- **Fix:** None needed. See the #1185 fragment for the same gap in the link command.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Privilege gain through merge | covered | both sessions and both mailboxes required |
| Brute force of merge codes | covered | 5 attempts, lock 15 min, 3 starts per day |
| TOCTOU on account rows | covered | advisory lock and re-plan under the lock (BR-GA3) |
| IDOR on unlink | covered | own account only, 404 otherwise |
| Optimistic concurrency | covered | `updatedAt` version on unlink |
| Audit of cross-club credential write | risk surfaced | minor, `commands/memberships.ts:365` |
| Session revocation after a stricter role | covered | fixed by #1185 |
| Enumeration via `merge_address_unknown` | covered | names only whether a typed club exists, as the public club pages already do |

**Next steps — go deeper**

- **[recommended]** Add the joining club's audit entry for the merge's password write and assert it in TEST-GA09.
- `om-auto-sec-report-pr pr:1185` — the follow-up that changed this command's session handling.
- Audit the merge e-mails (`services/mails.ts`) for wording that makes it clear that the code hands over the account, since phishing for the joining code is the remaining social-engineering path.

### #1180 — fix(duties): merge-review follow-ups of phase 3 and phase 5 (#1174)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: the unfilled view and row badge also answer roster staff without a grant (one batch read of the caller's memberships, pure `rosterStaffSessions`), take-over checks eligibility before the version, spec text for REQ-VD13/REQ-VD16, an S-D2 data attribute.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1165` — the take-over and unfilled view this PR adjusts.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/commands/swaps.ts:128`

- **What:** take-over now resolves the target and the caller's access inside `loadTarget`, so an outsider gets 404 whatever version they send; before, a stale version answered 409 and confirmed that a swap request with that id existed.
- **Why:** closes a small existence oracle; a minor still gets 403 after the version check (they can see the slot anyway).
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/services/open.ts:90`

- **What:** the widened read reaches roster staff (a coach or assistant of the group that day, the assigned coach) through the caller's own memberships in the club scope; this matches who may already manage the slots through the commands, and the lists still carry no names.
- **Why:** consistent widening, no new data class exposed.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Existence oracle on take-over | covered (fixed here) | `commands/swaps.ts:128` |
| Authorization widening | covered | roster staff equals the commands' staff rule |
| Scope of the memberships read | covered | caller's person, club scope, sessions' date span |
| Personal data | covered | counts only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1165` — re-read the take-over and unfilled view as a whole at the tip.
- Audit other duties writes for a version check that runs before an eligibility or ownership check (same oracle class).
- Audit `groups.directory.membershipsOf` for a bound on the date span a caller can request.

### #1179 — feat(duties): assignments with acceptance and the fairness view (#1129)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 4 info; 0 withheld.
- Scope: staff assign an eligible adult (`proposed` sign-up holding the place), the person accepts or declines, the tick expires unanswered ones; the candidates picker (`GET /api/duties/slots/{id}/candidates`, full names), the coordinator's fairness view (`GET /api/duties/fairness`, families with full names and counts), the `/club/duties/fairness` page.
- Top OWASP categories: A01. Deep vectors surfaced: none live beyond the eligibility rule filed under #1135.
- Recommended next run: `om-auto-sec-report-pr pr:1135` — the candidates picker and fairness families depend on its age rule.

#### [Nit] A01 Broken Access Control — `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/duties.json:243`

- **What:** the `assign` probe sends a club B slot; no probe sends an own-club slot with a club B `personId`.
- **Why:** the code refuses it today (the person must be in the slot's audience, else 404 `duties_candidate_not_found`), but the body reference is the riskier half of this route and the inventory would not catch a regression.
- **Fix:** add a `foreign-ref` probe with `$A:dutySlot` and `"personId": "$B:guardianPerson"`.
- **Apply elsewhere:**
  - `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/duties.json:165` — `apply-template` lacks the own-session plus foreign-template pair (see #1138).

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/commands/assignments.ts:73`

- **What:** only the staff who manage the slot assign, only an eligible adult of the slot's audience (a minor, an outsider or another club's id reads as 404), and staff never create a `confirmed` sign-up for someone else; accept and decline act only on the caller's own assignment under the slot lock; expiry runs in the club job's scope.
- **Why:** covered; matches the spec's Security section.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/services/fairness.ts:59`

- **What:** the fairness view answers only a coordinator of the requested section or the club administrator (`duties.coordinate` plus the grant); another club's or an uncoordinated section is 404; rows carry the family's adults' full names and counts, never a child, phone or note; no ranking reaches members.
- **Why:** covered; the families are built with the unknown-birth-date default filed under #1135 (`services/fairness.ts:88`).
- **Fix:** follow the #1135 fix.
- **Apply elsewhere:**
  - None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/duties/services/assignments.ts:46`

- **What:** the candidates picker lists the full names of every eligible adult of the slot's audience (a whole section for audience `section`) to the staff who manage the slot, roster staff included.
- **Why:** the spec's design (J-VD04); recorded so Q-VD04 covers staff seeing all eligible families, not only volunteers.
- **Fix:** none unless Q-VD04 narrows it.
- **Apply elsewhere:**
  - None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/duties/services/views.ts:364`

- **What:** the coordinator's "Show phones" also covers people assigned but not yet accepted (`proposed`), still only those who share contact data with staff and still logged.
- **Why:** consistent with the consent gate; noted because the person never chose to volunteer yet.
- **Fix:** none required; optionally limit the reveal to `confirmed` and `swap_requested`.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Staff acting for another person | covered | only `proposed`, the person must accept |
| IDOR on accept and decline | covered | own assignment only, 404 otherwise |
| Cross-club `personId` in the body | covered (probe gap, nit) | audience check; inventory line 243 |
| TOCTOU on capacity with assignments | covered | slot row lock + check constraint |
| Expiry job scope | covered | `system_job`, club scope, slot locks |
| Personal data in fairness | covered | coordinator-only, adults' names only |
| Pagination caps | covered | fairness `pageSize` max 500, candidates paged |
| Club switch on new routes | covered | `dutiesOn`/`runCommand` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1135` after the eligibility fix — families and candidates change with it.
- Add the own-slot plus foreign-person `assign` probe to the isolation inventory.
- Decide with the owner whether "Show phones" should include unaccepted assignments.
- Audit `lib/families.ts` connected components for a family that merges through a guardian of another section (names shown to a coordinator of one section only).

### #1167 — feat(account_links): one password kept in sync and social sign-in across linked clubs (#1140)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: phase 2 of the guardian account spec: the profile route announces a self-service password change (`foundation.password.self_changed`), `account_links.password.copy` copies the new hash into each linked club's user in that club's job scope, a daily retry, password-sync state on `GET me`, and the social sign-in mapping hook `account_links.socialSignIn` called after the D-027 identity lookup.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/account_links/commands/password.ts:52`

- **What:** The copy command takes its target club from the job context only, requires the source row to be of the same account (read in its own scope), and copies only while the source hash still has the fingerprint recorded at the own change. A staff reset or a reset by e-mail at the source is never copied (DD-GA06). Copying ends the target user's sessions (`:57`).
- **Why:** This confirms the copy path checks what BR-GA8 asks for.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/app/api/auth/profile/route.ts:58`

- **What:** The announcement runs only after the platform's `PUT /api/auth/profile` answered 200 for a change that required the current password, which the platform checks. Its scope and user come from the verified session (`getAuthFromRequest`), never from the body.
- **Why:** Only the person's own authenticated change, with the current password, starts a copy.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

#### [Info] A02 Cryptographic Failures — `packages/app/src/modules/account_links/lib/password-sync.ts:48`

- **What:** The membership row stores a SHA-256 fingerprint of the password hash (not the hash itself) to detect a later change at the source. `GET me` compares hashes on the server and returns only a boolean.
- **Why:** The fingerprint is a hash of a salted slow hash and reveals nothing usable. No hash leaves the server.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Copy target scope (no payload scope) | covered | `commands/password.ts`: job-context club, same-account check |
| Staff-started reset propagation | covered | fingerprint guard, `commands/password.ts:52` |
| Session revocation after a credential change | covered | target sessions deleted on copy |
| Password hash exposure | covered | only a boolean leaves `GET me` |
| Social sign-in narrowing after the D-027 read | covered | mapped user must be a live user of the club whose address the sign-in started on; the second-factor rule then applies |
| Event spoofing of `foundation.password.self_changed` | covered | emitted only by the profile route; subscriber uses the emit scope |
| Logging of secrets | covered | no hash or password logged |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` — check the spec's *Security* section end to end against all merged phases.
- Audit the platform's `PUT /api/auth/profile` for a user without a password (social sign-in only): whether a first password can be set without `currentPassword`, which would then be copied to the linked clubs.
- `om-auto-sec-report-pr pr:1161` — the sign-out reason reads the same second-factor rule that the linked clubs now feed.

### #1178 — fix(foundation): narrow the second-factor session inside the verify transaction (#1177)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: `issueUserSession` forks the entity manager with `keepTransactionContext: true`, so the staff idle-timeout narrowing reaches the session row the platform created inside the `verify` route's lock transaction; TEST-2F01 asserts the row's expiry.

#### [Nit] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/services/staff-session.ts:90`

- **What:** `limitStaffSessionAtSignIn` does not check the number of rows its update changed and reports "staff" either way; #1177 was exactly a silent 0-row update, caught only by a new integration assertion.
- **Why:** any later change of connection or transaction context would again leave a staff session with the long platform or "remember me" expiry while the cookies look right.
- **Fix:** treat an update of 0 rows as a failure (end the session and refuse, or throw) so the narrowing fails closed.
- **Apply elsewhere:**
  - `packages/app/src/modules/foundation/services/staff-session.ts:128` — same pattern, different context — worth a look: the activity update reads the row first, so it is less exposed, but it also ignores the update count.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/services/session-issuer.ts:58`

- **What:** the fix is complete for the reported path; the other callers (Google sign-in, own-password change, `account_links` redeem) run without a surrounding transaction or inside one, and the context-keeping fork behaves correctly in both.
- **Why:** every session issued through the helper is now narrowed.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/foundation/services/session-issuer.ts:67`

- **What:** `auth.login.success` is emitted inside the still-open `verify` transaction; if a later step rolls back, a sign-in event exists for a session that was never committed.
- **Why:** a misleading audit signal only; no access is granted.
- **Fix:** optional — emit after the transaction commits.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Session lifetime after step-up | covered | narrowed in the same transaction |
| Fail-closed narrowing | risk surfaced | `staff-session.ts:90` (nit) |
| Session fixation / rotation after MFA | covered | provisional session ended, new one issued |
| Second pooled connection inside a write transaction | covered | context-keeping fork |

**Next steps — go deeper**

- **[recommended]** Audit every `nativeUpdate` that enforces a security limit (session expiry, token spend, lock) for an unchecked affected-row count.
- `om-auto-sec-report-pr pr:1104` — the cap that runs in the same transaction.
- Audit how sessions issued across linked clubs apply the staff session narrowing (`account_links`).

### #1175 — fix(web_push): panel push page review nits from #1166 (#1171)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Scope: panel page icon from the registered Lucide set, a shared `PushMessage` component for status texts, i18n strings and test updates; no route, data or auth change.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none specific; see the #1166 fragment.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/web_push/components/PushMessage.tsx:1`

- **What:** covered: the new component renders catalog texts as React children; the icon name is a literal from the registered set; no raw HTML and no new request.
- **Why:** no injection or access-control surface added.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Stored XSS via rendered texts | covered | catalog strings, React escaping |
| Access control of the page and menu item | covered | unchanged `web_push.use` gate |
| Injection, SSRF, secrets | not applicable | UI-only change |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1166` — the page these nits polish holds the panel confirm rule and the shared-device question.
- `om-auto-sec-report-pr pr:1176` — the panel sign-out change of the same week.
- Audit the panel's icon resolution (`icon` names from widget metadata) for any path where a module-supplied string reaches a dynamic import or a URL.

### #1176 — fix(web_push): panel sign-out removes this browser's push subscription (#1170)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: on panel pages the push client catches the submit of the platform sign-out form (`/api/auth/logout` on this origin), runs the sign-out hooks (bounded by a timeout, never rejecting) and then posts the form; the sign-out hook's DELETE is sent with the silent-refusal headers.
- Top OWASP categories: A07 (covered). Deep vectors surfaced: none new.
- Recommended next run: the shared-device audit (#1166 fragment).

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/web_push/components/WebPushClient.tsx:20`

- **What:** covered: the capture listener acts only on a form whose resolved action is this origin's logout path (`lib/client-state.ts:121`), and `runBeforeSignOut` resolves after all hooks or the timeout and never rejects, so the sign-out always proceeds.
- **Why:** a failing push call cannot block a sign-out, and an unrelated form is never intercepted.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/web_push/components/push-client.ts:143`

- **What:** the subscription is removed only on the two explicit sign-out forms; a session that expires or is revoked elsewhere still leaves it (noted in the #1134 fragment).
- **Why:** the remaining gap is on shared devices only and is accepted as low risk by the spec.
- **Fix:** none required in this PR.
- **Apply elsewhere:** None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/web_push/components/push-client.ts:101`

- **What:** covered: the silent headers only suppress the client's redirect on 401/403 for this one call; the server still requires the session and removes only the caller's row by endpoint.
- **Why:** no authorization change, only UX on a page that is signing out.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Sign-out blocked by a failing hook | covered | `runBeforeSignOut` never rejects, bounded by a timeout |
| Interception of unrelated forms | covered | exact same-origin logout path match |
| Session fixation and rotation | not applicable | platform logout unchanged |
| Subscription left after sign-out | covered for explicit sign-out | other session-end paths in the #1134 fragment |
| CSRF on the logout post | not applicable | platform form, unchanged |

**Next steps — go deeper**

- **[recommended]** Audit the shared-device story across `/club` and `/backend`, including session expiry and revocation, which still leave a subscription behind.
- `om-auto-sec-report-pr pr:1166` — the panel confirm rule this sign-out completes.
- Audit other platform sign-out paths (session-expired redirect, sign-out of all sessions) for a server-side cleanup hook instead of a client one.

### #1165 — feat(duties): swap requests, reminders, unfilled view and help requests (#1128)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 4 info; 0 withheld.
- Scope: swap request after the cut-off and one-tap take-over, the 15-minute `duties:tick` club job (reminders, "still unfilled" notice), the staff unfilled view (`GET /api/duties/open`), the row badge (`GET /api/duties/counts`), "Poproś o pomoc" help requests, the share text, the `duties tick` CLI.
- Top OWASP categories: A04, A01. Deep vectors surfaced: notification flooding (bounded).
- Recommended next run: `om-auto-sec-report-pr pr:1179` — the same notice pipeline gains assignment notices there.

#### [Nit] A04 Insecure Design — `packages/app/src/modules/duties/emails/templates.ts:80`

- **What:** every duties notice, including the broadcast help request to all eligible people of a slot's audience who never signed up, is sent with `optOut: 'never'`.
- **Why:** a staff member with many open slots can send one e-mail per slot every 6 hours to a whole section's families, and recipients cannot unsubscribe from these broadcasts; the per-slot 6-hour rule and the per-user write limit bound but do not stop it.
- **Fix:** keep `never` for personal notices (reminders, assignment, release) and let recipients opt out of broadcast help requests, or cap help requests per staff member per day.
- **Apply elsewhere:**
  - `packages/app/src/modules/duties/commands/swaps.ts:81` — the swap request also broadcasts to the circle (one per sign-up, so bounded).

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/commands/swaps.ts:128`

- **What:** take-over loads the request under the slot's row lock, checks the caller's eligibility before the version, refuses a minor, a person already on the slot and an overlap; the second concurrent take-over finds the request `swapped`. At merge time an outsider with a stale version got 409 (request exists) instead of 404; #1180 moved the eligibility check into `loadTarget`, so the tip answers 404.
- **Why:** covered at the tip.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/services/open.ts:115`

- **What:** the unfilled view and the row badge list only slots the caller manages (grant or, since #1180, roster staff of the session); the optional `sectionId` filter only narrows; arbitrary `occurrenceIds` (max 100) of sessions the caller does not manage or of another club are left out; no names are returned.
- **Why:** covered.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/services/reminders.ts:39`

- **What:** the tick runs per club with the club job's trusted scope (`system_job`), reads nothing while the club has duties off, and keys every notice by record and slot start, so a re-run sends nothing twice; the `duties tick --tenant --org` CLI is shell-only.
- **Why:** covered.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/duties/lib/share-text.ts:1`

- **What:** the group-chat share text is built in the browser from slot names, windows and free places only; its input type carries no volunteer, phone or note.
- **Why:** no personal data leaves Vereino through the copied text.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| IDOR on swap request and take-over | covered | own sign-up only; take-over needs eligibility |
| TOCTOU on concurrent take-overs | covered | slot row lock; second finds `swapped` |
| Existence oracle via version check | covered at tip | fixed by #1180 |
| Club switch on new routes and the tick | covered | `dutiesOn` in `open`, `counts`, help request; tick skips a club with duties off |
| Background job scope | covered | `clubJobWorker` + `jobCommandContext` |
| Notification flooding | risk surfaced (nit) | `packages/app/src/modules/duties/emails/templates.ts:80` |
| Personal data in notices | covered | params: slot, activity, start only |
| Personal data in staff lists | covered | counts only, no names |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1179` — assignment notices extend the same no-opt-out pipeline.
- Decide an opt-out or daily cap for broadcast help requests with the owner.
- Audit `foundation` dispatch idempotency keys for cross-club collisions (`duties:<kind>:<id>:<version>` relies on unique ids).

### #1166 — feat(web_push): reminder pushes and the panel push page (phase 3, #1125)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Scope: `reminders` allow-list entries (medical, SZSP, pilot) with generic templates; the panel page `/backend/profile/push` and its user-menu item; the app-start confirm on panel pages restricted to a subscription this browser stored for the signed-in user (`ownOnly`); shared push settings hook.
- Top OWASP categories: A04. Deep vectors surfaced: shared-device takeover on member pages.
- Recommended next run: the shared-device audit named below.

#### [Nit] A04 Insecure Design — `packages/app/src/modules/web_push/components/WebPushClient.tsx:44`

- **What:** the review fix limits the app-start confirm to the user's own stored subscription on panel pages only; on member pages the confirm still sends whatever subscription the browser holds, which moves it to the person now signed in.
- **Why:** on a shared device a person who never turned push on starts receiving pushes because an earlier person granted the browser permission; the earlier person stops receiving them there (which is the privacy-positive half). The impact is unexpected notices, not another person's data.
- **Fix:** apply the same own-subscription rule on member pages, or show a one-time "push is on for this device — keep it?" prompt when the confirm would move the row.
- **Apply elsewhere:**
  - `packages/app/src/modules/web_push/commands/subscriptions.ts:90` — same pattern, different context — worth a look: the server side of the move; it could refuse a silent move and let only an explicit subscribe move a row.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/web_push/lib/push-copy.ts:39`

- **What:** covered: the medical reminder names neither the person nor the exam, and the SZSP and pilot reminders say only that a reminder waits; `operator_pilot_ending` (an operator e-mail) is not on the list.
- **Why:** no health data and no operator data on a lock screen or with a push service.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/web_push/backend/profile/push/page.meta.ts:7`

- **What:** covered: the panel page and its menu item require authentication and `web_push.use`, and the page reads and writes only through the caller's own routes.
- **Why:** staff see only their own devices; there is no admin view of others' devices, as the spec requires.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/web_push/lib/client-state.ts:109`

- **What:** covered: `mayConfirmOnPanel` renews a subscription on a panel page only when the id this browser stored is one of the signed-in user's devices; an unknown or missing id renews nothing.
- **Why:** on a shared office computer the next staff member does not take over the previous one's subscription.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Health data in push payloads | covered | generic medical reminder template |
| Staff-only page reachable by members | covered | `requireFeatures: ['web_push.use']`, own rows only |
| Shared-device takeover (panel) | covered | `lib/client-state.ts:109` |
| Shared-device takeover (member pages) | risk surfaced | `components/WebPushClient.tsx:44` (Nit) |
| Wildcard grants through menu items | covered | menu item gated on the page's own feature |
| Stored XSS on the panel page | covered | device labels and texts rendered by React |

**Next steps — go deeper**

- **[recommended]** Audit the shared-device story across `/club` and `/backend` (permission granted by one person, subscription confirmed for the next, sign-out paths that leave the row) and decide one rule for both surfaces.
- `om-auto-sec-report-pr pr:1176` — the panel sign-out hook completes this page's lifecycle.
- Audit every reminder producer (`people`, `activities`, `pilot_register`) for in-app notices whose `linkHref` could carry a person id the push then exposes in its click target.

### #1173 — feat(duties): open slots on a club event as a whole in Looking for volunteers (#1164)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: `GET /api/duties/my` also lists open event-wide slots whose planned part's group is the caller's or a ward's (`eventPartFor` in `lib/my-duties.ts`), with unit tests.
- Top OWASP categories: A01. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1135` — the unknown-birth-date rule also decides this list.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/services/my.ts:132`

- **What:** every open event slot of the 30-day window is read in the caller's club scope and kept only when a planned part's group is the caller's or a ward's on that part's date; the response names no volunteer and no other family.
- **Why:** covered; the read is bounded by the window and the club's few events.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/duties/lib/my-duties.ts:43`

- **What:** the eligibility shortcut counts a person without a birth date as an adult.
- **Why:** filed once as a minor under #1135 (same rule, same fix); not counted again here.
- **Fix:** follow the #1135 fix.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope on the widened read | covered | club scope + in-memory group check |
| Guardian reach | covered | wards from the caller's own grants |
| Personal data | covered | slot facts only |
| Fail-closed on unknown age | filed under #1135 | `lib/my-duties.ts:43` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1135` after the eligibility fix.
- Add a unit case for a ward without a birth date to `lib/__tests__/templates-my.test.ts` once the rule is decided.
- Audit the Today tile count for the same list (`summary=today`) after the fix.

### #1172 — feat(foundation): club names in linked people's notification titles (#1143)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: `createClubNotificationBatch` and the optional DI hook `foundation.clubTitle`. Recipients with a membership row in the sending club get a `…WithClub` title key with the club's short name. All 12 Vereino notification call sites move to the new helper, 70 new catalog keys are added, and web push matches allow-listed variants by base key.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/account_links/services/club-title.ts:15`

- **What:** The hook reads only the sending club's own membership rows (`membershipsOfUsers` with the club's tenant and organization) and that club's short name. A failing hook means no prefix, never a lost notification.
- **Why:** Nothing of another club is read or shown. The stored `titleKey` variant tells the sending club only what its own membership rows already say (the recipient's account is linked somewhere).
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

#### [Info] A03 Injection — `packages/app/src/modules/foundation/lib/club-title.ts:1`

- **What:** The club's short name (set by the club administrator, at most 100 characters) reaches notification titles as an i18n variable that the browser renders through React (escaped). Web push keeps its own allow-listed template (`web_push/services/outbox.ts`).
- **Why:** No HTML sink was found for the variable.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cross-club read in notification fan-out | covered | own-club rows only |
| XSS through the club name | covered | i18n variable, React-escaped |
| Failure mode | covered | hook failure → no prefix, notification still sent |
| Privacy: linked status visible to the sending club | covered | already implied by its own membership rows |
| Push payload content | covered | base-key allow-list unchanged |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1168` — the other view that combines data of several clubs.
- Check that no e-mail template renders the notification title as raw HTML.
- `om-auto-sec-report-pr pr:1172 --deep-scan` — confirm that every `notificationService.createBatch` call outside the 12 moved sites still carries a club scope.

### #1168 — feat(account_links): All clubs — combined agenda and what needs action (#1141)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 0 nit, 2 info; 0 withheld.
- Scope: phase 3 of the guardian account spec: `GET /api/account_links/all/actions` and `GET /api/account_links/all/calendar`. For each club of the caller's account they run the optional `account_links.allClubs.<module>` contributors (people, payments, communication, activities) as that club's own user, in its own scope and request container.

#### [Minor] A01 Broken Access Control — `packages/app/src/modules/account_links/services/links.ts:314`

- **What:** `clubsOfAccount` keeps another club in the list as long as its user is not deleted (`clubUser` checks only `deletedAt`). A user that club B blocked (`isConfirmed = false`: sessions ended, sign-in refused) still gets a subject in `subjectOf` (`services/all-clubs.ts:69`). B's contributors then answer for it, because RBAC features stay on a blocked user.
- **Why:** A person whom club B blocked keeps seeing B's sessions of their wards, payments due and unread messages through "All clubs" on club A's address. This works around B's decision to cut the account off, which the spec's *Security* rule ("a guardian who lost the guardian role in B sees nothing from B") intends to prevent.
- **Fix:** Leave out clubs whose user is not confirmed in `clubsOfAccount` (and in `GET me`'s list). Optionally the subject could also refuse a blocked user, so every contributor fails closed.
- **Apply elsewhere:**
  - `packages/app/src/modules/account_links/services/links.ts:335` — same pattern, different context, worth a look — `linkedClubs` lists a blocked club with its address and sync state (display data only).

#### [Info] A01 Broken Access Control — `packages/app/src/modules/account_links/services/all-clubs.ts:84`

- **What:** Each contributor gets only one club's scope and user, re-checks the features its own routes need through `holds()` (`people.self`, `payments.view_own`, `communication.view`), and resolves wards through the scope contract. Each answer is reduced to an allow-listed shape (`checkedList`), and `account_id` never leaves.
- **Why:** No club's part is computed with another club's grants, and a contributor's extra fields are dropped.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/account_links/api/all/calendar/route.ts:1`

- **What:** The calendar window is capped at 31 days (400 `range_invalid` beyond). A failing club answers `unavailable` alone and is logged with the tenant id only.
- **Why:** This bounds the work one request can cause across clubs and keeps personal data out of logs.
- **Fix:** None needed. A per-user rate limit would bound the fan-out further (one request runs N clubs × 4 contributors).
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cross-club data in combined views | covered | one scope and user per contributor; allow-listed shapes |
| Grants of the other club re-checked | covered | `holds()` per contributor |
| Blocked or suspended account in another club | risk surfaced | minor, `services/links.ts:314` |
| Cache-key scope leakage | covered | request container per club; `no-store` |
| Pagination / fan-out limits | covered | 31-day window; per-club failure isolated |
| Error shape | covered | `unavailable` state, no stack or ids of other clubs |

**Next steps — go deeper**

- **[recommended]** Fix the blocked-account gap in `clubsOfAccount` and add a TEST-GA case: B blocks the person, and A's "All clubs" must then omit B.
- Audit the four `all-clubs-contribution.ts` files for the lapse read-only rule of `pilot_register` and the departure date, so a club that left or lapsed shows nothing.
- `om-auto-sec-report-pr pr:1168 --deep-scan` — look for other readers that treat "not deleted" as "may act" for a platform user.

### #1163 — feat(duties): duty slots on a club event as a whole (phase 5, #1130)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 4 info; 0 withheld.
- Scope: slots on a club event as a whole (`clubEventId`, audience `event`), the new `activities.occurrenceFacts.clubEventParts` read, `GET /api/duties/club-events/{id}`, event slots on every part's session page, event cancel/change subscribers, a migration with `duties_slots_target_check`, isolation probes.
- Top OWASP categories: A01. Deep vectors surfaced: none live.
- Recommended next run: `om-auto-sec-report-pr pr:1179` — assignments and the fairness view build on the event targets added here.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/occurrence-facts.ts:242`

- **What:** `clubEventParts` reads the event, its parts and their sessions with the caller's tenant and organization spread into every query; an unknown, removed or other-club event is null (404 in `duties`).
- **Why:** covered; the cross-module read stays a scalar-id contract, no ORM relation.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/services/session.ts:293`

- **What:** an event slot is managed (create, edit, cancel, release, help request) only by a coordinator grant of the event's section or the club administrator; for a whole-club event (no section) `grantContaining` fails closed for coordinators because the target's `sectionId` is null.
- **Why:** covered.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/duties/services/views.ts:267`

- **What:** the staff of any one part session see the full names of every volunteer of the event's slots, including guardians from the other parts' groups, and a person eligible through any part can open each part's session header (activity, place, time).
- **Why:** this is the spec's stated design (REQ-VD16, S-D1); recorded so the Q-VD04 legal-basis answer covers names shown across groups of one event.
- **Fix:** none unless Q-VD04 narrows who may see full names.
- **Apply elsewhere:**
  - None found.

#### [Info] A08 Software and Data Integrity Failures — `packages/app/src/modules/duties/subscribers/club-event-updated.ts:26`

- **What:** the new subscribers prefer the emitter's context scope and fall back to the payload's tenant and organization.
- **Why:** the payload is emitted by server code only; the repository-wide pattern was already filed as a nit in the 2026-11-27 report, not re-reported here.
- **Fix:** follow the repository decision on that pattern.
- **Apply elsewhere:**
  - `packages/app/src/modules/duties/subscribers/club-event-cancelled.ts:26`, `packages/app/src/modules/duties/subscribers/series-deleted.ts:25` — same fallback.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cross-club event id | covered | scoped `clubEventParts`; probes for `club-events/{id}` and `POST /slots` with `clubEventId` |
| IDOR on event slot management | covered | `isEventCoordinator` / `isSlotCoordinator` |
| Whole-club event without section | covered | coordinator grant does not match a null section |
| Personal data across groups | covered (by design, info) | `services/views.ts:267` |
| Subscriber payload scope | covered (known pattern) | `subscribers/club-event-updated.ts:26` |
| Data model integrity | covered | `duties_slots_target_check` keeps exactly one target |
| Event cancellation reaching slots | covered | subscribers plus the daily reconciliation |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1179` — assignment and fairness reuse the event target and full names.
- Audit `activities` club-event section changes against open event slots (`club_event_section_fixed`) with an integration probe.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` — confirm Q-VD04 covers full names across an event's groups.

### #1160 — fix(web_push): phase 1 review follow-ups (#1136)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 5 info; 0 withheld.
- Scope: review follow-ups of phase 1 — test-push limit under an advisory lock, preference save as one compare-and-set statement, concurrent subscribe of the same endpoint, VAPID cache with a 10-minute lifetime (rotation without restart), restored-session template without the venue, `sw.js` click fallback to a new window, refused-send logging with ids only.
- Top OWASP categories: A04 (covered). Deep vectors surfaced: none.
- Recommended next run: none specific to this PR; the module's open item is the device cap (#1134 fragment).

#### [Info] A04 Insecure Design — `packages/app/src/modules/web_push/services/own-rows.ts:74`

- **What:** covered: the one-per-minute test push now counts and inserts under a per-user advisory transaction lock, so two quick taps cannot both pass.
- **Why:** closes a check-then-insert race that would have doubled the test-push budget.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/web_push/commands/subscriptions.ts:215`

- **What:** covered: the preference save checks the version and writes in one `UPDATE … WHERE updated_at = …`, answering 409 when no row changed; a concurrent first subscribe of the same endpoint confirms the winner's row instead of failing.
- **Why:** deterministic winner for concurrent writers, as the review checklist asks.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A02 Cryptographic Failures — `packages/app/src/modules/web_push/services/vapid.ts:74`

- **What:** covered: the key pair is cached for 10 minutes (a missing pair retried after a minute; a Vault outage keeps the pair already read), so a rotation reaches every process without a restart; the private key is still never logged or returned.
- **Why:** a leaked key can be rotated within minutes.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/web_push/lib/categories.ts:92`

- **What:** covered: a restored session is pushed with its own template that reads `activity` and `date` only, so no staff-typed venue reaches the lock screen for that variant (the moved template still reads `to`, noted in the #1134 fragment).
- **Why:** narrows lock-screen content as the spec's content minimisation asks.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A01 Broken Access Control — `packages/app/public/sw.js:102`

- **What:** covered: when navigating an uncontrolled window fails, the click opens a new window on the same resolved target; the origin rule is unchanged (the remaining defence-in-depth gap of `samePath` is in the #1134 fragment).
- **Why:** no new navigation target is introduced.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| TOCTOU on the test-push limit | covered | advisory lock per organization and user |
| Lost update on preferences | covered | compare-and-set update |
| Concurrent subscribe of one endpoint | covered | unique key plus confirm of the winner |
| Key rotation reaching running processes | covered | 10-minute cache lifetime |
| Secrets or personal data in the new log line | covered | ids, status and payload size only (`services/outbox.ts:427`) |
| Lock-screen content of restored sessions | covered | template without the venue |
| Open redirect on click fallback | covered | same target as before; see #1134 for the `samePath` nit |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1134` — the follow-ups leave the device cap and the refused-key subscriptions open; that run's recommended audit is the remaining risk.
- Audit the advisory-lock keys used across modules (`hashtextextended` of organization and user strings) for collisions between unrelated locks of the same club.
- Audit Vault outage behaviour of `readVapidKeys` together with the key-store breaker (a long outage keeps a possibly rotated-out key in use).

### #1146 — feat(account_links): link a second club by its invitation and switch clubs (#1139)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 1 .ai/tmp/om-auto-sec-report-pr/withheld/pr-1146-2026-12-06.md -->

- Findings: 0 blocker, 1 major, 0 minor, 2 nit, 3 info; 1 withheld.
- Scope: new module `account_links` (phase 1 of the guardian account spec): membership rows across clubs, single-use handoff codes (link request, link, switch), the invitation-page link flow, the member club switcher, the `foundation.sessionPolicy` hook (strictest role across linked clubs), cleanup job, club-deletion part beyond the tenant, and the matching foundation hooks.

#### [Major] A07 Identification and Authentication Failures — withheld

Details withheld for private disclosure: this weakness is live on the base branch. No location is published until it is fixed.

#### [Nit] A01 Broken Access Control — `packages/app/src/modules/account_links/subscribers/account-closed.ts:24`

- **What:** The subscriber takes the club scope from the trusted event context, but falls back to `tenantId` / `organizationId` from the event payload when the context lacks them.
- **Why:** AGENTS.md says never to trust payload scope. Impact is small: the cleanup it starts only deletes rows whose user is gone, and only inside the scope it is given.
- **Fix:** Return early when `ctx.tenantId` or `ctx.organizationId` is missing, or require the two to match the payload, as the `password-self-changed` subscriber does.
- **Apply elsewhere:**
  - None found in `account_links` (the other subscriber already refuses a context without a scope).

#### [Nit] A04 Insecure Design — `packages/app/src/modules/account_links/data/queries.ts:150`

- **What:** `deleteLoneRows` (the approved system-scope sweep of the club deletion) deletes every membership row in the whole table that has no sibling, without the BR-GA3 account lock. The dry run (`count`) counts only the rows the deleted club's rows leave alone.
- **Why:** A lone row left by an unrelated race (for example a concurrent unlink in another club) is deleted silently by another club's deletion. The dry run and the real run can then report different numbers, which weakens the operator's check before an irreversible step.
- **Fix:** Limit the sweep to the account ids the deleted club's rows carried (read in its scope before the tables go), and take `lockAccount` for each one.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/account_links/data/queries.ts:96`

- **What:** Every caller of the system-scope read `membershipsOfAccount` takes the `accountId` from a row read with `ownMembership` in one trusted club scope (session user, a redeemed code's subject, or a command's job scope). It returns ids and scope only, and each further read narrows to one found club. The handoff code lookup (`services/handoffs.ts:73`) compares the code's host club with the request's `Host` club (peek, redeem, link requests) or with the session's club (link confirmations), and answers 404 like an unknown code otherwise.
- **Why:** These are the Q-GA01 exceptions listed in AGENTS.md. They were checked and narrow as recorded.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/next.config.ts:228`

- **What:** Handoff codes travel in the URL path (`/club/link/<code>`). They are single use, expire in 60 seconds (15 minutes for a link request), are bound to their host club, and are served with `Referrer-Policy: no-referrer` and no-store. Peek and redeem are rate-limited per IP and per code.
- **Why:** These controls keep the risk of a leaked code low. A leaked code still signs in its holder until it is used or expires.
- **Fix:** None needed now. Keep the 60-second lifetime for switch codes.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/account_links/commands/memberships.ts:53`

- **What:** Every `account_links` command takes its club from the job context only (`trustedClub` refuses a context without `systemActor` and a scope). The link command re-checks the invitation, the e-mail hash match (BR-GA5) and BR-GA1 / BR-GA2 under the advisory lock before it writes.
- **Why:** This confirms the commands never take a scope from the input.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| System-scope reads narrow to one club | covered | `data/queries.ts:96`; every caller starts from an own-scope row |
| Host binding of handoff codes | covered | `services/handoffs.ts:73` |
| Withheld vector | risk surfaced | see withheld finding |
| Signed URLs / magic links (expiry, single use) | covered | token-link service; single use, 60 s or 15 min |
| Login CSRF with an attacker's own code | covered | "Continue as ..." tap names the account |
| Enumeration of clubs or invitations | covered | `link-requests` answers one 404 for every cause |
| Payload scope in subscribers | risk surfaced | nit, `subscribers/account-closed.ts:24` |
| Global sweep on club deletion | risk surfaced | nit, `data/queries.ts:150` |
| Rate limiting on sessionless routes | covered | per IP and per code |
| Logging of codes or hashes | covered | raw codes never logged; audit holds one club's ids |
| Cache-key scope leakage | covered | `no-store` on every answer |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1169` — the merge flow is the other way two club users become one account; re-run it once the open findings of this window are fixed.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` — re-check the *Security* section's claims against the merged phases.
- Audit the `foundation` token-link service (P-10) for constant-time hash comparison and token entropy, since the handoff and invitation lookups depend on it.
- `om-auto-sec-report-pr pr:1146 --deep-scan` — sweep the other `registerClubDeleteBeyondTenant` contributors for global sweeps without an account lock.

### #1161 — feat(foundation): say why a role change ended the session; club name in the member header (#1152)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: a wrapper around the platform's `GET /api/auth/session/refresh`. When that route redirects to `/login`, it reads the browser's last `auth_token`, checks its signature and expiry, and adds `signed_out=role_changed` when the token's session is gone and the user now holds the second-factor requirement the token's roles lacked. Also: a login widget message, and the club name in nine member headers.

#### [Nit] A04 Insecure Design — `packages/app/src/modules/foundation/services/signed-out-reason.ts:35`

- **What:** On the unauthenticated refresh route, any request that carries a validly signed, unexpired access token whose session has ended now triggers a session lookup, a role read and an RBAC check (including the linked-club hook) before the redirect. The route has no rate limit of its own.
- **Why:** This adds a little extra work for each such request. Only a holder of a recent genuine token can trigger it, and it stops when the token expires.
- **Fix:** Skip the lookup when the token's roles already hold the requirement (that is decidable from the claims alone, before any DB read), or put the route behind the platform's rate limiter.
- **Apply elsewhere:**
  - None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/services/signed-out-reason.ts:38`

- **What:** User, scope and roles come only from the verified token's claims (`verifyJwt`), and the session is read by the token's id. Any failure returns the platform's redirect unchanged, and the reason never grants or refuses access.
- **Why:** The reason only explains. An attacker cannot forge one for another user without a valid token.
- **Fix:** None needed.
- **Apply elsewhere:**
  - None found.

#### [Info] A05 Security Misconfiguration — `packages/app/src/app/api/auth/session/refresh/route.ts:13`

- **What:** The local patch wraps only `GET`. `POST`, `metadata` and `openApi` pass through unchanged, so the platform's cookie clearing and redirect target are kept.
- **Why:** The wrapper adds no open-redirect surface: it only appends a fixed query value to a location it has checked is the login page.
- **Fix:** None needed. Keep this wrapper on the upgrade checklist for the platform route.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| JWT algorithm / expiry checks | covered | platform `verifyJwt` |
| Open redirect on the login location | covered | fixed reason appended to a login location only |
| Information leak about another user | covered | only the token holder learns their own reason |
| DB work on an unauthenticated route | risk surfaced | nit, `signed-out-reason.ts:35` |
| Member header XSS (club name) | covered | rendered as text |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1185` — the session-ending rules this reason explains.
- Add the refresh route to the sessionless rate-limit set if other unauthenticated routes are rate-limited there.
- Track the local patch of `session/refresh` in the upstream backward-compatibility checklist.

### #1158 — fix(ops): give the Vault image's copied files an explicit mode (#1110)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: `docker/vault/Dockerfile` adds `chmod 0644` to `vault.hcl`, `a+rX` to the policies and `0755` to the entry script after `COPY`; lesson and run log. Infrastructure findings are judged from repository files only.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1186` — the check that now enforces this pattern.

- **Info:** The modes are the minimum the non-root `vault` user needs; nothing becomes group- or world-writable, the files hold no secret (config and policies only), and the base image stays pinned by digest.
- **Info:** The listener remains plain HTTP on the private network by design (D-039 comment in the Dockerfile); unchanged by this PR.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Over-permissive file modes | covered | read/execute only, no write bits added |
| Secrets in the image | covered | no shares or tokens copied |
| Base image pinning | covered | tag plus digest |
| all other vectors | not applicable | image build only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1186` — the repository-wide guard for copied file modes.
- `om-auto-sec-report-pr pr:1107` — the seal-state monitoring of this image.
- Audit whether the Vault listener needs TLS on the VPS's Docker network (it has no WireGuard layer there, unlike Railway) — a design question outside this PR.

### #1138 — feat(duties): duty templates, /club/duties and the Today tile (#1127)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Scope: section duty templates (CRUD for coordinators, apply to a session for its staff), `GET /api/duties/my` ("My duties" and "Looking for volunteers" across the club, the caller's and their wards' groups), the `/club/duties` pages and the Today tile widget.
- Top OWASP categories: A01. Deep vectors surfaced: none beyond the eligibility rule filed under #1135.
- Recommended next run: `om-auto-sec-report-pr pr:1135` — the unknown-birth-date rule also feeds this PR's "Looking for volunteers".

#### [Nit] A01 Broken Access Control — `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/duties.json:165`

- **What:** the `apply-template` probe sends a club B occurrence with a club B template; no probe pairs an own-club session with a foreign template id.
- **Why:** the code is safe today (`findTemplate` is scoped and the template's section must equal the session's), but the inventory would not catch a regression that dropped the template scope.
- **Fix:** add a `foreign-ref` probe with `$A:dutyOccurrence` and `$B:dutyTemplate`.
- **Apply elsewhere:**
  - `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/duties.json:243` — `assign` has no own-slot plus foreign `personId` probe (see #1179).

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/services/templates.ts:87`

- **What:** template reads are limited to sections the caller coordinates or coaches a group of, or to a session the caller is staff of; writes require a coordinator grant of the section; applying requires staff of the session and a template of the same section.
- **Why:** covered; another club's section or template answers 404.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/services/my.ts:89`

- **What:** "Looking for volunteers" derives the wards from the caller's own `guardian` grants and the caller's `self` person; nothing is taken from the request; the list names no volunteer. The eligibility shortcut at `packages/app/src/modules/duties/lib/my-duties.ts:43` repeats the unknown-birth-date default filed as a minor under #1135.
- **Why:** covered, apart from the cross-referenced rule.
- **Fix:** follow the #1135 fix.
- **Apply elsewhere:**
  - None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/duties/components/TodayDutiesTile.tsx:37`

- **What:** the Today tile reads the switch (`GET /api/duties/status`) before its first duties read, so a club with duties off raises no refused call on a `/club` spot.
- **Why:** follows the repository rule for `/club` spot widgets.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| IDOR on templates | covered | section grant checks in `services/templates.ts` and `commands/templates.ts` |
| Cross-club template reuse | covered (probe gap, nit) | scoped `findTemplate`; inventory line 165 |
| Guardian reading wards' slots | covered | ward ids from the caller's own grants only |
| Club switch on the new routes | covered | `dutiesOn`/`runCommand` in `my`, `templates`, `apply-template` |
| Encryption of free text | covered | template `items` and slot `notes` in the encryption map, read with `findWithDecryption` |
| Pagination caps | covered | `MY_PAGE_SIZE_MAX`, templates max 100 |
| Fail-closed on unknown age | risk surfaced (filed under #1135) | `packages/app/src/modules/duties/lib/my-duties.ts:43` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1135` after the eligibility fix — the same rule decides this PR's open-slot list.
- Add the own-session plus foreign-template probe to the duties isolation inventory.
- Audit `findGroups`/`membershipsOf` contracts for scope narrowing on the ids passed in from grants.

### #1154 — feat(people): theme choice (system, light, dark) in the member profile (#1153)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: an "Appearance" section on `/club/profile` that sets the platform `ThemeProvider` choice (system, light, dark) per device; i18n strings and one integration test. No route, entity or server write.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none specific; the theme is client-only.

#### [Info] A03 Injection — `packages/app/src/modules/people/components/club/ThemeSection.tsx:13`

- **What:** covered: the chosen value is checked against a fixed list before `setTheme`, labels come from catalog keys, and nothing is rendered as raw HTML; the value is stored only in the browser under the platform's own key.
- **Why:** there is no path for a theme value to reach markup, a class name from another person, or the server (no stored XSS surface).
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/people/components/club/ThemeSection.tsx:5`

- **What:** covered: the choice is per device and per club address; storing it per person is called out as a new field (Ask First), so no personal preference data is added to the account.
- **Why:** no new personal data and no new API.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Stored XSS via theme value | covered | allow-listed values, per-device storage |
| Access control | not applicable | no route or server data |
| Cross-club leakage | not applicable | browser storage is per origin (one origin per club) |
| Injection, SSRF, secrets | not applicable | UI-only change |

**Next steps — go deeper**

- **[recommended]** Audit the platform `ThemeProvider`'s pre-hydration script for how it reads the stored value (a tampered local value must map to a fixed class, never be interpolated).
- `om-auto-sec-report-pr pr:1134` — the same profile page gained the push section and its spot in the same window.
- Audit the `/club/profile` page's injection spots (`vereino:club:profile:sections`) for widgets that call refused routes.

### #1144 — docs(backlog): file the guardian account phase stories E39-S02…S06 (#1082)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: docs only. Records the Q-GA01 and Q-GA04 defaults in the guardian account spec, sets it to `Ready for implementation`, files phase stories E39-S02…S06 in `.ai/specs/backlog.md`, and adds run logs.

#### [Info] A04 Insecure Design — `.ai/runs/2026-12-03-issue-1082-guardian-account-backlog.md:1`

- **What:** The run log records the phase stories' risk labels. Phases 1, 2 and 4 (system-scope reads, credential handling, account merge) are `risk-high`. Phase 3 ("All clubs") is `risk-medium`, although it runs other clubs' contributors on behalf of one session.
- **Why:** The labels match the surfaces, except that phase 3 also reads data across tenants. The #1168 fragment found a minor access gap there.
- **Fix:** Consider `risk-high` for any later story that reads data of several clubs in one request.
- **Apply elsewhere:**
  - None found.

#### [Info] A04 Insecure Design — `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md:4`

- **What:** The status line records that security exceptions (Q-GA01 system-scope reads, Q-GA04 password copy) were applied by default after the auto-decide timeout.
- **Why:** This is the same governance note as in the #1103 fragment: valid under the repository's rule, but weaker evidence for a security boundary.
- **Fix:** Ask for an explicit owner confirmation of both.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets or hostnames in docs | covered | none found |
| Prompt injection in backlog or run logs | covered | none found |
| Risk labelling of security-heavy stories | covered | phase 3 at `risk-medium` noted (info) |
| Approval evidence for security exceptions | risk surfaced | info |

**Next steps — go deeper**

- **[recommended]** Get the owner's explicit confirmation of Q-GA01 and Q-GA04 on #1082 and record it in the spec's changelog.
- Use `risk-high` for future stories that read several clubs' data in one request.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` — the spec these stories implement.

### #1159 — fix(open_events): duplicate-submit race, trusted subscriber scope, list paging in SQL (#1133)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: review follow-ups of phase 2 — a retry of the sessionless submit after a live-entry unique violation, the club-event-cancelled subscriber taking its scope only from the trusted event context, and the organiser's entry list paged in SQL.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/open_events/subscribers/club-event-cancelled.ts:29`

- **What:** verified fixed: the subscriber now ignores any scope in the payload and does nothing without the emitter's `tenantId`/`organizationId`; the daily job's sweep closes the entries instead.
- **Why:** before the fix a payload-scoped delivery could have run the cancellation (which writes and e-mails) in the wrong club.
- **Fix:** none.
- **Apply elsewhere:**
  - None found — the other `open_events` subscribers (`club-event-updated.ts`) only re-sync facts with the context scope.

#### [Info] A04 Insecure Design — `packages/app/src/modules/open_events/commands/entries.ts:311`

- **What:** verified: two identical concurrent submits now end in one row; the loser's transaction is retried once and takes the duplicate path (same 202, a new link), so the race neither leaks an error that reveals an existing entry nor creates a second row.
- **Why:** keeps BR-OE3's uniform answer under concurrency.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/open_events/services/entry-views.ts:258`

- **What:** checked: paging in SQL keeps the organiser scope (`openEventId` in the organised set, trusted scope, `unconfirmed` excluded); a search term still decrypts every matching row of the organised events in memory.
- **Why:** bounded by the 300-entry event cap, so no practical resource exhaustion.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| TOCTOU on duplicate submit | covered | partial unique index plus a single retry (`commands/entries.ts:311`) |
| Background jobs take the trusted scope | covered | `subscribers/club-event-cancelled.ts:29` |
| Pagination caps | covered | `pageSize` bounded by the list schema; SQL `limit`/`offset` |
| Error-shape enumeration | covered | the retried duplicate returns the same 202 |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1121` — the phase this PR hardens; its capacity rule is the remaining risk.
- Audit every persistent subscriber in the app for payload-derived scope (the pattern this PR removed).
- Audit the in-memory search paths of encrypted lists for an upper bound when a module has no entry cap.

### #1137 — feat(web_push): push messages, attendance requests and lifts; per-person cap and Today card (phase 2, #1124)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 4 info; 0 withheld.
- Scope: allow-list entries and generic templates for `messages`, `attendance` and `lifts`; the hourly cap with one collapsed notice; `Topic`/tag grouping; the read-only DI contract `lifts.clubSwitch`; the Today push card on `vereino:club:today:sections`.
- Top OWASP categories: A04. Deep vectors surfaced: per-person cap counted per device.
- Recommended next run: the device-cap audit named in the #1134 fragment (the cap here multiplies with the device count).

#### [Nit] A04 Insecure Design — `packages/app/src/modules/web_push/lib/cap.ts:27`

- **What:** the spec's per-person cap ("at most 6 sent non-urgent rows per user per rolling 60 minutes", spec *Domain Vocabulary*) is implemented per device (`services/outbox.ts:273` counts by `subscriptionId`), and urgent session changes are never capped.
- **Why:** together with the missing device cap (see #1134) the limit on what one person receives scales with their device count, and a staff member who keeps moving a session within 12 hours of its start can send uncapped urgent pushes; the impact is nuisance, not data exposure.
- **Fix:** either record the per-device reading in the spec (it is a deliberate choice in the code comment) or count per user; consider a small cap on urgent pushes per session.
- **Apply elsewhere:**
  - None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/web_push/lib/push-copy.ts:34`

- **What:** covered: message, attendance and lift pushes use fixed texts with no parameter (no sender, ward, place or message text), matching DD-WP04.
- **Why:** nothing a person wrote reaches a lock screen or a push service.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/lifts/services/club-switch.ts:13`

- **What:** covered: the new `lifts.clubSwitch` contract is read only, takes the caller's scope and returns a boolean; `web_push` resolves it optionally.
- **Why:** no cross-club or cross-module write path.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/web_push/widgets/injection/today-push/widget.ts:9`

- **What:** covered: the Today card is gated on `web_push.use`, asks `feature-check` before any push read and reads nothing on a device that cannot be offered push; the "Not now" server copy is the caller's own preferences row.
- **Why:** no refused call reaches the page and no other person's state is read.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/web_push/services/outbox.ts:262`

- **What:** covered: the cap count runs under a row lock on the subscription and reserves its slot with `sent_at` before the send, so parallel workers cannot exceed it.
- **Why:** the race between workers that would break the cap is closed.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Personal data in push payloads | covered | parameterless templates for the three new categories |
| Per-person caps | risk surfaced | `lib/cap.ts:27` (Nit, per device and urgent uncapped) |
| TOCTOU on the cap count | covered | pessimistic lock plus `sent_at` reservation |
| Tenant scope of the new DI contract | covered | `lifts/services/club-switch.ts` reads the caller's scope only |
| Feature-flag bypass (lifts off) | covered | the category is hidden while lifts are off; pushes follow only the in-app notices `lifts` itself creates |
| Widget calls refused by design | covered | `feature-check` first (#483 rule) |
| Topic and tag grouping hiding a newer notice | covered | per-source topic for messages (lesson `push-tag-groups-silence-a-newer-notice`) |
| Stored XSS | not applicable | no new rendered user text |

**Next steps — go deeper**

- **[recommended]** Decide the device cap from the #1134 fragment and restate the cap unit (per person or per device) in the spec — the two together bound what one person can receive.
- `om-auto-sec-report-pr pr:1166` — the reminder categories extend the same allow-list and add a panel surface.
- Audit staff paths that emit `activities.occurrence_moved` or `occurrence_cancelled` repeatedly (urgent, uncapped) for a per-session throttle.
- `om-auto-sec-report-pr pr:1134 --deep-scan` — the outbox and sender this phase builds on carry the module's only minor finding.

### #1135 — feat(duties): volunteer duties phase 1 — switch, slots, one-tap sign-up and withdrawal (#1126)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 2 nit, 4 info; 0 withheld.
- Scope: new `duties` module — club switch and settings, slots on sessions, one-tap sign-up, withdrawal before the cut-off, coordinator release, the logged "Show phones" contacts reveal, session-change reconciliation, retention job, people export/departure/erasure contributors, compliance register rows (ropa A21, retention R29).
- Top OWASP categories: A04, A01. Deep vectors surfaced: fail-open on unknown age (eligibility), TOCTOU of the cross-slot overlap rule.
- Recommended next run: `om-auto-sec-report-pr pr:1135` after the eligibility fix — confirm the unknown-birth-date rule in every duties read and write.

#### [Minor] A04 Insecure Design — `packages/app/src/modules/duties/services/session.ts:59`

- **What:** `isMinorOn` treats a participant without a stored birth date as an adult, so `circleOfGroups` (`services/session.ts:92`) puts that participant into `eligible` instead of `minors`, and their guardians are never added to the circle.
- **Why:** a child whose birth date the club never recorded and who has an account can sign up, take over swaps, be offered in the staff "Assign" picker and be shown to other families as a volunteer ("Anna K."), which contradicts the spec's privacy rule "no child's data in duties at all (volunteers are adults)", while that child's real guardians lose eligibility; the decision fails open on missing data.
- **Fix:** fail closed like `activities/lib/policy.ts:152` (an unknown birth date counts as a minor, so the guardians become eligible and the person is read-only), or leave such a participant out of both sets; pin the rule in REQ-VD03 with a unit test.
- **Apply elsewhere:**
  - `packages/app/src/modules/duties/lib/my-duties.ts:43` — same rule (`!birthDate || isAdultOn`) decides "Looking for volunteers" (#1138).
  - `packages/app/src/modules/duties/services/fairness.ts:88` — the fairness view classifies families with the same helper (#1179).
  - `packages/app/src/modules/lifts/services/session.ts:39` — identical fail-open helper in lifts (outside this batch; confirm intent there too).

#### [Nit] A04 Insecure Design — `packages/app/src/modules/duties/commands/shared.ts:291`

- **What:** `assertNoOverlap` reads the person's other active sign-ups without a lock; the row lock taken in sign-up, take-over and assign is the slot's own, so two concurrent writes for the same person on two different overlapping slots both pass the check.
- **Why:** the Q-VD02 rule "no overlapping active sign-ups" can be broken by a double tap or a staff assignment racing a self sign-up; the impact is limited to that person's own schedule (no capacity overbooking: `taken` is guarded by the slot lock and `duties_slots_taken_check`).
- **Fix:** serialize per person (a transaction-scoped advisory lock on the person id before the overlap read) or add a database exclusion constraint over the active sign-up windows of a person.
- **Apply elsewhere:**
  - `packages/app/src/modules/duties/commands/swaps.ts:152` and `packages/app/src/modules/duties/commands/assignments.ts:86` — same helper, same race.

#### [Nit] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/duties/api/slots/[id]/contacts/route.ts:25`

- **What:** the contacts reveal is a `GET` that writes an action-log entry on every call and is not counted by the per-user duties write limit.
- **Why:** repeated or prefetched reads inflate the reveal log, which weakens it as evidence of who looked at phones; the read itself stays limited to coordinators and to consent-sharing volunteers.
- **Fix:** count the reveal with `limitDutiesWrite` (or a dedicated reveal limit) and keep the response `no-store`, as it already is.
- **Apply elsewhere:**
  - None found in `duties`.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/duties/api/shared.ts:99`

- **What:** every route but `status` checks the club switch server-side (`assertDutiesOn` via `runCommand`/`dutiesOn`, and again inside each command transaction through `prepareWrite`), so "duties off" is enforced on the API, not only in the UI; sign-up, withdraw and swap only ever act for the caller's own `self` person (a guardian cannot act for a ward or another family member; another person's sign-up reads as 404).
- **Why:** covered; recorded as the baseline for the later phases.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/duties/api/shared.ts:74`

- **What:** the per-user write limit fails open when the limiter errors, like the platform limiter.
- **Why:** an intentional availability trade-off; capacity and uniqueness do not depend on it (slot row lock, check constraint, partial unique index).
- **Fix:** none required.
- **Apply elsewhere:**
  - None found.

#### [Info] Out of scope (not OWASP) — `docs/compliance/ropa.md`

- **What:** the register says duties stay off at real clubs until the lawyer answers Q-VD04 (legal basis for showing volunteers' names to other families), but nothing in code enforces it: any club administrator can switch duties on.
- **Why:** the gate is procedural only.
- **Fix:** keep it procedural, or refuse `enabled: true` outside staging until Q-VD04 is answered (owner decision).
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/duties.json`

- **What:** every phase 1 route has a cross-club probe (foreign slot, sign-up, occurrence; settings `PUT` exempt with a reason); the overbooking backstops (`duties_signups_active_unique`, `duties_slots_taken_check`) are scoped by organization.
- **Why:** covered.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| IDOR on sign-up, withdraw, release | covered | own `self` person only; release needs a coordinator grant of the slot's section |
| Feature-flag (club switch) bypass on the API | covered | `assertDutiesOn` in every route but `status` and in every command |
| Tenant scope on every query | covered | scope spread into every `find`, raw updates filter tenant and organization |
| TOCTOU on slot capacity | covered | slot row lock + `duties_slots_taken_check` + partial unique index |
| TOCTOU on the overlap rule | risk surfaced (nit) | `packages/app/src/modules/duties/commands/shared.ts:291` |
| Fail-closed on unknown age | risk surfaced (minor) | `packages/app/src/modules/duties/services/session.ts:59` |
| Personal data to other families | covered | "Anna K." to members, full names to staff, phones only via the logged, consent-gated reveal |
| Mass assignment | covered | strict zod schemas; the route `{id}` overrides the body |
| Background jobs scope | covered | `system_job` grant with the club job's trusted scope |
| Subscriber payload scope | covered (known pattern) | context scope wins; payload fallback already filed as a nit in the 2026-11-27 report |
| Logging of personal data | covered | snapshots carry ids, statuses and times only |

**Next steps — go deeper**

- **[recommended]** Fix the unknown-birth-date rule in `duties` (eligibility, "Looking for volunteers", fairness) and decide the same rule for `lifts` — then re-run `om-auto-sec-report-pr pr:1135`.
- `om-auto-sec-report-pr pr:1179` — the assignment picker and fairness view reuse the eligibility rule and show full names.
- Audit the people module for participants without a birth date at the pilot club (count only) to size the minor finding.
- Audit every `isAdultOn` caller for its unknown-birth-date default and record one repository rule.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` — check Q-VD04 and the privacy rules against the built phases.

### #1157 — fix(ci): refresh the integration shard duration plan (#1156)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Scope: data-only — `packages/app/.ai/qa/shard-durations.json` per-file timings, a lesson and a run log.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1188` — the runners these shards run on.

- **Info:** The file only balances test files across shards; a wrong value can slow CI but cannot skip a test (a file missing from the table still gets a default weight and a shard, `packages/app/scripts/vereino-shard-plan.mjs:36`), so it has no security effect.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Test-coverage integrity | covered | timings only, not a test list |
| Secrets or personal data | covered | none in the file |
| all other vectors | not applicable | data only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1188` — the runners these shards use are the real CI integrity surface.
- `om-auto-sec-report-pr pr:1155` — the related timeout change.
- Add a plan test asserting that the union of all shards equals the test file list — cheap regression guard.

### #1155 — fix(ci): integration shard timeout 90 minutes
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Scope: `.github/workflows/ci.yml` raises the integration shard `timeout-minutes` from 45 to 90. Workflow findings are judged from repository files only.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1188` — the self-hosted routing on the same job line.

- **Info:** A longer timeout doubles how long one admitted job may hold a self-hosted slot (resource use, not trust); the `runs-on` routing expression is unchanged and remains behind the runner-side guard of #1188.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Runner routing | covered | unchanged expression |
| Resource exhaustion | covered | bounded by the runner slice caps |
| all other vectors | not applicable | timeout only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1188` — the guard that decides which jobs reach the self-hosted slots.
- `om-auto-sec-report-pr pr:1157` — the shard plan whose drift caused this change.
- Watch whether the 50-minute Playwright cap (`PW_GLOBAL_TIMEOUT_MINUTES`) now ends shards before the job timeout — operational, not security.

### #1145 — chore(deps): update dependency cross-spawn to v7.1.0 [security]
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: `yarn.lock` only — `cross-spawn` 7.0.6 → 7.1.0 (dependency bot), fixing a Windows-only command-injection advisory.
- Top OWASP categories: A06. Deep vectors surfaced: stale advisory register.
- Recommended next run: re-run `yarn npm audit --all --recursive` against the register in `CONTRIBUTING.md`.

#### [Nit] A06 Vulnerable and Outdated Components — `CONTRIBUTING.md:99`

- **What:** The "Open `yarn npm audit` advisories" table still lists `cross-spawn` 7.0.6 as open and waiting for the age gate, while `yarn.lock` resolves 7.1.0 since this PR.
- **Why:** The table is the stated allow-list of tolerated advisories ("any other high or critical entry is a bug"); stale rows make later triage trust the wrong state.
- **Fix:** Remove the `cross-spawn` row (the dependency bot cannot edit it, so the merge checklist for `[security]` updates should).
- **Apply elsewhere:**
  - None found.

- **Info:** The update is within every consumer's range (`^7.0.3`, `^7.0.5`, `^7.0.6`), with a lockfile checksum; the dependency bot applies its 5-day release-age gate.
- **Info:** The advisory concerns spawning `.bat`/`.cmd` on Windows; Vereino builds and runs on Linux, so it was not exploitable here. The PR body quotes the upstream advisory text including its example; nothing is reproduced here.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Lockfile pinning and integrity | covered | checksum present |
| Release-age gate | covered | 5-day gate in the bot config |
| Advisory register accuracy | risk surfaced | `CONTRIBUTING.md:99` (nit) |
| all other vectors | not applicable | lockfile only |

**Next steps — go deeper**

- **[recommended]** Re-run `yarn npm audit --all --recursive` and reconcile it with the `CONTRIBUTING.md` register — the register's accuracy is the control.
- `om-auto-sec-report-pr pr:1095` — the register's origin.
- `om-auto-sec-report-pr pr:1188` — bot dependency branches on self-hosted runners.

### #1132 — docs(backlog): file the web push phase stories E38-S02…S04 (#1081)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Scope: docs only — backlog rows for E38-S02…S04, the spec set to `Ready for implementation` with the defaults applied to the open questions, two run logs.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: none for this PR; see the #1102 fragment for the spec.

#### [Info] A06 Vulnerable and Outdated Components — `.ai/specs/2026-12-02-vereino-web-push-notifications.md` Q-WP01

- **What:** covered: the dependency choice (`web-push` 4.0.0, pinned) is recorded with licence, size, dependencies and maintenance; hand-rolled crypto is explicitly rejected. No hostnames, secrets or personal data in the added rows.
- **Why:** the supply-chain decision is traceable.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets, hostnames or personal data in docs | covered | none found in the added lines |
| Supply chain decision recorded | covered | Q-WP01 |
| Prompt injection in tracker-derived text | covered | no directive aimed at agents found |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1102` — the spec these stories implement carries the design-level nits.
- Audit `web-push` 4.0.0's transitive dependencies (`https-proxy-agent`, `jws`, `asn1.js`, `http_ece`) with the ecosystem audit tool at the next dependency review.
- `om-auto-sec-report-pr pr:1134` — the first story's implementation.

### #1131 — docs(backlog): file the volunteer duty phase stories E36-S02…S06 (#1079)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Scope: docs only — backlog rows for the duty phases and a spec cross-reference.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1135` — the code the stories led to.

#### [Info] Out of scope (not OWASP) — `.ai/specs/backlog.md`

- **What:** backlog bookkeeping only; no hostnames, secrets, personal data or agent directives found.
- **Why:** nothing to secure.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets or hostnames in docs | covered | none |
| Prompt injection in docs | covered | none |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1135` — the phase 1 code carries this epic's only minor finding.
- `om-auto-sec-report-pr pr:1179` — assignments and fairness, the most personal-data-heavy story.
- Check that each E36 story's acceptance criteria name its isolation probes.

### #1150 — fix(foundation): keyboard reaches the password before the Google button on /login
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Scope: the social sign-in buttons on `/login` are rendered through a React portal into a container appended at the end of the sign-in form, so the Tab order matches the visual order; TEST-S04 asserts it.

#### [Info] A05 Security Misconfiguration — `packages/app/src/modules/foundation/widgets/injection/login-identity/widget.client.tsx:1`

- **What:** the portal container is created inside the password form, but the provider entries are links to the provider's `start` route (no submit buttons, no form fields), so they cannot submit or alter the password form; the links and their `redirect` parameter are unchanged by this PR.
- **Why:** no change to the sign-in request, its fields or its redirect handling.
- **Fix:** none needed; keep the provider entries as links (a `<button>` without `type="button"` in that container would submit the password form).
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Form tampering through injected DOM | covered | links only, no inputs |
| Open redirect via provider start link | not applicable | `redirect` handling unchanged |
| XSS through portal content | covered | React-rendered, no raw HTML |
| Clickjacking / CSP | not applicable | headers unchanged |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1167` — social sign-in across linked clubs changes what the provider buttons lead to.
- Audit the provider `start` routes for validation of the `redirect` value carried from `/login`.
- Audit other widgets that append DOM into platform forms for submit-capable elements.

### #1134 — feat(web_push): push subscriptions, preferences, delivery and session changes (phase 1, #1123)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 2 nit, 6 info; 0 withheld.
- Scope: new module `web_push` (subscriptions, preferences and deliveries tables, encrypted endpoint/keys/payload, VAPID key service and CLI, push-service allow-list, sender, outbox, sweep/cleanup club jobs, `notifications.created` and `auth.user.deleted` subscribers, five routes), `sw.js` push/click/resubscribe handlers, member sign-out hook in `@vereino/ui`, Vault policy read of the VAPID path, boot check of the test-endpoint switch.
- Top OWASP categories: A04, A01. Deep vectors surfaced: per-person resource growth (no device cap), same-origin check on the raw string.
- Recommended next run: audit the `web_push` resource bounds (devices per user, refused sends, shared deliver queue) — see next steps.

#### [Minor] A04 Insecure Design — `packages/app/src/modules/web_push/commands/subscriptions.ts:62`

- **What:** the subscribe command stores any number of subscriptions per user (each new allow-listed endpoint is a new row; only the club request budget limits the rate), and a send the push library refuses for unusable keys settles `failed` without counting against the subscription (`packages/app/src/modules/web_push/services/outbox.ts:397`), so such a row is removed only by the 60-day "unconfirmed" cleanup.
- **Why:** one member can grow their own device list without bound; every notification to that member then writes and queues one delivery row per row, on a deliver queue that is shared by every club of the instance (concurrency 5), so one club's member can delay pushes of other clubs and bloat the outbox for up to 60 days.
- **Fix:** cap the devices of one user (for example 10, the oldest dropped on a new subscribe, refused with a business error otherwise) and treat a `request_invalid` refusal as a dead subscription (delete it, as for 404/410).
- **Apply elsewhere:**
  - `packages/app/src/modules/web_push/services/own-rows.ts:27` — same pattern, different context — worth a look: `listDevices` silently shows only 50 rows ("nobody has more"), so rows beyond 50 are invisible to the person and cannot be removed from the UI.
  - `packages/app/src/modules/web_push/services/outbox.ts:494` — same pattern, different context — worth a look: the daily cleanup loads every subscription of the club in one unbounded read.

#### [Nit] A01 Broken Access Control — `packages/app/public/sw.js:65`

- **What:** `samePath` (and its server twin `pushUrl`, `packages/app/src/modules/web_push/lib/push-copy.ts:128`) accepts a "path of this origin" by string prefix checks on the raw value, without refusing control characters that the URL parser drops before it resolves the value, so the check and the parser can disagree about the target origin.
- **Why:** the notification-click target is the one place a push can leave the club origin; today no producer can store such a link (the platform `isSafeNotificationHref` and the foundation `inAppLinkHref` refuse control characters and whitespace, and every allow-listed type uses a fixed path), so this is defence in depth only.
- **Fix:** server side, reuse the platform `isSafeNotificationHref` in `pushUrl`; in `sw.js`, resolve the value against `self.location.origin` and open it only when the resolved origin equals the worker's origin (else `/club`).
- **Apply elsewhere:**
  - `packages/app/src/modules/web_push/lib/push-copy.ts:128` — same pattern, same risk — the server-side twin named above.

#### [Nit] A05 Security Misconfiguration — `packages/app/scripts/vereino-boot-env.mjs:63`

- **What:** the boot check that refuses `VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS` (which admits plain-http loopback endpoints on any port) recognises a deployed host only by `RAILWAY_ENVIRONMENT_NAME` or `VEREINO_ENVIRONMENT`.
- **Why:** a deployment that sets neither (a self-hosted or hand-built instance) would start with the switch on, and the sender would then POST to loopback services of the host.
- **Fix:** additionally refuse the switch when `NODE_ENV=production` unless an explicit integration-runner marker is set, or require the runner's own marker for the switch to take effect.
- **Apply elsewhere:**
  - None found (the other entries of the same check list share `onDeployedHost`, but none of them opens an outbound request path).

#### [Info] A10 Server-Side Request Forgery — `packages/app/src/modules/web_push/lib/endpoint-allow-list.ts:27`

- **What:** covered: endpoints are limited to four push-service host patterns over https on port 443, userinfo is refused, the check runs at subscribe and again right before each send (`services/sender.ts:24`), redirects are not followed (`redirect: 'manual'`), each request has a timeout and the library's proxy option is never used (the request is sent with `fetch`).
- **Why:** the main SSRF path of the feature is closed; `*.push.apple.com` and `*.notify.windows.com` are vendor-controlled suffixes.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/web_push/commands/subscriptions.ts:89`

- **What:** covered with a design note: every route and command derives tenant and organization from the session (`trustedScopeOf`) and the owner from `auth.sub`; another user's or another club's id answers 404; the isolation inventory probes every route. A subscribe with an endpoint another member of the same club already holds moves that row to the caller (by design, for shared family devices; TEST-WP01), and queued rows of the previous owner are then dropped because the sender re-checks the owner (`services/outbox.ts:338`).
- **Why:** taking over requires the other device's endpoint, a capability URL stored encrypted and never returned by any route; the worst outcome is that the previous owner's device stops receiving pushes.
- **Fix:** none needed; keep the endpoint out of every response and log.
- **Apply elsewhere:** None found.

#### [Info] A02 Cryptographic Failures — `packages/app/src/modules/web_push/services/vapid.ts:72`

- **What:** covered: the VAPID private key is read from Vault (read-only app policy on one path) or sealed variables, cached in process memory, never returned by `GET /api/web_push/config` (public key only) or `vapid status`; endpoint, `p256dh`, `auth` and payload are encrypted at rest with the club key, the endpoint found by the keyed lookup hash; `web-push` is pinned to 4.0.0 in the lockfile. `vapid init` outside Vault mode prints the private key once to the operator's terminal, as documented.
- **Why:** no key exposure path found.
- **Fix:** none needed; the ops guide could remind the operator to clear the terminal scrollback after storing the lines.
- **Apply elsewhere:** None found.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/web_push/lib/push-copy.ts:29`

- **What:** covered: lock-screen text comes only from fixed templates with a closed parameter list per type; actor names and free-text reasons are never read; the payload is end-to-end encrypted (RFC 8291), so the push services see only endpoint, size and timing. The session-change templates do show the activity name and, for a moved session, the `to` value (`lib/categories.ts:88`), both staff-typed text.
- **Why:** staff could name an activity after a person (for example a private lesson), which would then appear on a lock screen; this is a content-minimisation edge, not a leak to third parties.
- **Fix:** none required; consider a hint in the activity form that names appear on lock screens.
- **Apply elsewhere:** None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/web_push/components/WebPushClient.tsx:48`

- **What:** sign-out removes this device's subscription only on an explicit sign-out (member shell form; the panel form since #1176); a session that expires, is revoked by a password change elsewhere, or ends through another path leaves the subscription active until the next member-page start on that browser moves it to whoever signs in.
- **Why:** on a shared device the previous person keeps receiving minimal lock-screen notices for a while; the spec accepts this risk as low.
- **Fix:** none required now; optionally drop a subscription not confirmed by any authenticated app start for a shorter period than 60 days.
- **Apply elsewhere:** None found.

#### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/web_push/services/outbox.ts:427`

- **What:** covered: subscribe, remove and preference changes go through commands with action-log entries holding ids only; the sender logs ids and status, never endpoint, keys or payload. The spec's departure contributor (`people.departure.web_push`) was not built; a leaving person's rows go when their account is closed (the day after the last day) through the `auth.user.deleted` subscriber, and club deletion is covered by the club-tables contributor.
- **Why:** no personal data in logs; erasure is covered by another path than the one the spec names.
- **Fix:** record the chosen erasure path in the spec so a later reader does not look for the contributor.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| SSRF: host allow-list, scheme, port, userinfo | covered | `lib/endpoint-allow-list.ts:27`, re-checked in `services/sender.ts:24` |
| SSRF: redirects, proxy, timeout | covered | `services/sender.ts:44` (`redirect: 'manual'`, `AbortSignal.timeout`, `fetch` without proxy) |
| SSRF: test switch on a deployed host | risk surfaced | `scripts/vereino-boot-env.mjs:63` (Nit) |
| DNS rebinding | not applicable | fixed vendor host names only |
| Tenant and scope isolation on routes and commands | covered | `api/shared.ts`, `commands/subscriptions.ts:28`; isolation inventory `web_push.json` |
| IDOR on device id, test push, click report | covered | owner and scope in every where clause (`services/own-rows.ts`) |
| Subscription takeover inside one club | covered | needs the encrypted capability endpoint; design for shared devices |
| Background jobs carry and enforce scope | covered | deliver job, sweep and cleanup filter by the job's tenant and organization |
| Subscriber trusts payload scope | covered | scope, recipient and type read from the stored notification (`services/outbox.ts:134`) |
| Secrets at rest and in responses | covered | `encryption.ts`, `services/vapid.ts`; config returns the public key only |
| Personal data in push payloads | covered | fixed templates, closed parameter lists, E2E encrypted payload |
| Open redirect via notification click | risk surfaced | `public/sw.js:65` (Nit, not reachable today) |
| Service worker message handling | covered | no `message` listener; push data parsed as JSON with a strict shape check |
| Stored XSS via notification text or device label | covered | `showNotification` renders plain text; React escapes the device label |
| Per-person caps and resource growth | risk surfaced | `commands/subscriptions.ts:62` (Minor) |
| Rate limiting on subscribe and test | covered | club request budget; test push one per minute under an advisory lock (since #1160) |
| CSRF on state-changing routes | covered | `SameSite=Lax` session cookies, JSON bodies, no state change on GET |
| Supply chain | covered | `web-push` pinned 4.0.0; only its request builder is used |
| Erasure on user deletion and club deletion | covered | `subscribers/user-deleted.ts`, `lib/club-tables.ts` |

**Next steps — go deeper**

- **[recommended]** Audit `web_push` resource bounds end to end (devices per user, refused-key subscriptions, the instance-wide deliver queue and the 500-row sweep) and decide a device cap — the only finding that one member can turn into a cross-club delay.
- `om-auto-sec-report-pr pr:1160` — the race fixes of this phase (test-push lock, preference compare-and-set, concurrent subscribe) are where concurrency regressions would surface.
- Audit every caller of the platform `notifications` create path for a `linkHref` built from stored text, and switch `pushUrl` to `isSafeNotificationHref` — closes the defence-in-depth gap for future allow-list entries.
- Audit `scripts/vereino-boot-env.mjs` `onDeployedHost` for every switch that weakens a security control, not only the push one — a self-hosted deployment without the marker skips all of them.
- `om-auto-sec-report-pr pr:1176` — the sign-out paths that still leave a subscription behind (expiry, revocation) live in the client code it touches.
- Audit the shared-device story across `/club` and `/backend` (permission granted by one person, subscription confirmed for the next) together with the account-switch flow of `account_links`.

### #1149 — feat(payments): the club enters its own Stripe keys on Finance › Online payment (#1147)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 2 nit, 3 info; 0 withheld.
- Scope: a club administrator or treasurer enters and rotates the club's Stripe publishable key, secret key and webhook signing secret on a new Finance page; keys are shape-checked, the secret key is checked against Stripe, stored through the platform's encrypted integration credentials, and only the mode and last four characters are ever returned; two `gateway_stripe` features join the club admin and treasurer roles; an operator CLI fallback is documented.

#### [Nit] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/payments/services/stripe-keys.ts:118`

- **What:** replacing the keys writes the club audit entry and one integration log line (with the new account id) but notifies nobody, so one treasurer can point the club's online payments at another Stripe account and the other administrators learn of it only by reading the audit log.
- **Why:** members' online payments would settle in the new account and the webhooks verify against the new secret, so a quiet rotation is an insider-fraud lever on a money flow.
- **Fix:** send an in-app notice (and e-mail) to every club administrator and treasurer when the keys or the Stripe account id change, and show the connected account id on the page (owner decision on who is told).
- **Apply elsewhere:**
  - None found — no other club-entered payout credential exists.

#### [Nit] A04 Insecure Design — `packages/app/src/modules/payments/commands/stripe-keys.ts:64`

- **What:** the lock token of the stored keys is checked in a first transaction, then Stripe is called and the keys are stored afterwards outside it, so two concurrent saves can both pass the check and the later write wins silently.
- **Why:** low impact (both writers hold the right), but the optimistic lock does not guarantee what the OpenAPI text promises during a rotation.
- **Fix:** re-read the credentials row version right before `storeStripeKeys` (or store with a conditional update) and answer 409 when it moved.
- **Apply elsewhere:**
  - None found.

#### [Info] A02 Cryptographic Failures — `packages/app/src/modules/payments/services/stripe-keys.ts:125`

- **What:** checked: keys go only to `integrationCredentialsService.save` (tenant-key encryption) and never back out — `GET /api/payments/stripe-keys` returns the mode and last four characters, the form fields are write-only (`password` type for the secrets), the command is `replayable: false` with last-four snapshots, and failure logs carry Stripe's reason without the key.
- **Why:** no read path returns a stored key; the platform's credentials route stays behind `integrations.credentials.manage`, which no club role holds.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/payments/api/stripe-keys/route.ts:16`

- **What:** checked: the read needs `gateway_stripe.view`, the write `gateway_stripe.configure` plus a club-wide `treasurer` or `club_admin` grant (`PAYMENTS_WRITE_KINDS` in `authorizeScoped`); the scope is the session's only; `payment_gateways.manage` and the `integrations.*` features stay ungranted (the platform's `dependsOn` is a diagnostic, not a grant).
- **Why:** only the intended roles reach the page, and only for their own club; inbound webhooks resolve the tenant by verifying the signature with each candidate transaction's own secret (platform `payment_gateways` webhook route).
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A05 Security Misconfiguration — `packages/app/src/modules/payments/services/stripe-keys.ts:96`

- **What:** with `OM_INTEGRATION_TEST=true` the Stripe account check is replaced by a fixed answer; the deployed-host boot rules (`scripts/vereino-boot-env.mjs:107`) refuse that variable, so production cannot take this branch.
- **Why:** a test seam in a security check is safe only while that boot rule holds.
- **Fix:** none; keep the boot rule and its test.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secret never returned to the client | covered | last-four summary only (`lib/stripe-keys.ts`) |
| Encryption at rest | covered | platform integration credentials with the tenant key |
| Secrets in audit / command log | covered | `replayable: false`, last-four snapshots |
| Secrets in logs | covered | failure reason only, no key |
| Who may read or replace | covered | features plus club-wide grant (`route.ts:16`, `commands/stripe-keys.ts`) |
| Notification on credential change | risk surfaced | `services/stripe-keys.ts:118` (nit) |
| Optimistic lock during rotation | risk surfaced | `commands/stripe-keys.ts:64` (nit) |
| Webhook secret handling and tenant resolution | covered | platform webhook verifies per candidate scope |
| SSRF on the account check | not applicable | fixed Stripe endpoint through the installed gateway |
| Test bypass in production | covered | boot rule refuses `OM_INTEGRATION_TEST` |
| Operator fallback leaking keys to shell history | covered | runbook reads keys with `read -rs` and unsets them |

**Next steps — go deeper**

- **[recommended]** Audit the club's online payment flow end to end with club-entered keys (checkout session creation, webhook verification per tenant, refunds) now that each club brings its own Stripe account.
- Audit notifications for every credential or payout change across modules (Stripe keys, bank account fields of fee schedules).
- Audit whether the platform `gateway_stripe` injection widget on the integrations page can render for a club role.

### #1115 — docs(backlog): file the open tournaments phase stories E37-S02…S05 (#1080)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Scope: a run log and four backlog rows (E37 epic and phase stories) in `.ai/specs/backlog.md`; no code.

#### [Info] Out of scope (not OWASP) — `.ai/runs/2026-12-03-issue-1080-open-events-backlog.md:20`

- **What:** the phase stories were filed with risk labels that match the security weight of each phase (`risk-high` for the sessionless routes with children's data and for the money phase).
- **Why:** the labels routed phases 2 and 3 to closer review, which this report confirms was warranted.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets or hostnames in docs | covered | none present |
| Prompt injection in tracker-derived text | covered | none found |
| Code or configuration change | not applicable | Markdown only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1121` — the `risk-high` phase 2 story's implementation.
- `om-auto-sec-report-pr pr:1151` — the other `risk-high` story (entry fees).
- Audit that future `risk-high` stories get a security pass before merge, not only in the weekly report.

### #1109 — feat(activities): SZSP event type and subtype on the series create form (#1108)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: `GET /api/activities/szsp/event-types` accepts an optional `groupId` and answers whether that group is a team of the club's certified school (`groupIsSchoolTeam`), so the series create form shows the SZSP type fields; isolation-inventory probe and integration test updated.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/api/szsp/event-types/route.ts:35`

- **What:** with `activities.view` (staff roles) a caller learns whether a group id exists in their own club (404 `report_group_not_found` otherwise) and whether it is a school team; the lookup runs in the session scope, so a club B id answers like an unknown id and the probe is in the isolation inventory — no cross-club signal.

#### [Info] A04 Insecure Design — `packages/app/src/modules/activities/services/szsp-view.ts:437`

- **What:** the answer drives only which form fields show; the series write still checks the type and subtype against the club's dictionary server-side (`checkedSzspSelection`, 400 `szsp_type_unknown`), so a forged client answer cannot store an unknown type; a type stored on a non-school series is inert (the view ignores non-school teams).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| IDOR on `groupId` | covered | session-scoped lookup, 404 for other clubs |
| Client-side gate only | covered | server re-validates on write |
| Feature gate | covered | `activities.view` read, `activities.manage` write |
| Cross-club probes | covered | `isolation/inventory/activities.json` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1029` — the dictionary and series writes this form calls carry the real checks.
- Audit the `report_group_not_found` vs `szsp_not_enabled` answers across the SZSP routes for a consistent existence signal within a club.
- Confirm in the integration test that a coach without `activities.manage` cannot reach the create form's write path.

### #1121 — feat(open_events): public sign-up with e-mail confirmation and the organiser's inbox (#1112)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 2 nit, 3 info; 0 withheld.
- Scope: sessionless sign-up of teams and children (submit, confirm, status, withdraw, two resend routes), single-use 1-hour confirmation links and long-lived status links, the organiser's inbox and decisions, entrant e-mails, retention jobs and the `entrant-data` operator CLI.

#### [Minor] A04 Insecure Design — `packages/app/src/modules/open_events/commands/entries.ts:210`

- **What:** the per-event abuse cap (`EVENT_ENTRY_CAP` = 300, `assertEntryCap`) counts `LIVE_STATES`, which include `unconfirmed` (`lib/states.ts:20`), so entries nobody confirmed fill the cap for up to 24 hours (R27) and nothing lets the organiser see or clear them.
- **Why:** sign-up needs no proof of address before it occupies a slot, and the per-address limit does not bound distinct addresses, so a modest volume of unconfirmed submissions from a few client addresses can close a popular tournament's sign-up (and the organiser's own "add by phone", which runs the same check at `commands/entries.ts:1079`) and keep it closed by refilling as rows expire; each submission also e-mails a third-party address from the club's sender.
- **Fix:** count only confirmed live states (`new`, `waiting`, `accepted`) against the event cap and bound unconfirmed rows separately (a lower per-event ceiling with a shorter expiry, or a per-event per-IP limit), so the cap protects the organiser's inbox without becoming a lock-out lever.
- **Apply elsewhere:**
  - None found — `enrolment` has no per-form entry cap (`grep _CAP`), only `LIST_CAP` for reads.

#### [Nit] A04 Insecure Design — `packages/app/src/modules/open_events/commands/entries.ts:618`

- **What:** `resend_link`, `resend_confirmation` and the duplicate path of `submit` (BR-OE3, `commands/entries.ts:258`) delete the entry's current link and issue a new one for whoever names the address (and, for submit, the team or child), so a third party can invalidate a valid status link at will.
- **Why:** low impact — the new link only goes to the stored address and the limits are 3 an hour per address and club — but an entrant can find a just-received link dead without knowing why.
- **Fix:** issue an additional link instead of revoking the old one on an unauthenticated request (keep revocation for the entrant's own action), or keep the newest N links alive.
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/services/links.ts:65` — `reissueStatusLink` deletes and reissues on the section sign-up resend route, same pattern (#799).

#### [Nit] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/open_events/cli.ts:51`

- **What:** `open_events entrant-data --email <address> [--erase]` takes the data subject's e-mail address as a command-line argument.
- **Why:** the address lands in the operator's shell history and in process listings on the host.
- **Fix:** read the address from standard input or an environment variable, as the Stripe fallback runbook already asks for keys.
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/cli.ts:46` — `applicant-data --email` (documented in `docs/compliance/data-subject-requests.md:120`), same pattern.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/open_events/services/links.ts:6`

- **What:** the module comment says no new system-scope lookup runs, but the shared `createTokenLinkService.find` (`foundation/services/token-link.ts:123`) reads the link row by `token_hash` alone and compares the club scope afterwards; the `open_events` confirmation and entry-link tables are not named in the AGENTS.md list of approved token-hash lookups.
- **Why:** no data leaves the service before the constant-time compare and the scope check, so this is a governance gap rather than a leak; the comment overstates the guarantee.
- **Fix:** when `lookup.scope` is given, put `tenant_id`/`organization_id` into the SQL filter in `find`, or name these tables in the AGENTS.md exception list (owner decision).
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/services/links.ts:6` — same service, same post-read scope compare.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/open_events/lib/entries.ts:19`

- **What:** the status link (view and withdraw, including an accepted entry with a fee) lives 548 days and its token sits in the page path; `next.config.ts` sets `no-referrer` and `no-store` for that path and the API takes the token in the body.
- **Why:** a forwarded or leaked e-mail lets anyone withdraw the entry until the event starts; mitigated by rotation on "new link", retention deletion 30 days after the event and the headers.
- **Fix:** consider capping the link's life at the event end plus the retention window rather than a fixed 18 months.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/open_events/commands/shared.ts:85`

- **What:** checked: every organiser read and write (`organisedEntry`, `organisedEvents`) narrows to the session's trusted scope, excludes `unconfirmed` rows and re-checks BR-OE5 (club admin, coordinator of the section, named organiser) on today's grants, answering 404 otherwise; undo re-authorizes in the replay transaction.
- **Why:** no IDOR or cross-club path found in the inbox, detail, decisions or summary routes.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Public endpoints derive scope from slug/token | covered | slug via `clubCorePublicSite` (D-024); token redeem compares scope (`services/links.ts`) |
| Token entropy, hashing, single use, expiry | covered | `generateAuthToken` + `hashAuthToken`, constant-time compare, atomic spend (`foundation/services/token-link.ts`) |
| Account/address enumeration | covered | uniform 202 on submit and both resend routes; 410 without data for foreign tokens |
| Rate limiting of sessionless writes | covered | per-IP metadata limits; per-address 5/h failing closed; per-token limits on confirm/status/withdraw |
| Spam and abuse (capacity) | risk surfaced | `commands/entries.ts:210` (minor) |
| E-mail content injection | covered | templates carry only event/category names, React escapes; the raw token travels as a delivery secret |
| Mass assignment | covered | `.strict()` schemas; the honeypot refused before parsing |
| Duplicate-submit race | covered | live-entry partial unique index; retry fixed in #1159 |
| Link rotation by a third party | risk surfaced | `commands/entries.ts:618` (nit) |
| Personal data at rest | covered | contact, child names, note and reason encrypted (`encryption.ts`); keyed hashes for duplicate and address keys |
| Audit log of entrant data | covered | ids-only snapshots, `replayable: false` |
| Token in URL / referrer / cache | covered | `no-referrer` and `no-store` for the confirm and status pages |

**Next steps — go deeper**

- **[recommended]** Audit the unconfirmed-entry capacity rules across the sessionless forms (open events, section sign-up, facility requests) — whether unconfirmed rows can exhaust a cap or a quota, and add a per-event per-IP ceiling.
- `om-auto-sec-report-pr pr:1151` — the fee charges this inbox creates on accept.
- Audit `foundation/services/token-link.ts` — put the scope into the SQL filter when a caller passes one, and align the AGENTS.md exception list.
- Audit the `enrolment` resend routes for the same third-party link rotation.
- Audit operator CLIs that take personal data as arguments (`entrant-data`, `applicant-data`).

### #1117 — docs(decisions): D-055 Vereino on Google Play as a packaged Android app, no App Store (confirmed)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: docs-only — decision D-055 (one TWA on Google Play, no App Store), the product brief line and a run log.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: `om-auto-sec-report-pr pr:1122` — the spec that turns this decision into surfaces.

- **Info:** The decision keeps the app signing key in Play App Signing, stores the upload key "like other production secrets", targets adults, and keeps the publisher identity out of the repository (D-055 §5); no secret, hostname beyond the public product domain, or personal data is added.
- **Info:** Requirements it fixes for later work (public privacy policy, account deletion, demo club for review) carry their own security surfaces, reviewed in #1198 and #1122.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets or personal data in docs | covered | none present |
| Key custody stated | covered | D-055 §2 |
| all other vectors | not applicable | decision record only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1122` — the spec that implements this decision.
- `om-auto-sec-report-pr pr:1206` — the release flow and key handling.
- Check the review demo club (D-055 §4) before it is created: it must hold no real personal data and its credentials must not be committed.

### #1120 — fix(build): no secret mount in the Dockerfile, so Railway builds staging again
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Scope: the `enterprise-source` stage becomes an empty folder replaced by a named build context fetched outside Docker; the builder refuses a ref without sources, sources without a ref, and a non-SHA ref; `dockerfiles:check` refuses every `RUN --mount` but `type=cache`; deploy docs. Infrastructure findings are judged from repository files only.
- Top OWASP categories: A02. Deep vectors surfaced: token on a command line in the documented fetch.
- Recommended next run: audit the first Enterprise image build in CI once it exists.

#### [Nit] A02 Cryptographic Failures — `docs/ops/deploy.md:640`

- **What:** The documented manual fetch passes the base64-encoded token as `git -c http.extraHeader=Authorization: Basic …` on the command line.
- **Why:** The header (trivially decodable) is visible in the process list to other users of the build machine for the fetch's duration, and lands in shell history if the line is typed rather than pasted from a variable-only script.
- **Fix:** Pass the header through the environment (`GIT_CONFIG_COUNT`/`GIT_CONFIG_KEY_0`/`GIT_CONFIG_VALUE_0`) or a credential helper reading the variable, as the CI shape (`actions/checkout` with `persist-credentials: false`) already avoids argv.
- **Apply elsewhere:**
  - None found.

- **Info:** The question "is the token now baked into a layer?" — no. At the tip (`fe029a07`) no `ARG`, `ENV`, secret mount or `RUN` in `Dockerfile` references the token; the private sources arrive as a named build context, and `.dockerignore` excludes `packages/enterprise` from the main context. Only the 40-character `ENTERPRISE_REF` is a build argument, and it appears in image history by design.
- **Info:** An overlay image carries the private package's sources in its runner stage (`/enterprise-image` → `packages/enterprise`); that is intended and safe only while such images go to a private registry. The public `deploy.yml` build builds no overlay.
- **Info:** `scripts/check-dockerfiles.mjs` now fails on secret-named `ARG`s and on any non-cache mount, so a regression to either earlier shape is caught by `yarn verify`.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Token in layers, history, cache or provenance | covered | token never enters the build |
| Mutable source ref | covered | SHA-only, refused otherwise |
| Context leakage of local overlays | covered | `.dockerignore` excludes `packages/enterprise` |
| Token exposure on the fetching machine | risk surfaced | `docs/ops/deploy.md:640` (nit) |
| Private sources in published images | inconclusive (next step) | depends on where overlay images are pushed |
| Supply chain of the overlay | covered | `enterprise-overlay.mjs` refuses third-party packages absent from the public lockfile (per its comment; not re-read) |
| all other vectors | not applicable | build configuration only |

**Next steps — go deeper**

- **[recommended]** Audit the first CI Enterprise image build when it is added (token scope limited to one repository, `.git` removed, image pushed only to a private registry).
- Read `scripts/enterprise-overlay.mjs` for its lockfile-diff guard — its claim was not re-verified here.
- `om-auto-sec-report-pr pr:1186` — the runner stage's file ownership for the overlay package.

### #1090 — docs(specs): drop Google activation from the invitation link, spec implemented (#1036)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: docs only — the invitation link spec retires REQ-IL06 (activating an invited account through Google from the link), records the owner's answer to Q-IL03, ticks IL-AC-01…06 and moves to `implemented/`; two link fixes in the earlier security report.

#### [Info] A07 Identification and Authentication Failures — `.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md:33`

- **What:** design intent: dropping Google activation from the link removes a path where a sessionless token would have bound an external identity to an invited account; the guardian sets a password from the link and connects Google later from the signed-in profile (DD-S02 of the social sign-in spec unchanged).
- **Why:** reduces the attack surface of the 7-day invitation token.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] Out of scope (not OWASP) — `.ai/analysis/sec-report-since-2026-11-27.md:3082`

- **What:** the PR edits two lines of the published security report (link paths to the moved spec); the touched lines are link paths only; no withheld detail is added.
- **Why:** the disclosure state of the earlier report is unchanged.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Magic links binding external identities | covered | path removed by design |
| Spec states auth and permission guards | covered | unchanged routes |
| Disclosure of withheld findings in edited report | covered | link paths only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1073` — the invitation link's remaining activation path (password setup) and its revocation.
- `om-auto-sec-report-pr spec:.ai/specs/2026-10-27-vereino-social-sign-in.md` — the later "connect Google from the profile" path that replaces it.
- Audit the spec's acceptance criteria ticks against the integration tests they cite (TEST-IL01…IL05).

### #1067 — test(lifts): light/dark axe scans for the Today tile, consent switch and club switch (#1035)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 1 info; 0 withheld.
- Scope: accessibility and theme scans added to three existing lifts integration tests (TEST-LF01, TEST-LF02, TEST-LF09) plus a spec criterion tick; no application code changed.

#### [Info] Out of scope (not OWASP) — `packages/app/.ai/qa/tests/lifts/TEST-LF02-consent.spec.ts:1`

- **What:** test-only change; the consent switch and club switch behaviour, routes and guards are unchanged.
- **Why:** no security surface touched; the tests add a clean-console assertion that would surface 403/404 regressions on the member pages.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets or personal data in tests | covered | fixtures only |
| Access control on scanned pages | not applicable | unchanged |

**Next steps — go deeper**

- **[recommended]** Audit the lifts consent withdrawal path (consent off hides the person's offers and phone at once) against the parent lifts spec.
- `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md` — the spec's phone-reveal rules.
- Audit the club switch (`/backend/club/settings`) for an audit entry when lifts are switched on or off.

### #1116 — feat(open_events): open event set-up, categories and the public sign-up block (#1111)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: the new `open_events` module — set-up of an open event on a club event (categories, fees, deadline, contact, rules link, partner clubs, named organisers), the organiser rule BR-OE5, the sessionless sign-up block on the public club event page, encryption of the organiser contact and the `activities` club event facts it reads.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/open_events/lib/organisers.ts:24`

- **What:** checked: `organiserRole` gives club admins, coordinators of the event's section (any coordinator for a whole-club event, by spec DD-OE12) and named organiser persons the event; only admins and section coordinators may name organisers, and named person ids must be club persons (`commands/events.ts:176`).
- **Why:** a coordinator of any section can manage every whole-club event's sign-up; this is the spec's stated rule, not a defect, but it widens who sees entrants' data once phase 2 landed.
- **Fix:** none required; revisit if whole-club events should be limited to club admins.
- **Apply elsewhere:**
  - None found.

#### [Info] A03 Injection — `packages/app/src/modules/open_events/data/validators.ts:49`

- **What:** checked: the organiser's rules link accepts only `http`/`https` URLs up to 500 characters and is rendered with `rel="noopener noreferrer"`; the information text and names render through React escaping.
- **Why:** no `javascript:` link or stored XSS path on the public block or form.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Sessionless read scope | covered | `board` route: club from the D-024 slug lookup, event by slug within that club; 404 for unknown, unpublished or non-public |
| Public data minimisation | covered | categories, fees and a `full` flag only, never counts or names (BR-OE4) |
| Rate limiting of public reads | covered | 60 per minute per IP, `no-store` |
| Feature gate on member routes | covered | every route `requireFeatures: ['open_events.entries.manage']` plus BR-OE5 per event |
| Production enablement switch | covered | `signupAllowedOnInstance` refuses enabling sign-up in production without `OPEN_EVENTS_SIGNUP_PRODUCTION` |
| Encryption of organiser contact | covered | `encryption.ts` (name, e-mail, phone) |
| New tenant tables in the club tables list | covered | `lib/club-tables.ts` |
| Cross-module ORM relations | covered | ids and the `activities.clubEventFacts` service only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1121` — phase 2 adds the sessionless writes and children's data on top of this set-up.
- Audit whether coordinators of unrelated sections should reach whole-club open events (owner decision on DD-OE12).
- Audit the `activities` club event facts service for any public field that should stay internal.

### #1103 — docs(specs): one guardian account across several clubs (D-054, #1082)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: docs only. Adds decision D-054 and the guardian account spec (`.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md`): linking accounts across clubs, handoff codes, the strictest-role rule, password copy, "All clubs" views, merge and unlink, new system-scope reads (Q-GA01), and the lawyer gate (Q-GA02) on production enablement. Also updates the product brief and the D-014 note.

#### [Nit] A04 Insecure Design — `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md:443`

- **What:** The *Security* section says contributors re-check the club user's features in their own tenant ("a guardian who lost the guardian role in B sees nothing from B"). It does not say that a club user who is blocked (not deleted) in B is excluded from the switcher and the "All clubs" views.
- **Why:** The implementation followed the spec's wording and keeps a blocked club in those views (see the #1168 fragment). A blocked account keeps its RBAC features, so the features re-check does not catch it.
- **Fix:** Add a rule: every cross-club read and switch skips a club whose user is blocked or deleted, and add a TEST-GA case for it.
- **Apply elsewhere:**
  - None found.

#### [Info] A04 Insecure Design — `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md:4`

- **What:** The new system-scope reads (Q-GA01, now on the AGENTS.md exception list) were approved by the auto-decide default after two hours without an answer, not by an explicit owner decision. The owner's later decision of 2026-12-03 did not override them.
- **Why:** A system-scope exception is a security boundary. An approval by timeout is valid under the repository's rule of 2026-11-26, but it gives the exception list weaker review evidence than the other entries.
- **Fix:** Ask the owner to confirm Q-GA01 explicitly on #1082 or #1077 and record the answer in the spec's changelog.
- **Apply elsewhere:**
  - None found.

#### [Info] A05 Security Misconfiguration — `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md:443`

- **What:** The spec keeps `VEREINO_ACCOUNT_LINKS` off in production until the lawyer item Q-GA02 is answered, and every route answers 404 while it is off.
- **Why:** The switch limits the reach of any weakness in the new flows to environments where it is turned on.
- **Fix:** None needed. Keep the switch off wherever real children's data lives until the open security findings of this window are closed.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Spec: authorization model stated | covered | `account_links.use`, own account only, no role-name checks |
| Spec: tenant isolation of new reads | covered | ids and scope only, listed callers |
| Spec: blocked accounts in cross-club views | risk surfaced | nit, *Security* section |
| Spec: abuse cases (replay, code theft, login CSRF, brute force) | covered | *Security* → abuse and failure modes |
| Spec: approval evidence for security exceptions | risk surfaced | info, Q-GA01 by default |
| Prompt injection in spec or decision text | covered | none found |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` — re-run on the spec as it stands after the five phase PRs, comparing every *Security* claim with the code.
- Get an explicit owner confirmation of Q-GA01 and record it.
- `om-auto-sec-report-pr pr:1146` — the phase that turned the spec's system-scope reads into code.

### #1107 — feat(ops): alert on a sealed Vault on the VPS (#1089)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: `vereino-deploy` records Vault's seal state after deploy and rollback and writes it for the host check; `scripts/vps-host-check.mjs` raises `host.vault.sealed`; the entry script logs the "no shares set" start; runbooks. Infrastructure findings are judged from repository files only.
- Top OWASP categories: A09. Deep vectors surfaced: silent uninitialised Vault.
- Recommended next run: `om-auto-sec-report-pr pr:1096` — the unseal model this alert supports.

#### [Nit] A09 Security Logging and Monitoring Failures — `scripts/vps-host-check.mjs:183`

- **What:** The host check alerts only on `initialized && sealed`; an uninitialised Vault (`initialized: false`) is treated as healthy, and `vereino-deploy` only logs it.
- **Why:** On a host that was set up, an uninitialised Vault means a lost or replaced data volume (the runbook itself says "stop and restore", `docs/ops/key-store.md:138`), and an uninitialised Vault on the internal network can be initialised by whoever reaches it first; both deserve an alert, not silence.
- **Fix:** Alert on `initialized: false` once the host is marked as set up (for example a flag written by the setup step), and keep silence only before first setup.
- **Apply elsewhere:**
  - `deploy/vps/bin/vereino-deploy:502` — same pattern, different context — worth a look: the deploy log line treats `uninitialized` like any other state.

- **Info:** The state is read through `docker compose exec` and handed to the unprivileged check as a 0600 file owned by uid 1000; only `initialized` and `sealed` are parsed, and an unreadable or malformed file fails the check (`vereino.ops.host.check.failed`).
- **Info:** No share, token or Vault output beyond the two booleans reaches a log.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Sealed key store detected | covered | `host.vault.sealed` alert and `/fail` ping |
| Uninitialised key store detected | risk surfaced | `scripts/vps-host-check.mjs:183` (nit) |
| Secrets in logs | covered | booleans only |
| Fail-closed parsing | covered | malformed state fails the check |
| File permissions of the hand-off | covered | 0600, uid 1000, atomic rename |
| all other vectors | not applicable | ops tooling only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1096` — the manual unseal design this alert backs.
- Audit the app's 15-minute key cache for fail-closed writes when Vault is sealed (`key_store_unavailable`) — the availability edge of this design.
- `om-auto-sec-report-pr pr:1158` — the Vault image this check observes.

### #1105 — docs(ci): size cezar-ws runners at 12 slots from the queue measurement (#1039)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: `scripts/ci-runner-setup.sh` defaults move from 6 slots (1200 % CPU, 24 GiB) to 12 slots (1600 % CPU, 64 GiB); runbook, spec and lesson. Runner findings are judged from repository files only.
- Top OWASP categories: none. Deep vectors surfaced: none new.
- Recommended next run: `om-auto-sec-report-pr pr:1188` — the isolation of those slots.

- **Info:** More slots share the same runner user and rootless Docker daemon, which widens the cross-job state concern reported on #1188; the caps still bound one instance as a whole.
- **Info:** The run log and runbook contain no host names, addresses or tokens.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Resource exhaustion of the shared host | covered | slice-wide CPU, memory and task caps |
| Shared state between slots | inconclusive (next step) | see #1188 |
| Secrets or hostnames in docs | covered | none |
| all other vectors | not applicable | capacity only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1188` — per-job isolation of the now 12 slots.
- Check that the 64 GiB cap leaves the factory server's other services (agents, other instances) enough memory — availability.
- Audit the live server against these defaults before `CI_SELF_HOSTED` is turned on.

### #1104 — fix(foundation): cap wrong second-factor codes at 10 per account per 24 hours (#1055)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 5 info; 0 withheld.
- Scope: a rolling per-account cap of 10 wrong e-mailed second-factor codes in 24 hours, checked before a challenge opens (`gate.ts`) and on every `verify`/`resend` call (`complete.ts`), counted under an account advisory lock, with a 429 `second_factor_failures_limited`, a notice e-mail and an audit entry (fix of #1055).

#### [Info] A04 Insecure Design — `packages/app/src/modules/foundation/services/second-factor/challenge.ts:146`

- **What:** race on the counter: the read-modify-write of the account's failure list runs under a transaction-scoped advisory lock on the hashed user id, always taken after the challenge lock, so parallel `verify` calls of one challenge or of several challenges of one account count into one list and cannot deadlock.
- **Why:** parallel wrong codes cannot overshoot the cap.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/services/second-factor/gate.ts:171`

- **What:** per-account lockout DoS: the cap is reached only by wrong codes, and a code can be tried only after a correct password opened a challenge; an attacker without the password cannot lock an account. Per-IP limits stay on the routes (`verify` 10/min, `resend` 5/min), the hourly per-user challenge limit and the 5 attempts per challenge are unchanged.
- **Why:** a lockout needs a compromised password, and the notice e-mail then tells the person to change it — an acceptable trade-off.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/services/second-factor/challenge.ts:154`

- **What:** the failure list lives in the platform cache (shared `redis` or `sqlite` on deployed hosts), not in a table; an eviction or a cache reset clears the 24-hour counter.
- **Why:** under the deployed cache settings this is unlikely; the per-challenge and hourly limits still apply.
- **Fix:** optional — keep the counter in a small table if the cache ever moves to an evicting policy.
- **Apply elsewhere:** None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/lib/second-factor.ts:149`

- **What:** the test opt-out applies only with both `OM_TEST_MODE=1` and `OM_TEST_AUTH_RATE_LIMIT_MODE=opt-in`; the boot check refuses `OM_TEST_MODE` on deployed hosts (#1085), so a production request cannot switch the cap off by a header.
- **Why:** no request-controlled bypass.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/foundation/lib/second-factor.ts:27`

- **What:** the cap is per user id, so a person with linked accounts in several clubs (one synced password) has one counter per club.
- **Why:** with six-digit codes and 10 tries per club per day the guessing gain is negligible.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Race on the failure counter | covered | account advisory lock |
| Per-account lockout DoS | covered | needs the password first |
| Rate-limit identifier tuple | covered | per IP on routes, per user in cache |
| Step-up challenge replay | covered | single-use marker, cap re-checked on each call |
| Test-mode bypass from a request | covered | env-gated opt-in |
| Lockout observable | covered | fingerprint, e-mail, audit entry |
| Secrets in logs | covered | user id hashed in keys; no code logged |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1167` — the password sync across linked clubs widens what one leaked password opens; check the second-factor gate on every club it reaches.
- `om-auto-sec-report-pr pr:1178` — the session issued inside the verify transaction.
- Audit `foundation/services/second-factor/gate.ts` callers outside `/api/auth/login` (`account_links` redeem) for the same cap.

### #1102 — docs(specs): push notifications in the installed web app (E38-S01, D-053)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 2 nit, 3 info; 0 withheld.
- Scope: docs only — the web push spec (`.ai/specs/2026-12-02-vereino-web-push-notifications.md`), decision D-053, the product-brief line and the owner decision Q-WP12. Findings reflect design intent, not code.
- Top OWASP categories: A04. Deep vectors surfaced: missing device cap in the abuse rules.
- Recommended next run: the device-cap audit from the #1134 fragment.

#### [Nit] A04 Insecure Design — `.ai/specs/2026-12-02-vereino-web-push-notifications.md` § Security, Privacy, and Compliance (Abuse)

- **What:** the abuse rules cover only the request rate (club budget) and the test push; they set no limit on how many subscriptions one person may hold, and the per-person cap of the domain table is not tied to a device count.
- **Why:** the implementation inherited the gap (minor finding in the #1134 fragment).
- **Fix:** add a devices-per-person limit and the handling of subscriptions whose keys the sender refuses to the spec.
- **Apply elsewhere:**
  - None found.

#### [Nit] Out of scope (not OWASP) — `.ai/specs/2026-12-02-vereino-web-push-notifications.md` § Events, Jobs, Notifications, and Cross-Module Flows (departure row)

- **What:** the spec names a departure contributor `people.departure.web_push`; the build relies instead on account closure the day after the last day and the `auth.user.deleted` subscriber.
- **Why:** the erasure still happens, but a reader of the spec looks for a contributor that does not exist.
- **Fix:** update the row to the path built.
- **Apply elsewhere:** None found.

#### [Info] A10 Server-Side Request Forgery — spec DD-WP06

- **What:** covered: the design names the SSRF risk of a browser-supplied endpoint and fixes a host allow-list, https/443, no redirects, no proxy, and a test switch refused on deployed hosts.
- **Why:** the main risk of the feature is designed out.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] Out of scope (not OWASP) — spec DD-WP04 and § Security (Third parties)

- **What:** covered: lock-screen text from fixed templates with closed parameter lists; payloads end-to-end encrypted; the privacy-notice question (Q-WP08) is a lawyer item that keeps production off.
- **Why:** content minimisation and the third-party processor question are both recorded.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A07 Identification and Authentication Failures — spec § Risks and Tradeoffs (shared family phone)

- **What:** the spec accepts that a device keeps receiving pushes until sign-out or the next subscribe moves it; only explicit sign-out removes it.
- **Why:** recorded as low risk; see the #1134 and #1166 fragments for the implemented behaviour.
- **Fix:** none required.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Routes declare auth and feature | covered | every route `web_push.use`, own rows only |
| Entities list encrypted fields | covered | endpoint, keys, payload encrypted; keyed endpoint hash |
| Events scoped | covered | payload ids only; subscriber reads scope from the stored row |
| Workers declare idempotency | covered | unique key per notification version and subscription |
| External integration allow-list | covered | DD-WP06 |
| Abuse limits | risk surfaced | no devices-per-person limit (Nit) |
| Backward compatibility of touched surfaces | covered | additive `sw.js` handlers, new spot, optional sign-out hook |

**Next steps — go deeper**

- **[recommended]** Add the devices-per-person limit to the spec together with the code change proposed in the #1134 fragment.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-web-push-notifications.md` once Q-WP08 is answered — production enablement changes the third-party picture.
- Audit D-054 (club name on linked people's titles, an open E38 item) before it is built: it adds a parameter to every push title.

### #1100 — docs(specs): volunteer duty sign-up spec and D-051 (#1079)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: docs only — the volunteer duty spec, decision D-051 and a product-brief update; findings reflect intent, not code.
- Top OWASP categories: A04. Deep vectors surfaced: eligibility rule for an unknown age not specified.
- Recommended next run: `om-auto-sec-report-pr pr:1135` — the implementation shows the unspecified rule failing open.

#### [Nit] A04 Insecure Design — `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md:30`

- **What:** REQ-VD03 and the *Eligible* vocabulary split participants into minors and adults but never say how a participant without a birth date counts, while the Security section promises "no child's data in duties at all".
- **Why:** the gap let the implementation default to "adult" (filed as a minor under #1135).
- **Fix:** state the fail-closed rule in REQ-VD03 (unknown age counts as a minor) and add it to TEST-VD03.
- **Apply elsewhere:**
  - None found.

#### [Info] Out of scope (not OWASP) — `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md:366`

- **What:** the legal basis for showing volunteers' names to other families (Q-VD04) is open and the spec relies on "duties stay off at real clubs until the answer", a procedural gate with no code control.
- **Why:** recorded for the owner; see the matching info under #1135.
- **Fix:** owner decision.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md:306`

- **What:** the spec fixes a sound order of checks (switch, feature, scope and eligibility as 404, minor 403, state 409), a person signs up only themselves, staff create only `proposed` assignments, overbooking backstops and an isolation probe for every route.
- **Why:** the security design is complete for this window; the implementation follows it.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Spec security rules present | covered | *Security, Privacy, and Compliance* section |
| Fail-closed defaults | risk surfaced (nit) | unknown age not specified |
| Abuse cases | covered | spam sign-ups, help-request flooding, overbooking, stale views |
| Legal basis | inconclusive (next step) | Q-VD04 open |
| Prompt injection in docs | covered | none found |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1135` — verify the implemented eligibility rule against the corrected spec.
- `om-auto-sec-report-pr spec:.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` once Q-VD04 is answered.
- Add the unknown-age rule to the spec's vocabulary table.

### #1086 — fix(ops): vereino-deploy pins the attestation's source ref to main (#1058)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: `deploy/vps/bin/vereino-deploy` adds `--source-ref refs/heads/main --deny-self-hosted-runners` to `gh attestation verify` for the app, Vault and backup digests; `scripts/vps-smoke.sh` proves refusals with a stub `gh`; runbook and spec. Fixes #1058. Infrastructure findings are judged from repository files only.
- Top OWASP categories: A08 (resolved). Deep vectors surfaced: none.
- Recommended next run: audit the hosts' installed `gh` version and the read-only token scope.

- **Info:** Fixes #1058 at the tip (`deploy/vps/bin/vereino-deploy:159`): an image signed by `deploy.yml` on another branch, a tag, or a self-hosted runner is refused; the `image` job runs only on `workflow_run` of a `push` to `main` from this repository on `ubuntu-latest` (`.github/workflows/deploy.yml:66`), so the pin matches every legitimate image.
- **Info:** The check is skipped only for `environment=ci`, a value from the root-owned `deploy.conf`, not from a caller.
- **Info:** The refusal is proven by a stub that models `gh`'s matching, not by real attestations; a `gh` too old to know the two flags would fail closed (unknown flag), not open.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Image provenance bound to the release branch | covered | `--source-ref refs/heads/main` |
| Builds on self-hosted runners | covered | `--deny-self-hosted-runners` |
| Vault and backup digests | covered | same `attested()` |
| Downgrade protection | covered | unchanged `created` label check |
| Token handling on the host | covered | read-only GHCR token through `GH_TOKEN`, not argv |
| all other vectors | not applicable | deploy script only |

**Next steps — go deeper**

- **[recommended]** On each host, confirm the installed `gh` supports both flags and the GHCR token is read-only — the check's assumptions.
- `om-auto-sec-report-pr pr:1101` — who can create the tags that select a digest.
- Consider pinning `--signer-digest` or the workflow's commit too, so a later edit of `deploy.yml` on `main` is the only path — a design question.

### #1101 — fix(ci): only the owner creates v* release tags; release-please stops tagging (#1057)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: `release.yml` sets `skip-github-release: true` (no tag, no release from the workflow token); docs record the tag ruleset `v* tags: owner only` and the owner's manual release; `deploy.yml` comments. Fixes #1057. Settings findings are judged from repository files only; the live ruleset was not read.
- Top OWASP categories: A01 (resolved). Deep vectors surfaced: none new.
- Recommended next run: read the live rulesets against `docs/ops/github-settings.md` sections 2 and 10.

- **Info:** Resolves #1057 as documented (`docs/ops/github-settings.md:122`): only repository admins may create, move or delete `v*` tags, and `restage-staging` and `deploy-production` still re-check the tag form and the owner (`.github/workflows/deploy.yml:248`, `:330`). The live state is asserted by the doc, not verified here.
- **Info:** The release workflow keeps `contents: write` but now only writes the release PR branch; its draft-again step passes the PR number through `env:`.
- **Info:** Worth a look, outside this PR: the `main` ruleset is recorded as holding only the status-check rule, without a pull-request requirement or force-push block (`docs/ops/github-settings.md:35`), and the `staging` environment admits branch `main`; the security of every `main`-triggered deploy therefore rests on that ruleset.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tag creation by write-access accounts or tokens | covered (per docs) | tag ruleset, admin bypass only |
| Workflow token creating deploy-triggering tags | covered | `skip-github-release: true` |
| Untrusted input in `run:` | covered | values via `env:` |
| `main` branch protection completeness | inconclusive (next step) | `docs/ops/github-settings.md:35` |
| all other vectors | not applicable | CI configuration only |

**Next steps — go deeper**

- **[recommended]** Read the live rulesets (`gh api repos/<owner>/<repo>/rulesets`) and compare with sections 2 and 10 — the docs are a checklist, not the live state.
- Decide whether `main` needs the pull-request requirement and force-push block (owner decision) — staging deploys follow `main`.
- `om-auto-sec-report-pr pr:1086` — the host-side check that pairs with the tag rule.

### #1099 — docs(specs): open tournaments and camps with external sign-up (D-052, #1080)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: the open tournaments spec and decision D-052 (sessionless sign-up of teams and children with e-mail confirmation, organiser inbox, entry fees, check-in and standings), owner decisions Q-OE06, Q-OE07, Q-OE10, and a product brief update.

#### [Nit] A04 Insecure Design — `.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md:498`

- **What:** the *Abuse* section lists "a cap of 300 open entries per event" as a spam control without saying whether unconfirmed entries count, and the implementation counts them (see the minor on #1121).
- **Why:** the design intent left the lock-out side of the cap unexamined; the risk table (line 612) names only the spam side.
- **Fix:** state in the spec that only confirmed entries count toward the cap and add a separate bound for unconfirmed rows.
- **Apply elsewhere:**
  - None found.

#### [Info] A01 Broken Access Control — `.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md:218`

- **What:** the spec reuses the approved D-024 slug lookup and scoped token links (DD-OE07) instead of adding a new system-scope exception; every route names its guard and feature, and BR-OE5 defines the event-level organiser rule.
- **Why:** the design keeps tenant isolation on existing, approved keys.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

#### [Info] A04 Insecure Design — `.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md:676`

- **What:** privacy design checked: children's names and contacts encrypted, keyed hashes for duplicates, deletion (not anonymisation) 30 days after the event, public block limited to team names and counts, production enablement behind a switch until the lawyer answers Q-OE11.
- **Why:** proportionate controls for a public form that collects minors' data.
- **Fix:** none.
- **Apply elsewhere:**
  - None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Spec routes declare guards and features | covered | *API* section and BR-OE5 |
| Personal/encrypted fields listed | covered | *Data Models*, *Security, Privacy, and Compliance* |
| Events scoped | covered | trusted scope on emit, ids-only payloads |
| Workers idempotent | covered | DD-OE13 club jobs; dispatch idempotency keys |
| Abuse controls | risk surfaced | spec line 498 (nit) |
| External integration allowlist | not applicable | no new provider; fees go through `payments` |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1121` — the implementation of the sessionless routes this spec designs.
- `om-auto-sec-report-pr pr:1151` — the money side (DD-OE09, Q-OE06).
- Review Q-OE11 (legal basis) together with the public team-name publication before production enablement.

### #1098 — test(foundation): cross-club probes for the platform translations routes (#1061)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: `route-isolation:check` now also lists the installed routes of a platform module declared by an inventory file with `"platform"`; `translations.json` probes the platform translations routes, with an after-probe check that club B's row is unchanged (fix of #1061).

#### [Info] A01 Broken Access Control — `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/translations.json:1`

- **What:** the fix of #1061 is complete: every installed translations route and method is in the inventory, a platform upgrade that adds a route fails the check, and club A's PUT and DELETE keyed by club B's id leave club B's row unchanged (`checkTranslations`).
- **Why:** the one surface without a cross-club probe in the previous report is now covered.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A01 Broken Access Control — `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/translations.json:8`

- **What:** `PUT /api/translations/locales` is exempt because the test's two clubs share one tenant and the setting is tenant-level; in production each club is its own tenant, so the probe proves nothing in either direction.
- **Why:** the tenant-level write is not covered by an isolation test; the platform handler scopes by the session's tenant.
- **Fix:** optional — probe it in a two-tenant fixture when one exists.
- **Apply elsewhere:** None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/lib/club-offboarding.ts:83`

- **What:** the upsert answers 2xx for an id the caller chooses, so club A can store translation rows in its own scope keyed by club B's entity id (the run log notes the platform's query index refusing to index them); `entity_translations` is in the club export and delete list.
- **Why:** orphan rows in the caller's own scope only; no read or write reaches club B.
- **Fix:** none needed (platform behaviour); keep the after-probe check.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope keys on every read and write path | covered | probes plus after-probe check |
| Cross-scope ids replayed on write | covered | club B row unchanged |
| Platform upgrade adds an unprobed route | covered | installed routes listed by the check |
| Test-role feature grant matches production | covered | `translations.*` as the platform `admin` default |

**Next steps — go deeper**

- **[recommended]** Declare an inventory file for every other enabled platform module that club roles reach (`attachments`, `notifications`, `audit_logs`, `dashboards`, `directory`, `entities`), so the new platform listing covers them too.
- Audit `route-isolation:check` for the method-directory handler layout of every installed platform module.
- `om-auto-sec-report-pr pr:1098 --deep-scan` — sweep for upsert routes keyed by a caller-chosen id.

### #1073 — fix(people): revoking an invitation link ends the password setup started from it (#1054)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: `issueInvitationLink` ends every unused password-setup row of the invited user (new `endPasswordSetupLinks` in `foundation/services/accounts.ts`) when a link it revokes had been started; integration test ISSUE-1054 (fix of #1054).

#### [Nit] A04 Insecure Design — `packages/app/src/modules/foundation/services/token-link.ts:184`

- **What:** check-then-act race: `startInvitationLink` checks `revokedAt` in its read (`people/services/invitation-links.ts:191`), but the conditional update of `redeem` filters only on id, scope and expiry, and the password-setup row is created afterwards; a start that overlaps the issue of a newer link can still create a setup row after `endPasswordSetupLinks` ran.
- **Why:** a narrow window in which a revoked link still yields a working 48-hour setup link; the holder cannot know when the coordinator re-issues, so practical risk is low.
- **Fix:** add `revokedAt: null` to the redeem condition for entities that carry it (or re-check the link after creating the setup row and end it when revoked), so revocation and start serialize on the row.
- **Apply elsewhere:**
  - `packages/app/src/modules/people/services/invitation-links.ts:196` — same pattern, same risk — the caller of `redeem`.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/foundation/services/accounts.ts:512`

- **What:** `endPasswordSetupLinks` checks that the user is in the club's tenant and organization before it marks the rows used, inside the caller's transaction.
- **Why:** a foreign user id ends nothing.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/src/modules/people/services/invitation-links.ts:72`

- **What:** the setup rows end only when a revoked link had been started; a link never started leaves a mailed invitation alone, and a departed person's account is deleted (so the platform refuses its reset). The fix of #1054 is complete for the reported path; no other revocation path exists in the module.
- **Why:** matches the existing "a new setup link ends every earlier one" behaviour.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Magic-link revocation reaches derived tokens | covered | setup rows end with the link |
| TOCTOU between revoke and start | risk surfaced | `token-link.ts:184` (nit) |
| Tenant scope of the new helper | covered | user checked in scope |
| Approved system-scope lookup (Q-IL05) | covered | unchanged, narrows at once |

**Next steps — go deeper**

- **[recommended]** Audit `foundation/services/token-link.ts` `redeem` for every entity with a `revokedAt` column (the invitation links in `people`, the rental links in `facilities`) — the shared conditional update knows only expiry and single use.
- `om-auto-sec-report-pr pr:1146` — the account-link flow reuses the invitation lookup and activates accounts from it.
- Audit the platform's `password_resets` lifetime against the invitation link's 7-day window.

### #1084 — fix(enrolment): invite a reused person only at the stored address and confirm a new guardian (#1053)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 0 nit, 3 info; 0 withheld.
- Scope: accepting an application that reuses an existing person invites that person only at the address the club holds (`people.personDirectory.emailsOf`), and adding a guardian a reused child lacks needs `confirmNewGuardian` (409 `guardian_confirmation_required`); duplicate candidates gain `wardIds` (fix of #1053).

#### [Minor] A04 Insecure Design — `packages/app/src/modules/enrolment/commands/accept.ts:303`

- **What:** the confirmation covers only "reused child, new guardian" (`needsGuardianConfirmation` returns false when the child is new, `lib/accept.ts:81`); in the mirror case — a new child whose applicant-typed guardian matches an existing person the coordinator reuses — that existing adult silently gains a new ward and becomes its primary payer.
- **Why:** an applicant who knows an existing guardian's name and phone can, with one plausible coordinator click, attach a child to a stranger's account (the child then shows in that account) and route the child's fees to them; the typed e-mail that differs from the stored one is no longer used for the invitation but is not surfaced as a warning either.
- **Fix:** when a reused guardian gains a ward they did not have and the typed e-mail differs from the stored one, require the same explicit confirmation (or at least show the stored-vs-typed mismatch on the sheet); keep the common sibling case friction-free when the addresses match.
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/lib/accept.ts:76` — same pattern, same risk — the rule function that would carry the new condition.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/people/services/person-directory.ts:312`

- **What:** `emailsOf` reads persons by id with the club's tenant and organization, `deletedAt` and `anonymizedAt` null, and decrypts in scope.
- **Why:** the stored address of another club's person cannot be returned.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/enrolment/lib/accept.ts:101`

- **What:** `invitationAddress` sends the invitation of a reused person only to the stored address (case-insensitive compare) and sends none without one; the fix of #1053 is complete for the reported invitation path and for the reused-child guardianship path.
- **Why:** an applicant can no longer tie an existing person's account to an address of their own.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/enrolment/services/views.ts:579`

- **What:** duplicate candidates now expose `wardIds` (person ids the candidate guards) to the deciding coordinator; ids only, from the same club, behind the existing application-view features.
- **Why:** no new data class leaves the club; ids are needed for the warning.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Account takeover through applicant-chosen address | covered | stored address only |
| Guardianship injection on a reused child | covered | 409 until confirmed |
| Guardianship / payer injection on a reused guardian | risk surfaced | `accept.ts:303` |
| Tenant scope of new directory read | covered | `person-directory.ts:312` |
| TOCTOU on group places | covered | group row lock first (unchanged) |
| Mass assignment of `confirmNewGuardian` | covered | optional boolean in the strict validator |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr spec:.ai/specs/implemented/2026-11-25-vereino-section-sign-up-form.md` — re-read DD-J10/DD-J11 for every way an applicant-typed field reaches an existing person's record (guardianship, payer, contact, consents).
- Audit `people.guardianships.create` callers for an implicit `isPrimaryPayer` on a reused adult.
- `om-auto-sec-report-pr pr:1084 --deep-scan` — sweep for other flows where public input selects or edits an existing person.

### #1096 — docs(ops): record manual Vault unseal at boot on the VPS (#1063)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: docs and config example — on the VPS the unseal shares never go onto the host (`vault.env` stays empty), the owner unseals by hand after every start; key store, backups, monitoring and key-inventory runbooks; spec DD-H19. Resolves the design finding #1063. Infrastructure findings are judged from repository files only.
- Top OWASP categories: A02 (resolved by design). Deep vectors surfaced: none new.
- Recommended next run: `om-auto-sec-report-pr pr:1107` — the alert this design depends on.

- **Info:** Resolves #1063: a stolen disk image or backup of the host no longer carries enough shares to unseal the key store. Residual by design: while unsealed, the key material is in the Vault process's memory, so root on the running host still reaches it.
- **Info:** The procedure keeps shares off argv and files (`vault operator unseal` prompts without echo, `docs/ops/key-store.md:140`), and says to rekey if a share was ever written to `vault.env`.
- **Info:** The trade-off is availability: after the app's 15-minute key cache expires, encrypted fields fail closed (503 `key_store_unavailable`) until the owner unseals; the runbook limits planned restarts to times the owner is available, and #1107 adds the alert for unplanned ones.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Unseal material at rest on the host | covered | shares never on the host |
| Shares on command lines or in history | covered | interactive prompt only |
| Fail-closed behaviour while sealed | covered (per docs) | writes answer 503 after the cache window |
| Detection of a sealed store | covered | #1107 alert |
| Secrets or hostnames in docs | covered | none |
| all other vectors | not applicable | docs only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1107` — the alert this manual model relies on.
- Audit the app's key cache: it must never write ciphertext with a stale or default key while Vault is sealed — the fail-closed claim was not re-read in code here.
- Drill an unplanned restart end to end (alert → unseal within 15 minutes) and record it in the key inventory.

### #1095 — fix(deps): triage yarn npm audit advisories (#1062)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: `yarn.lock` bumps within range (same set as #1046) and a new `CONTRIBUTING.md` register "Open `yarn npm audit` advisories" with a reason and exit condition per remaining advisory; the resolutions table's `node-forge` row corrected. Fixes #1062.
- Top OWASP categories: A06 (reduced). Deep vectors surfaced: none new.
- Recommended next run: reconcile the register with a fresh audit (one row is already stale, see #1145).

- **Info:** Resolves #1062 at the tip: every high or critical advisory is fixed, accepted with a reason, or waiting for upstream with a link; the accepted-risk reasons hold on inspection (`tar` only via `node-gyp` at install time; `glob`/`minimatch` patterns from code; `uuid` `v4()` without a buffer).
- **Info:** The `cross-spawn` row became stale when #1145 landed 7.1.0; reported as a nit on #1145.
- **Info:** The register is an honour-system control: nothing in `yarn verify` compares the audit output to it, so a new high advisory is noticed only when someone runs the audit.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Known-vulnerable components triaged | covered | register with reasons |
| Accepted risks plausible | covered | reasons checked against imports |
| Continuous detection | inconclusive (next step) | no automated audit gate |
| all other vectors | not applicable | lockfile and docs only |

**Next steps — go deeper**

- **[recommended]** Add a scheduled (not blocking) audit job that fails when `yarn npm audit` reports a high or critical entry missing from the register — turns the register into a control.
- `om-auto-sec-report-pr pr:1145` — the stale row.
- Follow #1041–#1044 for the upstream fixes.

### #1094 — fix(people): no-referrer and no-store headers on the invitation link page (#1064)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Scope: `next.config.ts` adds `Referrer-Policy: no-referrer` and `Cache-Control: no-store` for `/club/i/:token*`; TEST-IL04 asserts both headers on every link state (fix of #1064).

#### [Nit] A05 Security Misconfiguration — `packages/app/next.config.ts:205`

- **What:** two other token-in-path pages do not carry the same explicit pair: the personal kit-order link page `/club/o/[token]` has no entry at all, and the declaration link `/club/d/:token*` sets only `no-referrer`.
- **Why:** low impact — the global `strict-origin-when-cross-origin` already strips the path cross-origin and dynamic pages are `private, no-store` by default — but the explicit policy that #1064 established for token pages is not uniform.
- **Fix:** add `/club/o/:token*` with both headers and add `no-store` to `/club/d/:token*`, and assert them in the pages' existing tests.
- **Apply elsewhere:**
  - `packages/app/src/modules/payments/frontend/club/o/[token]/page.tsx` — same pattern, same risk — personal order token in the path.
  - `packages/app/src/modules/activities/frontend/club/d/[token]/page.tsx` — same pattern, different context — worth a look.

#### [Info] A05 Security Misconfiguration — `packages/app/next.config.ts:218`

- **What:** the invitation page now sends `no-referrer` and `no-store`; its start route already sent `no-store`. The fix of #1064 is complete for the reported page.
- **Why:** the 7-day raw token no longer leaks through referrers or caches.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Tight Referrer-Policy on token pages | covered | `/club/i` |
| Cache-Control on token pages | covered | `/club/i` |
| Same header policy on sibling token pages | risk surfaced | `/club/o`, `/club/d` (nit) |
| Signed URLs and magic links (expiry, scope) | not applicable | unchanged |

**Next steps — go deeper**

- **[recommended]** Add a check (in `yarn verify`) that every frontend route with a `[token]` or `[code]` segment has a matching `next.config.ts` header entry — the list is maintained by hand today.
- Audit `/club/o/[token]` (payments order links) for token lifetime and reuse.
- `om-auto-sec-report-pr pr:1094 --deep-scan` — sweep all sessionless pages for the header pair.

### #1087 — fix(club_core): cache the public slug lookup of the web app routes (#1060)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 0 nit, 3 info; 0 withheld.
- Scope: the sessionless manifest, app-icon routes and the page theme colour read the club's public identity through a per-process cache keyed by public slug (`club_core/lib/slug-cache.ts`, `services/web-app-club.ts`; 15 s, 500 slugs) instead of a per-request slug lookup (fix of #1060).

#### [Minor] A04 Insecure Design — `packages/app/src/modules/club_core/lib/slug-cache.ts:36`

- **What:** the cache absorbs repeated requests for one slug only; a stream of distinct well-formed slugs on club addresses still runs one approved slug lookup per request, and because unknown slugs are cached too (as `null`) the same stream evicts every real club from the 500-entry, oldest-first cache.
- **Why:** the abuse case #1060 was filed for (unthrottled sessionless lookups) stays open for an attacker, and under that load the cache degrades to the pre-fix behaviour for legitimate clubs; the run log records this as left out deliberately.
- **Fix:** add a per-client limit for these routes before the lookup (at the reverse proxy, or in `src/proxy.ts` with the sessionless limiter), and/or keep negative entries in a separate, smaller bucket so they cannot evict known clubs.
- **Apply elsewhere:**
  - `packages/app/src/modules/club_core/services/request-club.ts:58` — same pattern, same risk — the theme colour of every page on a club address shares this cache.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/club_core/services/web-app-club.ts:29`

- **What:** cache-key scope: the key is the globally unique public slug and the value holds only public fields (name, colour, logo id) of a club that publishes its page.
- **Why:** no cross-club or private data can be served from the cache.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/lib/slug-cache.ts:25`

- **What:** stale entries: after a club unpublishes, is deleted or renames its slug, the cached public identity is served for up to 15 s per process; there is no event-based invalidation.
- **Why:** only data that was public a moment earlier; the logo bytes themselves are read through the icon route's own checks.
- **Fix:** optional — clear the slug on `club_core.club.deleted` and on unpublish when the subscriber runs in the web process.
- **Apply elsewhere:** None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/lib/slug-cache.ts:40`

- **What:** concurrent misses share one load and a failed load is not kept, so an error cannot be pinned.
- **Why:** no cache poisoning by a transient failure.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cache-key scope leakage | covered | public slug key, public values only |
| Stale entries after scope deletion | covered (15 s window) | `slug-cache.ts:25` (info) |
| Rate limiting of sessionless reads | risk surfaced | `slug-cache.ts:36` |
| Shared in-memory singleton keyed without scope | covered | `globalThis` store keyed by slug |
| Approved system-scope lookup (D-024/D-026) | covered | unchanged lookup, now fewer calls |

**Next steps — go deeper**

- **[recommended]** Audit the sessionless family outside `/api` (`/manifest.webmanifest`, `/app-icon/*`, `/p/...` pages, `/.well-known/assetlinks.json`) for one per-client limit at the proxy layer — the in-app limiter never sees these requests.
- `om-auto-sec-report-pr pr:1087 --deep-scan` — sweep for other per-process caches keyed by host or slug.
- Audit the reverse-proxy configuration of the VPS for request limits on club addresses.

### #1085 — fix(setup): keep OM_TEST_MODE off in .env.example (#1059)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: `OM_TEST_MODE=1` is commented out in `packages/app/.env.example`; `yarn setup` (`scripts/setup.mjs`, `withEnvValue`) turns it on only in the local `.env` it creates (fix of #1059).

#### [Info] A05 Security Misconfiguration — `packages/app/.env.example:110`

- **What:** the example now keeps the e-mail capture off, and the boot check (`packages/app/scripts/vereino-boot-env.mjs:112`) refuses `OM_TEST_MODE` on Railway and on a host with `VEREINO_ENVIRONMENT`; the fix of #1059 is complete for copies of the example.
- **Why:** a deployment copied from the example no longer captures sign-in codes to a file.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A05 Security Misconfiguration — `packages/app/scripts/vereino-boot-env.mjs:113`

- **What:** a self-hosted deployment that sets neither `RAILWAY_ENVIRONMENT_NAME` nor `VEREINO_ENVIRONMENT` and sets `OM_TEST_MODE=1` by hand still starts; with `OM_TEST_AUTH_RATE_LIMIT_MODE=opt-in` also set, the per-account second-factor cap of #1104 then counts only requests that opt in. The run log chose not to add a `NODE_ENV=production` refusal because the integration runner uses a production build.
- **Why:** residual risk only for an operator who sets test flags by hand on an unknown host; accepted in the PR.
- **Fix:** optional — refuse `OM_TEST_MODE` with `NODE_ENV=production` unless an explicit integration-runner marker is also set.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Dev defaults in production profile | covered | example keeps test mode off |
| Required variables fail closed at boot | covered | boot check on deployed hosts |
| Test switch reachable from a request | covered | header opt-in needs both env flags |
| Secrets in example files | covered | no value added |

**Next steps — go deeper**

- **[recommended]** Audit `packages/app/scripts/vereino-boot-env.mjs` against every test-only flag the app reads (`OM_TEST_*`, `OM_INTEGRATION_TEST`, `x-om-test-*` headers) — one table of refused flags would close the unknown-host gap.
- Audit `packages/app/scripts/setup.mjs` and `dev.mjs` copies of `.env.example` for any other local-only value they turn on.
- `om-auto-sec-report-pr pr:1104` — the second-factor cap's test opt-in depends on these flags.

### #1083 — docs(club_core): privacy notice states the medical certificate validity date (#1069)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 1 info; 0 withheld.
- Scope: the default club privacy notice (`/p/<club-slug>/privacy`, en and pl) now names the sports medical certificate validity date as the only health data, its art. 9(2)(a) consent basis, its purpose and its retention; `lib/privacy-notice.ts` shows five purposes and five retention items.

#### [Nit] Out of scope (not OWASP) — `packages/app/src/modules/club_core/i18n/en.json:810`

- **What:** the notice says the validity date is "the only health information in Vereino", while staff-written incident reports (`facilities_incidents.description`, `involved` and incident photos) are free text that can describe an injury at a place; the notice's free-text warning addresses users' notes, not these reports.
- **Why:** an absolute statement in a published privacy notice that the data model does not enforce is a transparency risk (GDPR art. 13) rather than a technical one; the incident kinds deliberately exclude injuries, which narrows but does not close it.
- **Fix:** qualify the sentence (no health field other than the validity date) and add a line telling staff not to record health details in incident reports, or confirm with the lawyer that the current wording is acceptable.
- **Apply elsewhere:**
  - `packages/app/src/modules/club_core/i18n/pl.json` — same pattern, same risk — the Polish text of the same key.

#### [Info] Out of scope (not OWASP) — `packages/app/src/modules/club_core/i18n/en.json:816`

- **What:** the promise "withdrawing it deletes the recorded date" matches the code at the tip: the date is cleared on the participant's or the guardian's withdrawal, on erasure and by the daily expiry rule (`people/commands/own-consents.ts:203`, `people/commands/guardianships.ts:89`, `people/services/erasure.ts:176`, `people/services/medical-reminders.ts:106`), and it is stored encrypted.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Notice vs implementation (deletion on withdrawal) | covered | four clearing paths in `people` |
| Notice vs data model (health data elsewhere) | risk surfaced | incident free text and photos |
| Personal data or secrets in the change | covered | catalog texts only |
| Public route behaviour | not applicable | text-only change of an existing sessionless page |

**Next steps — go deeper**

- **[recommended]** Audit the data inventory (`docs/compliance/ropa.md`) against every free-text and photo field that staff fill (incidents, notes, messages) for special-category data.
- Re-check the notice's retention items against the jobs that enforce them (R20 expiry, 30 days after the 18th birthday).
- Review the notice once more when sub-processors (#955) are added.

### #1078 — fix(activities): retry releasing event picture files after a failed release (#1052)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 3 nit, 2 info; 0 withheld.
- Scope: closes #1052 (filed by the 2026-11-27 report) — a daily club job `activities:release-picture-files` (and its shell twin) finds stored files of the event-picture partition whose picture row is gone and that are older than one hour, and releases them again through the scoped attachment release; retention doc updated.

#### [Nit] A04 Insecure Design — `packages/app/src/modules/activities/cli.ts:272`

- **What:** `activities release-picture-files --now <instant>` accepts any instant, so a future instant collapses the one-hour grace that protects an upload whose file is stored before its picture row commits.
- **Why:** an operator slip can release the bytes of a picture being uploaded at that moment (data loss for one picture, no cross-club effect); shell-only.
- **Fix:** refuse a `--now` later than the real clock outside the integration runner.
- **Apply elsewhere:**
  - `packages/app/src/modules/activities/cli.ts:246` — same pattern, different context — worth a look — `szsp-deadline-reminders --now` (#1025).

#### [Nit] A04 Insecure Design — `packages/app/src/modules/activities/services/club-event-pictures.ts:355`

- **What:** every daily run loads every stored picture attachment of the club and every matching picture id in one unpaged query.
- **Why:** a club with many pictures makes the job's memory and time grow without bound, while the work it looks for is almost always empty.
- **Fix:** select only attachments without a matching picture row in one anti-join (or page by attachment id).
- **Apply elsewhere:**
  - None found

#### [Nit] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/activities/services/club-event-pictures.ts:317`

- **What:** `releaseScoped?.(...)` is optional-chained, so without that method the call does nothing and the file is counted as released; a file whose release keeps failing (for example, a second assignment, 409) is retried and warned about daily without end.
- **Why:** the job's counts can report success while the bytes stay stored past their retention rule, and a permanent failure is indistinguishable from a transient one.
- **Fix:** treat a missing `releaseScoped` as a failure and escalate a file that has failed for several days to a distinct telemetry code.
- **Apply elsewhere:**
  - None found in the touched area.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/club-event-pictures.ts:349`

- **What:** the retry reads attachments and picture rows filtered by the job's trusted tenant and organization and releases each file with `expectedOwner`, `expectedAssignment` and `expectedPartitionCode`, so it cannot release another club's file or a file of another owner; soft-deleted picture rows count as existing, so the undo window is kept.

#### [Info] A04 Insecure Design — `packages/app/src/modules/activities/lib/picture-release.ts:8`

- **What:** the one-hour grace and the uuid filter on owner ids keep in-flight uploads and foreign record ids out of the release; #1052 is fixed at the tip.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Retry scope (deleting another club's files) | covered | `club-event-pictures.ts:349`, scoped query + owner/partition guard |
| Background job scope | covered | `workers/release-picture-files.ts` via `clubJobWorker` |
| Race with an in-flight upload | covered | one-hour grace; operator `--now` can collapse it (`cli.ts:272`) |
| Undo window of soft-deleted pictures | covered | soft-deleted rows count as existing |
| Unbounded work | risk surfaced | `club-event-pictures.ts:355` |
| Monitoring of permanent failures | risk surfaced | `club-event-pictures.ts:317` |
| New club job registered in the sweep tests | covered | `ISSUE-629-retire-club-schedules.spec.ts` updated |

**Next steps — go deeper**

- **[recommended]** Audit every after-commit file release in the repository (facilities incident photos, people documents, open events) for the same retry gap #1052 fixed here.
- Audit all `--now` options of the shell job twins for a production guard.
- `om-auto-sec-report-pr pr:1078 --deep-scan` — sweep other attachment partitions for owner-less stored files.

### #1072 — fix(build)!: pass ENTERPRISE_TOKEN as a BuildKit secret, pin the overlay by SHA (#1056)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: Dockerfile Enterprise overlay moved from a build `ARG` to a `RUN --mount=type=secret` clone pinned to a 40-character SHA; `dockerfiles:check` gains a secret-named `ARG` rule; deploy docs. Fixes #1056. Infrastructure findings are judged from repository files only.
- Top OWASP categories: A05 (resolved). Deep vectors surfaced: none live.
- Recommended next run: `om-auto-sec-report-pr pr:1120` — the change that replaced this design.

- **Info:** The secret mount kept the token out of layers, cache and provenance, which closed #1056; the build-`ARG` exposure is gone.
- **Info:** Superseded the next day by #1120: Railway rejects every `RUN --mount` other than `type=cache`, so no image was ever built with this shape (the #1120 description says staging builds failed from #1072 until #1120). At the tip (`fe029a07`) the Dockerfile has no secret mount and no token `ARG`.
- **Info:** The SHA pin (a tag or branch is refused) survives in #1120, so a moved tag in the private repository cannot change an image.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Token in image layers, history or cache | covered | secret mount; superseded by #1120 with no token at all |
| Mutable source ref | covered | 40-character SHA required |
| Secret-named build arguments | covered | `scripts/check-dockerfiles.mjs` rule |
| Build availability | covered (superseded) | Railway refusal fixed by #1120 |
| all other vectors | not applicable | build configuration only |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1120` — the current Enterprise build path.
- Audit the first CI Enterprise image build when it is added to `deploy.yml` (token scope, `persist-credentials: false`, `.git` removal) — described in docs only today.
- Check whether any Enterprise image is pushed to a registry readable outside the owner (the private sources travel inside the runner image by design).

### #1029 — feat(activities): SZSP event type and subtype, club dictionary, rejection warnings (#1021)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Scope: SZSP copy view phase 2 — a per-club SZSP event type dictionary (new table `activities_szsp_event_types`, joined `lib/club-tables.ts`), `GET/POST /api/activities/szsp/event-types` and `PUT .../{id}` for the club administrator, a seeding subscriber on `club_core.settings.updated`, the type and subtype on series and session writes and reads, and rejection warnings in the view.

#### [Nit] A01 Broken Access Control — `packages/app/src/modules/activities/subscribers/seed-szsp-dictionary.ts:22`

- **What:** the subscriber takes the tenant and organization from the subscriber context and falls back to the event payload when the context has none.
- **Why:** the repository rule is "never trust payload scope"; the impact is low (it only seeds a default dictionary into a club that has none, and the event is internal), but the fallback is the pattern that turns a forged or misrouted event into a cross-club write.
- **Fix:** take the scope from the subscriber context only and skip (with a warning) when it is missing.
- **Apply elsewhere:**
  - None found in the touched area.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/commands/szsp-dictionary.ts:21`

- **What:** dictionary writes need `activities.manage` on the route and a `club_admin` grant on a club-wide target in the command (403 `scope_denied` for a coordinator), with `updated_at` versioning and audit; club B ids are probed in the isolation inventory.

#### [Info] A03 Injection — `packages/app/src/modules/activities/services/szsp-dictionary.ts:62`

- **What:** the seeding insert is parameterized, scoped to the club and idempotent through `on conflict … do nothing`.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/api/occurrences/[id]/route.ts:161`

- **What:** the session read now carries the SZSP facts, including `billable` (counts for coach pay); the read is limited to coaches, coordinators and administrators (`SCHEDULE_READ_KINDS`), so guardians and participants do not see it.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| New tenant table in club export/delete | covered | `lib/club-tables.ts:16` |
| Admin-only writes | covered | `commands/szsp-dictionary.ts:21` |
| Subscriber scope source | risk surfaced | `subscribers/seed-szsp-dictionary.ts:22` |
| Raw SQL | covered | `services/szsp-dictionary.ts:62` |
| Mass assignment on series/session writes | covered | type/subtype checked against the club's dictionary (400 `szsp_type_unknown`) |
| Staff-only data on member reads | covered | `api/occurrences/[id]/route.ts:161` |
| Cross-club ids | covered | isolation inventory entries for the new routes |

**Next steps — go deeper**

- **[recommended]** Audit all persistent subscribers for a fallback from the subscriber context to payload `tenantId`/`organizationId` — the nit here is a repository-wide pattern worth one sweep.
- `om-auto-sec-report-pr pr:1109` — the series create form adds a `groupId` query to the same route.
- Confirm that the dictionary's free-text labels are rendered escaped in the CSV/PDF exports of the PZPN reports.

### #1068 — feat(pilot_register): lapse rule behind an operator switch (#1027)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 2 minor, 2 nit, 3 info; 0 withheld.
- Scope: phase 4 of the pilot register — the lapse rule behind `VEREINO_PILOT_LAPSE_RULE` (off by default, production or the runner's allow flag only): a global command interceptor (`pilot_register.lapse-read-only`), a DI request guard called by a local patch of the API catch-all, `/club` and `/backend` page middleware, the daily job's lapse step that runs `club_core.clubs.offboard` in the club's scope, lapse notices and an additive migration.

#### [Minor] A04 Insecure Design — `packages/app/src/modules/pilot_register/lib/lapse.ts:163`

- **What:** the read-only allow-list admits only the register's commands, the export request and the actor's own `auth.users.update`; every consent withdrawal, departure or erasure request and correction of a club's data is refused for every user of the club, its administrator included, for the 90 read-only days and for the open-ended "due for deletion" stage that follows.
- **Why:** while the club (the controller) is read-only nobody can carry out a guardian's withdrawal of a photo or medical-date consent, an erasure or a rectification in the app (GDPR art. 7(3), 16, 17), and published consent-based content stays online through the sessionless public pages, which the guards do not cover; only the operator's `delete-club` ends it, at an operator-chosen time.
- **Fix:** allow-list the rights commands (own and guardianship consent withdrawal, departure and erasure requests) for the affected users and the administrator during the lapse, or stop public publication when the read-only stage starts; settle the rule with the owner's lawyer consultation before the switch is turned on.
- **Apply elsewhere:**
  - None found (the only global write interceptor of the window).

#### [Minor] A04 Insecure Design — `packages/app/src/modules/pilot_register/services/lapse.ts:173`

- **What:** a command without a signed-in user is never refused, so the sessionless public flows (section applications, open event entries, invitation starts, rental requests) keep creating personal-data records in a club that is read-only or due for deletion (a deviation the PR records).
- **Why:** new applicants hand their (often children's) data to a club that cannot act on it and whose data may be deleted any day, without being told; the read-only promise ("nothing changes") does not hold for the club's own records.
- **Fix:** let the public routes of a restricted club answer a "club unavailable" state (the club-scope lookup they already run can carry the lapse stage), or record the gap as an accepted owner decision in the spec.
- **Apply elsewhere:**
  - `packages/app/src/modules/enrolment/api/public/[clubSlug]/sections/[sectionSlug]/applications/route.ts` — same pattern, different context — worth a look — public write into a lapsed club.
  - `packages/app/src/modules/open_events/api/public/[clubSlug]/events/[eventSlug]/entries/route.ts` — same pattern, different context — worth a look — public write into a lapsed club.

#### [Nit] A01 Broken Access Control — `packages/app/src/modules/pilot_register/lib/lapse.ts:177`

- **What:** the API allow-list of a lapsed user is the whole `/auth/` prefix of the platform (user, role and ACL routes as well as sign-in and session) and an unbounded `/foundation/profile` prefix (no trailing `/` boundary).
- **Why:** reads behind those prefixes stay open to a user the rule means to lock out (writes are still refused by the interceptor); the allow-list is wider than the "sign-in, session, own profile" the spec describes.
- **Fix:** list the exact sign-in, session, sign-out and profile paths, with a segment boundary on each prefix.
- **Apply elsewhere:**
  - None found

#### [Nit] Out of scope (not OWASP) — `packages/app/src/modules/pilot_register/commands/pilots.ts:697`

- **What:** a decision that clears a restricting lapse withdraws the club's offboarding notice, whether the lapse set it or the club administrator had given it before (the lapse step keeps a notice already given).
- **Why:** a club that had chosen to leave can lose its own notice and deletion date through an operator correction.
- **Fix:** record on the row whether the lapse set the notice and withdraw only that one.
- **Apply elsewhere:**
  - None found

#### [Info] A04 Insecure Design — `packages/app/src/modules/pilot_register/services/lapse-pages.ts:261`

- **What:** the page middleware fails open (an error keeps the page); the API guard and the interceptor fail closed (an error ends the request), so a server-rendered page that reads data without the API is the only exposure, and the lapse is a commercial rule, not a confidentiality boundary.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/pilot_register/commands/interceptors.ts:13`

- **What:** "read-only" holds only for writes that go through the command bus; a route that writes without a command (platform helpers, raw services) is not refused for the administrator. Scope is derived only from the session tenant (`restrictedClubOf`), the operator tenant is excluded, the switch parses `on` only, club jobs (`auth: null`) pass, and the daily lapse step runs `club_core.clubs.offboard` with `jobCommandContext` in the job's own club scope — the checks the 2026-11-27 report asked for hold.

#### [Info] A04 Insecure Design — `packages/app/src/app/api/[...slug]/route.ts:618`

- **What:** with the switch on, every authenticated API request runs one register lookup (and a grants resolve for lapsed clubs); a failure of that lookup answers 500 for every user of every club, so the operator switch is also an availability lever (already noted as info for #1028).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Scope from payload vs session | covered | `services/lapse.ts:140` reads the caller's `auth.tenantId` only; operator tenant excluded |
| Feature-flag bypass (switch off) | covered | `lapseGuardsActive` gates all three guards; DI registers the API guard only when on |
| Fail-open vs fail-closed | covered | interceptor and API guard throw (closed); page middleware open by design |
| Bypass via routes not covered | risk surfaced | sessionless public routes and non-command writes (`services/lapse.ts:173`) |
| Role-name guards | covered | `holdsClubAdmin` uses scope-contract grants |
| API key callers | covered | key without a user refused; key writes refused |
| Background jobs scope | covered | `commands/pilots.ts` `jobClub` requires a job context; offboard runs in the club scope |
| Allow-list breadth | risk surfaced | `lib/lapse.ts:177` |
| Data-subject rights during restriction | risk surfaced | `lib/lapse.ts:163` |
| Notification idempotency keys | covered | `lapseNoticeKey` includes the club organization id |
| Migration | covered | additive nullable columns and one index |

**Next steps — go deeper**

- **[recommended]** Audit the data-subject rights paths (consent withdrawal, departure, erasure, public publication) against the lapse stages with the owner's lawyer before `VEREINO_PILOT_LAPSE_RULE` is turned on — the switch turns two minor design gaps into live compliance issues.
- Audit every route that writes without the command bus (platform attachments, notifications, preferences) to know what "read-only" really covers.
- Add a cross-club isolation probe: a lapsed club A with the switch on leaves club B and the operator tenant fully writable.
- `om-auto-sec-report-pr pr:1068 --deep-scan` — sweep all sessionless write routes for a lapse-aware club-scope lookup.
- Audit the API catch-all local patches (#633, #738, #1027) together for ordering and failure modes.

### #1066 — test(enrolment): browser coverage of the confirmation, status and back-office application pages (#1034)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: browser tests for the public application confirmation and status pages (TEST-J03, TEST-J04) and a link cell for the participant name in the back-office applications table (`ApplicationsTable.tsx`).

#### [Info] A01 Broken Access Control — `packages/app/src/modules/enrolment/components/backend/ApplicationsTable.tsx:73`

- **What:** the new link points at the same back-office application page the row click already opened (`backendApplicationHref(id)`); the page and its API keep their own feature checks.
- **Why:** no new route or data; keyboard access only.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A07 Identification and Authentication Failures — `packages/app/.ai/qa/tests/enrolment/TEST-J04-status-link.spec.ts:1`

- **What:** the tests read confirmation and status tokens from the captured test e-mails at run time and assert the token pages in a browser; no token, password or real address is committed.
- **Why:** adds regression coverage for the token-in-path pages (their `no-referrer` and `no-store` headers are set in `next.config.ts`).
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Secrets or tokens in committed tests | covered | read from captured mail at run time |
| New endpoint or guard | not applicable | UI link only |
| XSS in the new cell | covered | React-rendered text |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1084` — the acceptance flow these pages lead to.
- Audit the public status page for what it shows after the application is accepted (no personal data of other family members).
- Extend TEST-J04 to assert the token pages' response headers, as TEST-IL04 does for the invitation page.

### #1071 — fix(foundation): audit entry for accounts created without the platform command (#1051)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 1 minor, 0 nit, 2 info; 0 withheld.
- Scope: `createInvitedUser` (`foundation/services/accounts.ts`) now writes an action-log entry in the same transaction as the direct ORM write of a platform user; `pilot_register init-operator-scope` names itself as the system actor (fix of #1051).

#### [Minor] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/pilot_register/services/operator-scope-init.ts:152`

- **What:** the fix covers only a newly created operator account; when `init-operator-scope` finds an existing user with the given address it grants the privileged operator role by a direct `UserRole` insert, and it creates or changes the operator role's ACL (`RoleAcl`, line 113 onward) the same way, both without an action-log entry.
- **Why:** a privilege grant on production (an existing account becoming the operator, which holds `pilot_register.*` across clubs) leaves no audit trace, the exact gap #1051 was filed for, through the second branch of the same command.
- **Fix:** write an action-log entry (system actor `system:cli:pilot_register init-operator-scope`, resource `auth.user`, snapshot with ids and role names) for the role grant and for the ACL create or change, in the same transaction, and extend TEST-PR04 to run the command against an existing user.
- **Apply elsewhere:**
  - `packages/app/src/modules/foundation/services/accounts.ts:153` — same pattern, different context — worth a look: the role rows are now covered by the new entry's snapshot; keep it that way if roles are ever added to an existing user there.

#### [Info] A09 Security Logging and Monitoring Failures — `packages/app/src/modules/foundation/services/accounts.ts:157`

- **What:** the new entry stores ids and role names only (no e-mail, password or token) and is written through `actionLogService.log(..., tem)` in the account's transaction; the pilot seed's caller gets the default system actor.
- **Why:** no account is created without its trace; no personal data is added to the log.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A09 Security Logging and Monitoring Failures — `packages/app/.ai/qa/tests/pilot_register/TEST-PR04-operator-changes.spec.ts:276`

- **What:** the test reads the entry by the unencrypted columns only, so the system actor in `context_json` is not asserted.
- **Why:** consistent with lesson `action-log-columns-encrypted-at-rest`; the actor is unverified by test.
- **Fix:** optionally read the entry through the audit API to assert the actor.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Sensitive action logged (account creation) | covered | `accounts.ts:157` |
| Sensitive action logged (privilege grant to existing user, ACL change) | risk surfaced | `operator-scope-init.ts:152` |
| Personal data / secrets in logs | covered | ids and role names only |
| Same-transaction audit (no write without trace) | covered | `tem` passed to the logger |
| Tenant scope of the audit row | covered | operator tenant and organization |

**Next steps — go deeper**

- **[recommended]** Audit every direct ORM write of `auth` entities (`User`, `UserRole`, `RoleAcl`) outside the platform commands for a matching action-log entry — the lesson `direct-platform-write-writes-its-audit-entry` names the rule but only one call site was fixed.
- `om-auto-sec-report-pr pr:1071 --deep-scan` — sweep CLI and seed helpers repository-wide for privilege writes without audit.
- Audit the pilot seed (`club_core seed-pilot` contributors) for role grants written without an audit entry.

### #1026 — feat(activities): SZSP copy view phase 4 — outline reminder for higher levels (#1023)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: the hourly SZSP deadline job gains an outline part (bronze and up): planned school sessions without an outline 27 h to 3 h before the start are reminded about once; `training` registers an optional DI resolver `trainingOutlinePresence` (ids in, ids out) that `activities` reads with `hasRegistration`; one migration column.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/training/services/outline-presence.ts:15`

- **What:** the cross-module resolver reads `Outline` rows filtered by the caller's tenant and organization and returns session ids only — no outline content crosses the module boundary; it is reached only from the club job's trusted scope, never from a request.

#### [Info] A03 Injection — `packages/app/src/modules/activities/services/szsp-outline-reminders.ts:218`

- **What:** the stamping update and the club advisory lock are parameterized and scoped by tenant and organization; the placeholder list is generated, not interpolated from data.

#### [Info] A04 Insecure Design — `packages/app/src/modules/activities/services/szsp-outline-reminders.ts:126`

- **What:** without `training` the outline part switches itself off (`hasRegistration`), and a failure of this part is counted and reported without stopping the lock part (`szsp-deadline-reminders.ts`); the digests carry team names and times only, no child data.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Cross-module data access | covered | optional DI, ids only, `outline-presence.ts:15` |
| Reminder job scope | covered | same `clubJobWorker` job as #1025 |
| Raw SQL | covered | `szsp-outline-reminders.ts:218` |
| Dispatch dedupe key | covered | `szsp-outline:{personId}:{hash}` within the club scope |
| Personal data in notifications | covered | team name, start, deadline; React-rendered e-mail |
| Concurrency | covered | advisory lock + re-read in one transaction |

**Next steps — go deeper**

- **[recommended]** `om-auto-sec-report-pr pr:1025` — the lock part of the same job and the copy view's children data carry the larger surface.
- Audit the recipients of the "coordinator" perspective link: a coordinator who lost the section grant between queue and send gets a link that must answer 404.
- Audit every optional DI resolver consumed by another module (`hasRegistration` pattern) for scope taken from the caller rather than the container.

### #1070 — fix(club_core): seed-pilot refuses a shell without an environment marker (#1050)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 2 info; 0 withheld.
- Scope: `club_core seed-pilot` now runs only on an explicit positive marker (a deployed-host variable that says `staging`, or `OM_INTEGRATION_TEST` on with no deployed-host variable); a shell with no marker is refused (fix of #1050).

#### [Nit] A04 Insecure Design — `packages/app/src/modules/club_core/lib/pilot-seed/environment.ts:25`

- **What:** the allow-list reads only the shell's own environment, so the marker is self-declared: a developer shell with `OM_INTEGRATION_TEST` on and a database URL that points at a production database passes the guard.
- **Why:** the guard stops the accidental "no variables set" case (#1050) but not an operator who copied a production connection string into a local shell; the seed then writes test persons and accounts into a real club's scope.
- **Fix:** add a target-side check before any write, e.g. refuse when the database holds a club the pilot register counts as production, or compare an instance-environment value stored in the database with the shell's marker.
- **Apply elsewhere:**
  - `packages/app/src/modules/payments/services/test-gateway.ts` — same pattern, different context — worth a look: a test-only capability switched on by `OM_INTEGRATION_TEST` alone (the boot check refuses it on deployed hosts, not on a local shell).

#### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/cli.ts:150`

- **What:** the refusal prints the variable name and the value it saw; the values are environment labels, not secrets.
- **Why:** no secret leaves the shell; the message helps the operator.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A04 Insecure Design — `packages/app/src/modules/club_core/lib/pilot-seed/environment.ts:27`

- **What:** every deployed-host variable that is set must say `staging` ("any set variable that disagrees wins"), with no override flag; the fix of #1050 is complete for the reported case.
- **Why:** fail-closed allow-list; covered by unit tests and TEST-PL02.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Fail-closed environment guard | covered | allow-list, refuses "nothing set" |
| Target identity (shell vs database) | risk surfaced | `environment.ts:25` (nit) |
| Feature-flag / test-switch bypass | covered | boot check refuses `OM_INTEGRATION_TEST` on deployed hosts |
| Secrets in logs | covered | only environment labels printed |
| Tenant scope of seed writes | not applicable | unchanged by this PR |

**Next steps — go deeper**

- **[recommended]** Audit every shell-only destructive or seeding command (`seed-pilot`, `delete-club`, `restore-club`, key-store commands) for a database-side environment check, not only shell variables — one shared guard would close the copied-connection-string case.
- `om-auto-sec-report-pr pr:1070 --deep-scan` — sweep the repository for other test-only switches keyed only on `OM_INTEGRATION_TEST`.
- Audit `packages/app/scripts/vereino-boot-env.mjs` — confirm every test-only switch the app honours is refused on a deployed host.

### #1046 — fix(deps): clear in-range dependency advisories (December audit)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 3 info; 0 withheld.
- Scope: `yarn.lock` only — `engine.io` 6.6.13, `socket.io-adapter` 2.5.9, `ws` 8.23.0, `websocket-driver` 0.8.1 (+ `websocket-extensions` 0.3.0), `glob` 13.0.7, `tar` 7.5.24; run log. Fixes #1033.
- Top OWASP categories: A06 (reduced). Deep vectors surfaced: none new.
- Recommended next run: re-run `yarn npm audit --all --recursive` against the `CONTRIBUTING.md` register.

- **Info:** Every bump stays within the declared ranges and inside the 5-day age gate's allowed window; no `resolutions` override added, so no Ask First item was bypassed. At the tip the lockfile holds the versions listed.
- **Info:** The same set of bumps also appears in #1095 (fix of #1062), which adds the advisory register; one landed on top of the other without conflict.
- **Info:** Remaining advisories at the time (`cross-spawn` fixed later by #1145; `tar`, `minimatch`, `glob`, `uuid`) are tracked in #1040–#1044 and the register; `tar` is reached only through `node-gyp` at install time (no Vereino code imports it; checked).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Lockfile pinning | covered | checksums present |
| Release-age gate respected | covered | no `--no-time-gate` |
| Behaviour change in a 0.x bump (`websocket-driver`) | covered | only legacy draft protocols disabled; sole consumer is a hybi client |
| Remaining known-vulnerable components | covered | tracked in #1040–#1044 |
| all other vectors | not applicable | lockfile only |

**Next steps — go deeper**

- **[recommended]** Re-run `yarn npm audit --all --recursive` and reconcile it with the `CONTRIBUTING.md` register.
- `om-auto-sec-report-pr pr:1095` — the register and accepted risks.
- Follow #1041 (`tar` 8 via `node-gyp`) — the largest remaining advisory count.

### #1045 — docs(specs): spec close-out VI — tick built criteria since 27 November, link every gap (#1030)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: docs and link fixes only — acceptance criteria ticked with PR and test evidence across 15 specs, one changelog file per spec, two specs moved to `implemented/`, and moved-spec paths updated in comments of `scripts/merge-train-*.mjs`, `SDLC.md`, `BACKWARD_COMPATIBILITY.md` and the `om-open-pr` skill override.

#### [Info] A01 Broken Access Control — `.ai/specs/2026-11-22-vereino-many-clubs-one-instance.md:524`

- **What:** design intent: the security-relevant criteria ticked in this close-out (two clubs as two tenants, AC-M01; enrolment and lifts cross-club isolation, AC-J12 and LF-AC-13; invitation link scope, IL-AC-03; key rotation, AC-K05 with the production record left as an owner exit gate) each cite a merged PR and a named integration test, and open items are linked to issues rather than ticked.
- **Why:** the ticks are traceable to evidence; none claims an unbuilt security control.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A08 Software and Data Integrity Failures — `scripts/merge-train-plan.mjs:80`

- **What:** the merge-train script changes are comment-only path updates; no logic, label, status or permission handling of the train changed, and the skill override edit is a path update.
- **Why:** no change to the delivery chain's integrity controls.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Spec ticks a security control that is not built | covered | evidence cited per tick |
| CI / merge-train logic change | not applicable | comments only |
| Agent instruction change (skill override) | covered | path update only |
| Secrets or host names in docs | covered | none added |

**Next steps — go deeper**

- **[recommended]** Audit `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md:393` — AC-K05 is ticked while the first production rotation record is still an owner exit gate; confirm the gate is tracked so the tick is not read as production evidence.
- `om-auto-sec-report-pr spec:.ai/specs/2026-11-22-vereino-many-clubs-one-instance.md` — the isolation criteria it ticks underpin every cross-club claim.
- Audit the spec close-out process for a rule that a security criterion is ticked only with a passing integration test, not a PR link alone.

### #1025 — feat(activities): SZSP copy view phase 3 — attendance in SZSP terms, copied mark, lock reminders (#1022)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 1 nit, 3 info; 0 withheld.
- Scope: SZSP copy view phase 3 — players of each school session in SZSP's order and terms, the coordinator's or administrator's attendance override (`PUT /api/activities/szsp/attendance-override`), the "copied to SZSP" mark, the hourly lock-reminder club job with a shell twin, a migration and isolation-inventory probes.

#### [Nit] A04 Insecure Design — `packages/app/src/modules/activities/cli.ts:246`

- **What:** `activities szsp-deadline-reminders --now <instant>` accepts any instant, so a run with a future instant sends the lock reminders early and stamps `szsp_lock_reminded_at`, which suppresses the real reminder.
- **Why:** an operator slip silences the reminder that protects the club's SZSP attendance lock; shell-only, so no remote caller.
- **Fix:** refuse a `--now` later than the real clock outside the integration runner, or make it imply `--dry-run`.
- **Apply elsewhere:**
  - `packages/app/src/modules/activities/cli.ts:272` — same pattern, different context — worth a look — `release-picture-files --now` (#1078).

#### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/commands/szsp.ts:291`

- **What:** the override needs `activities.coach` on the route, `activities.reports.view` in the command and a coordinator or administrator grant on the session (404 otherwise), carries an optimistic lock, is undoable and audit-logged; a coach with `view_own` only is refused 403.

#### [Info] A01 Broken Access Control — `packages/app/src/modules/activities/services/szsp-view.ts:262`

- **What:** the view lists children's names and their SZSP attendance status (present, excused, absent) per session — the same set as the CSV attendance export, no birth dates, no reasons — only to the team's coaches, the section's coordinators and the administrators (`authorizeReportTeam`); club B ids answer 404 and are probed in the isolation inventory.

#### [Info] A03 Injection — `packages/app/src/modules/activities/services/szsp-deadline-reminders.ts:248`

- **What:** the raw stamping update and the advisory lock are parameterized and filtered by tenant and organization; the job runs in the trusted club-job scope and the digests carry team names, dates and counts only (React-rendered e-mail, escaped).

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Children's data exposure in the copy view | covered | `services/szsp-view.ts:262`, staff grants only |
| Coach vs coordinator feature gate on override | covered | `commands/szsp.ts:291` (`assertReportsView` + grant) |
| Cross-club ids | covered | `isolation/inventory/activities.json` entries for the new route |
| Raw SQL | covered | `commands/szsp.ts` `MARK_UPDATES`, `szsp-deadline-reminders.ts:248` |
| Reminder job scope | covered | `workers/szsp-deadline-reminders.ts` via `clubJobWorker` |
| Dispatch dedupe key collision | covered | `szsp-lock:{personId}:{hash}` checked within the club scope |
| Concurrency (double reminder) | covered | club advisory lock + re-read in one transaction |
| Operator CLI clock override | risk surfaced | `cli.ts:246` |
| Audit of the override | covered | `buildLog` with before/after |

**Next steps — go deeper**

- **[recommended]** Audit all `--now` options of the `activities` and `pilot_register` shell commands for production guards — the same operator-slip pattern appears in several job twins.
- `om-auto-sec-report-pr pr:1026` — the outline part of the same hourly job reads `training` through optional DI.
- Audit the SZSP view's undo of the override after a coordinator loses the grant (replay re-checks the grant; confirm with a test).
- Add an isolation probe for the "copied" mark of a club B session id.

### #1047 — docs(qa): manual QA scenarios for everything merged since 27 November (#1031)
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: docs only — a manual QA scenario report (markdown and HTML) for the merges of 27 November to 2 December, plus its run log.

#### [Info] A05 Security Misconfiguration — `.ai/qa/scenarios/qa-scenarios-2026-12-02.md:26`

- **What:** the scenarios name pilot test accounts only at the reserved `.example` domain and give no password, code, token or deployment host; sign-in steps say "code from e-mail" without quoting one.
- **Why:** nothing usable to sign in is disclosed in the public repository.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

#### [Info] A04 Insecure Design — `.ai/qa/scenarios/qa-scenarios-2026-12-02.md:444`

- **What:** the scenarios include security checks for testers (staff with Google linked can sign in only with Google, per-club encryption key deletion fails closed, pilot seed refused outside staging, cross-scope invitation links), which gives the window's riskiest flows a human pass.
- **Why:** positive coverage; no finding.
- **Fix:** none needed.
- **Apply elsewhere:** None found.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Credentials or tokens in QA docs | covered | none |
| Host names in QA docs | covered | none |
| HTML mirror with active content | covered | static report |

**Next steps — go deeper**

- **[recommended]** Add the #1053 and #1054 fixes (reused-person invitation, revoked-link setup) to the next QA scenarios report, including the guardian-reuse case without a confirmation.
- Audit `.ai/qa/scenarios/*.html` for external resources or scripts.
- `om-auto-sec-report-pr pr:1084` — the acceptance flow the next scenarios should cover.

### #1106 — fix(ci): batch max age from MERGE_TRAIN_BATCH_MAX_AGE_MINUTES
<!-- sec-unit-status: complete -->
<!-- sec-unit-withheld: 0 - -->

- Findings: 0 blocker, 0 major, 0 minor, 0 nit, 2 info; 0 withheld.
- Scope: the merge train reads a repository variable for the batch head's maximum wait (30–1440 minutes, default 90); unit tests and docs. Workflow findings are judged from repository files only.
- Top OWASP categories: none. Deep vectors surfaced: none.
- Recommended next run: re-review `merge-train.yml`'s `pull_request_target` trigger as a whole.

- **Info:** The value comes from `vars.*` (admin-set), is bounded and falls back to the default on anything invalid (`parseBatchMaxAge`); it cannot be set from a pull request.
- **Info:** The workflow keeps `pull_request_target` with `MERGE_TRAIN_TOKEN` and, per its header, runs `main`'s scripts without checking out PR code; this PR does not change that.

**Deep vectors — what was checked**

| Vector | Outcome | Location or note |
|---|---|---|
| Untrusted input into the train | covered | repository variable, bounded |
| `pull_request_target` with PR code | covered | no PR checkout (unchanged) |
| Merge integrity | covered | verdict logic unchanged; only the stale threshold moves |
| all other vectors | not applicable | CI tooling only |

**Next steps — go deeper**

- **[recommended]** Review `.github/workflows/merge-train.yml` end to end (token scope of `MERGE_TRAIN_TOKEN`, every field of PR metadata that reaches `run:`) — its `pull_request_target` trigger is the highest-risk CI surface.
- `om-auto-sec-report-pr pr:1101` — the release side of the same pipeline.
- Check that the verdict status cannot be set by anything but the train's token (`AGENTS.md` forbids agents; the rule is not enforced by settings).

## Limits

- Findings are aggregated from per-unit heuristic analysis by seven parallel analysts; confirm before acting. The coordinator re-checked the major finding against the code at `fe029a07`.
- Apply-elsewhere and next-step pointers are suggestions, not verified vulnerabilities.
- Workflow, runner, hosting and GitHub settings findings are judged from repository files only.
- A large window can hide per-unit context; re-run `om-auto-sec-report-pr` on any unit that looks surprising.

## Appendix — queue

Every analysed unit of the window with the exact invocation that ran, grouped by merge date (UTC), newest first.

### 2026-12-06

- `om-auto-sec-report-pr pr:1206 --base main --slug pr-1206` — [#1206](https://github.com/wladku/Vereino/pull/1206) feat(ops): Android package and release flow for Google Play (#1193) — complete, withheld 0
- `om-auto-sec-report-pr pr:1204 --base main --slug pr-1204` — [#1204](https://github.com/wladku/Vereino/pull/1204) fix(ops): a platform stop ends the start script with 0, not a crash — complete, withheld 0
- `om-auto-sec-report-pr pr:1205 --base main --slug pr-1205` — [#1205](https://github.com/wladku/Vereino/pull/1205) docs(specs): record owner decisions Q-GP06, Q-GP07, Q-GP09 (#1193) — complete, withheld 0
- `om-auto-sec-report-pr pr:1200 --base main --slug pr-1200` — [#1200](https://github.com/wladku/Vereino/pull/1200) feat(open_events): start list, check-in and final standings (#1114) — complete, withheld 0
- `om-auto-sec-report-pr pr:1201 --base main --slug pr-1201` — [#1201](https://github.com/wladku/Vereino/pull/1201) docs(ops): phase E4 exit gate on staging and first restore drill (#855) — complete, withheld 0
- `om-auto-sec-report-pr pr:1199 --base main --slug pr-1199` — [#1199](https://github.com/wladku/Vereino/pull/1199) fix(foundation): the sign-in code e-mail names the club it is for (#1195) — complete, withheld 0
- `om-auto-sec-report-pr pr:1198 --base main --slug pr-1198` — [#1198](https://github.com/wladku/Vereino/pull/1198) feat(club_core): store requirements in the web app for Google Play (#1191) — complete, withheld 0
- `om-auto-sec-report-pr pr:1196 --base main --slug pr-1196` — [#1196](https://github.com/wladku/Vereino/pull/1196) fix(i18n): apply the owner's Polish wording review (#603) — complete, withheld 0
- `om-auto-sec-report-pr pr:1189 --base main --slug pr-1189` — [#1189](https://github.com/wladku/Vereino/pull/1189) docs(i18n): Polish wording review sheet for the owner (#603) — complete, withheld 0
- `om-auto-sec-report-pr pr:1197 --base main --slug pr-1197` — [#1197](https://github.com/wladku/Vereino/pull/1197) docs(compliance): record the staging default account check for V6.3.2 (#747) — complete, withheld 0
- `om-auto-sec-report-pr pr:1190 --base main --slug pr-1190` — [#1190](https://github.com/wladku/Vereino/pull/1190) fix(people): narrow who may take an invitation link to guardians fully in reach — complete, withheld 0
- `om-auto-sec-report-pr pr:1188 --base main --slug pr-1188` — [#1188](https://github.com/wladku/Vereino/pull/1188) fix(ci): runner-side job guard and a fresh slot for every self-hosted job — complete, withheld 0

### 2026-12-05

- `om-auto-sec-report-pr pr:1187 --base main --slug pr-1187` — [#1187](https://github.com/wladku/Vereino/pull/1187) feat(account_links): club switcher in the admin panel for staff linked to several clubs (#1148) — complete, withheld 0
- `om-auto-sec-report-pr pr:1151 --base main --slug pr-1151` — [#1151](https://github.com/wladku/Vereino/pull/1151) feat(open_events): entry fees as payments charges, cash and transfer recorded by the organiser (#1113) — complete, withheld 0
- `om-auto-sec-report-pr pr:1122 --base main --slug pr-1122` — [#1122](https://github.com/wladku/Vereino/pull/1122) docs(specs): Vereino on Google Play as a packaged Android app (D-055, #1119) — complete, withheld 0
- `om-auto-sec-report-pr pr:1186 --base main --slug pr-1186` — [#1186](https://github.com/wladku/Vereino/pull/1186) feat(ops): dockerfiles:check flags a COPY without a mode into a non-root stage (#1184) — complete, withheld 0
- `om-auto-sec-report-pr pr:1185 --base main --slug pr-1185` — [#1185](https://github.com/wladku/Vereino/pull/1185) fix(account_links): end sessions at once when a merge raises the strictest role (#1183) — complete, withheld 0
- `om-auto-sec-report-pr pr:1182 --base main --slug pr-1182` — [#1182](https://github.com/wladku/Vereino/pull/1182) feat(duties): show Duties in the member bar's More menu only while duties are on (#1181) — complete, withheld 0
- `om-auto-sec-report-pr pr:1169 --base main --slug pr-1169` — [#1169](https://github.com/wladku/Vereino/pull/1169) feat(account_links): merge an existing second account, and unlink (#1142) — complete, withheld 0
- `om-auto-sec-report-pr pr:1180 --base main --slug pr-1180` — [#1180](https://github.com/wladku/Vereino/pull/1180) fix(duties): merge-review follow-ups of phase 3 and phase 5 (#1174) — complete, withheld 0
- `om-auto-sec-report-pr pr:1179 --base main --slug pr-1179` — [#1179](https://github.com/wladku/Vereino/pull/1179) feat(duties): assignments with acceptance and the fairness view (#1129) — complete, withheld 0
- `om-auto-sec-report-pr pr:1167 --base main --slug pr-1167` — [#1167](https://github.com/wladku/Vereino/pull/1167) feat(account_links): one password kept in sync and social sign-in across linked clubs (#1140) — complete, withheld 0
- `om-auto-sec-report-pr pr:1178 --base main --slug pr-1178` — [#1178](https://github.com/wladku/Vereino/pull/1178) fix(foundation): narrow the second-factor session inside the verify transaction (#1177) — complete, withheld 0
- `om-auto-sec-report-pr pr:1175 --base main --slug pr-1175` — [#1175](https://github.com/wladku/Vereino/pull/1175) fix(web_push): panel push page review nits from #1166 (#1171) — complete, withheld 0
- `om-auto-sec-report-pr pr:1176 --base main --slug pr-1176` — [#1176](https://github.com/wladku/Vereino/pull/1176) fix(web_push): panel sign-out removes this browser's push subscription (#1170) — complete, withheld 0
- `om-auto-sec-report-pr pr:1165 --base main --slug pr-1165` — [#1165](https://github.com/wladku/Vereino/pull/1165) feat(duties): swap requests, reminders, unfilled view and help requests (#1128) — complete, withheld 0
- `om-auto-sec-report-pr pr:1166 --base main --slug pr-1166` — [#1166](https://github.com/wladku/Vereino/pull/1166) feat(web_push): reminder pushes and the panel push page (phase 3, #1125) — complete, withheld 0
- `om-auto-sec-report-pr pr:1173 --base main --slug pr-1173` — [#1173](https://github.com/wladku/Vereino/pull/1173) feat(duties): open slots on a club event as a whole in Looking for volunteers (#1164) — complete, withheld 0
- `om-auto-sec-report-pr pr:1172 --base main --slug pr-1172` — [#1172](https://github.com/wladku/Vereino/pull/1172) feat(foundation): club names in linked people's notification titles (#1143) — complete, withheld 0

### 2026-12-04

- `om-auto-sec-report-pr pr:1168 --base main --slug pr-1168` — [#1168](https://github.com/wladku/Vereino/pull/1168) feat(account_links): All clubs — combined agenda and what needs action (#1141) — complete, withheld 0
- `om-auto-sec-report-pr pr:1163 --base main --slug pr-1163` — [#1163](https://github.com/wladku/Vereino/pull/1163) feat(duties): duty slots on a club event as a whole (phase 5, #1130) — complete, withheld 0
- `om-auto-sec-report-pr pr:1160 --base main --slug pr-1160` — [#1160](https://github.com/wladku/Vereino/pull/1160) fix(web_push): phase 1 review follow-ups (#1136) — complete, withheld 0
- `om-auto-sec-report-pr pr:1146 --base main --slug pr-1146` — [#1146](https://github.com/wladku/Vereino/pull/1146) feat(account_links): link a second club by its invitation and switch clubs (#1139) — complete, withheld 1
- `om-auto-sec-report-pr pr:1161 --base main --slug pr-1161` — [#1161](https://github.com/wladku/Vereino/pull/1161) feat(foundation): say why a role change ended the session; club name in the member header (#1152) — complete, withheld 0
- `om-auto-sec-report-pr pr:1158 --base main --slug pr-1158` — [#1158](https://github.com/wladku/Vereino/pull/1158) fix(ops): give the Vault image's copied files an explicit mode (#1110) — complete, withheld 0
- `om-auto-sec-report-pr pr:1138 --base main --slug pr-1138` — [#1138](https://github.com/wladku/Vereino/pull/1138) feat(duties): duty templates, /club/duties and the Today tile (#1127) — complete, withheld 0
- `om-auto-sec-report-pr pr:1154 --base main --slug pr-1154` — [#1154](https://github.com/wladku/Vereino/pull/1154) feat(people): theme choice (system, light, dark) in the member profile (#1153) — complete, withheld 0
- `om-auto-sec-report-pr pr:1144 --base main --slug pr-1144` — [#1144](https://github.com/wladku/Vereino/pull/1144) docs(backlog): file the guardian account phase stories E39-S02…S06 (#1082) — complete, withheld 0
- `om-auto-sec-report-pr pr:1159 --base main --slug pr-1159` — [#1159](https://github.com/wladku/Vereino/pull/1159) fix(open_events): duplicate-submit race, trusted subscriber scope, list paging in SQL (#1133) — complete, withheld 0
- `om-auto-sec-report-pr pr:1137 --base main --slug pr-1137` — [#1137](https://github.com/wladku/Vereino/pull/1137) feat(web_push): push messages, attendance requests and lifts; per-person cap and Today card (phase 2, #1124) — complete, withheld 0
- `om-auto-sec-report-pr pr:1135 --base main --slug pr-1135` — [#1135](https://github.com/wladku/Vereino/pull/1135) feat(duties): volunteer duties phase 1 — switch, slots, one-tap sign-up and withdrawal (#1126) — complete, withheld 0
- `om-auto-sec-report-pr pr:1157 --base main --slug pr-1157` — [#1157](https://github.com/wladku/Vereino/pull/1157) fix(ci): refresh the integration shard duration plan (#1156) — complete, withheld 0
- `om-auto-sec-report-pr pr:1155 --base main --slug pr-1155` — [#1155](https://github.com/wladku/Vereino/pull/1155) fix(ci): integration shard timeout 90 minutes — complete, withheld 0
- `om-auto-sec-report-pr pr:1145 --base main --slug pr-1145` — [#1145](https://github.com/wladku/Vereino/pull/1145) chore(deps): update dependency cross-spawn to v7.1.0 [security] — complete, withheld 0
- `om-auto-sec-report-pr pr:1132 --base main --slug pr-1132` — [#1132](https://github.com/wladku/Vereino/pull/1132) docs(backlog): file the web push phase stories E38-S02…S04 (#1081) — complete, withheld 0
- `om-auto-sec-report-pr pr:1131 --base main --slug pr-1131` — [#1131](https://github.com/wladku/Vereino/pull/1131) docs(backlog): file the volunteer duty phase stories E36-S02…S06 (#1079) — complete, withheld 0
- `om-auto-sec-report-pr pr:1150 --base main --slug pr-1150` — [#1150](https://github.com/wladku/Vereino/pull/1150) fix(foundation): keyboard reaches the password before the Google button on /login — complete, withheld 0
- `om-auto-sec-report-pr pr:1134 --base main --slug pr-1134` — [#1134](https://github.com/wladku/Vereino/pull/1134) feat(web_push): push subscriptions, preferences, delivery and session changes (phase 1, #1123) — complete, withheld 0
- `om-auto-sec-report-pr pr:1149 --base main --slug pr-1149` — [#1149](https://github.com/wladku/Vereino/pull/1149) feat(payments): the club enters its own Stripe keys on Finance › Online payment (#1147) — complete, withheld 0
- `om-auto-sec-report-pr pr:1115 --base main --slug pr-1115` — [#1115](https://github.com/wladku/Vereino/pull/1115) docs(backlog): file the open tournaments phase stories E37-S02…S05 (#1080) — complete, withheld 0
- `om-auto-sec-report-pr pr:1109 --base main --slug pr-1109` — [#1109](https://github.com/wladku/Vereino/pull/1109) feat(activities): SZSP event type and subtype on the series create form (#1108) — complete, withheld 0

### 2026-12-03

- `om-auto-sec-report-pr pr:1121 --base main --slug pr-1121` — [#1121](https://github.com/wladku/Vereino/pull/1121) feat(open_events): public sign-up with e-mail confirmation and the organiser's inbox (#1112) — complete, withheld 0
- `om-auto-sec-report-pr pr:1117 --base main --slug pr-1117` — [#1117](https://github.com/wladku/Vereino/pull/1117) docs(decisions): D-055 Vereino on Google Play as a packaged Android app, no App Store (confirmed) — complete, withheld 0
- `om-auto-sec-report-pr pr:1120 --base main --slug pr-1120` — [#1120](https://github.com/wladku/Vereino/pull/1120) fix(build): no secret mount in the Dockerfile, so Railway builds staging again — complete, withheld 0
- `om-auto-sec-report-pr pr:1090 --base main --slug pr-1090` — [#1090](https://github.com/wladku/Vereino/pull/1090) docs(specs): drop Google activation from the invitation link, spec implemented (#1036) — complete, withheld 0
- `om-auto-sec-report-pr pr:1067 --base main --slug pr-1067` — [#1067](https://github.com/wladku/Vereino/pull/1067) test(lifts): light/dark axe scans for the Today tile, consent switch and club switch (#1035) — complete, withheld 0
- `om-auto-sec-report-pr pr:1116 --base main --slug pr-1116` — [#1116](https://github.com/wladku/Vereino/pull/1116) feat(open_events): open event set-up, categories and the public sign-up block (#1111) — complete, withheld 0
- `om-auto-sec-report-pr pr:1103 --base main --slug pr-1103` — [#1103](https://github.com/wladku/Vereino/pull/1103) docs(specs): one guardian account across several clubs (D-054, #1082) — complete, withheld 0
- `om-auto-sec-report-pr pr:1107 --base main --slug pr-1107` — [#1107](https://github.com/wladku/Vereino/pull/1107) feat(ops): alert on a sealed Vault on the VPS (#1089) — complete, withheld 0
- `om-auto-sec-report-pr pr:1105 --base main --slug pr-1105` — [#1105](https://github.com/wladku/Vereino/pull/1105) docs(ci): size cezar-ws runners at 12 slots from the queue measurement (#1039) — complete, withheld 0
- `om-auto-sec-report-pr pr:1104 --base main --slug pr-1104` — [#1104](https://github.com/wladku/Vereino/pull/1104) fix(foundation): cap wrong second-factor codes at 10 per account per 24 hours (#1055) — complete, withheld 0
- `om-auto-sec-report-pr pr:1102 --base main --slug pr-1102` — [#1102](https://github.com/wladku/Vereino/pull/1102) docs(specs): push notifications in the installed web app (E38-S01, D-053) — complete, withheld 0
- `om-auto-sec-report-pr pr:1100 --base main --slug pr-1100` — [#1100](https://github.com/wladku/Vereino/pull/1100) docs(specs): volunteer duty sign-up spec and D-051 (#1079) — complete, withheld 0
- `om-auto-sec-report-pr pr:1086 --base main --slug pr-1086` — [#1086](https://github.com/wladku/Vereino/pull/1086) fix(ops): vereino-deploy pins the attestation's source ref to main (#1058) — complete, withheld 0
- `om-auto-sec-report-pr pr:1101 --base main --slug pr-1101` — [#1101](https://github.com/wladku/Vereino/pull/1101) fix(ci): only the owner creates v* release tags; release-please stops tagging (#1057) — complete, withheld 0
- `om-auto-sec-report-pr pr:1099 --base main --slug pr-1099` — [#1099](https://github.com/wladku/Vereino/pull/1099) docs(specs): open tournaments and camps with external sign-up (D-052, #1080) — complete, withheld 0
- `om-auto-sec-report-pr pr:1098 --base main --slug pr-1098` — [#1098](https://github.com/wladku/Vereino/pull/1098) test(foundation): cross-club probes for the platform translations routes (#1061) — complete, withheld 0
- `om-auto-sec-report-pr pr:1073 --base main --slug pr-1073` — [#1073](https://github.com/wladku/Vereino/pull/1073) fix(people): revoking an invitation link ends the password setup started from it (#1054) — complete, withheld 0
- `om-auto-sec-report-pr pr:1084 --base main --slug pr-1084` — [#1084](https://github.com/wladku/Vereino/pull/1084) fix(enrolment): invite a reused person only at the stored address and confirm a new guardian (#1053) — complete, withheld 0
- `om-auto-sec-report-pr pr:1096 --base main --slug pr-1096` — [#1096](https://github.com/wladku/Vereino/pull/1096) docs(ops): record manual Vault unseal at boot on the VPS (#1063) — complete, withheld 0
- `om-auto-sec-report-pr pr:1095 --base main --slug pr-1095` — [#1095](https://github.com/wladku/Vereino/pull/1095) fix(deps): triage yarn npm audit advisories (#1062) — complete, withheld 0
- `om-auto-sec-report-pr pr:1094 --base main --slug pr-1094` — [#1094](https://github.com/wladku/Vereino/pull/1094) fix(people): no-referrer and no-store headers on the invitation link page (#1064) — complete, withheld 0
- `om-auto-sec-report-pr pr:1087 --base main --slug pr-1087` — [#1087](https://github.com/wladku/Vereino/pull/1087) fix(club_core): cache the public slug lookup of the web app routes (#1060) — complete, withheld 0
- `om-auto-sec-report-pr pr:1085 --base main --slug pr-1085` — [#1085](https://github.com/wladku/Vereino/pull/1085) fix(setup): keep OM_TEST_MODE off in .env.example (#1059) — complete, withheld 0
- `om-auto-sec-report-pr pr:1083 --base main --slug pr-1083` — [#1083](https://github.com/wladku/Vereino/pull/1083) docs(club_core): privacy notice states the medical certificate validity date (#1069) — complete, withheld 0
- `om-auto-sec-report-pr pr:1078 --base main --slug pr-1078` — [#1078](https://github.com/wladku/Vereino/pull/1078) fix(activities): retry releasing event picture files after a failed release (#1052) — complete, withheld 0
- `om-auto-sec-report-pr pr:1072 --base main --slug pr-1072` — [#1072](https://github.com/wladku/Vereino/pull/1072) fix(build)!: pass ENTERPRISE_TOKEN as a BuildKit secret, pin the overlay by SHA (#1056) — complete, withheld 0
- `om-auto-sec-report-pr pr:1029 --base main --slug pr-1029` — [#1029](https://github.com/wladku/Vereino/pull/1029) feat(activities): SZSP event type and subtype, club dictionary, rejection warnings (#1021) — complete, withheld 0
- `om-auto-sec-report-pr pr:1068 --base main --slug pr-1068` — [#1068](https://github.com/wladku/Vereino/pull/1068) feat(pilot_register): lapse rule behind an operator switch (#1027) — complete, withheld 0
- `om-auto-sec-report-pr pr:1066 --base main --slug pr-1066` — [#1066](https://github.com/wladku/Vereino/pull/1066) test(enrolment): browser coverage of the confirmation, status and back-office application pages (#1034) — complete, withheld 0
- `om-auto-sec-report-pr pr:1071 --base main --slug pr-1071` — [#1071](https://github.com/wladku/Vereino/pull/1071) fix(foundation): audit entry for accounts created without the platform command (#1051) — complete, withheld 0
- `om-auto-sec-report-pr pr:1026 --base main --slug pr-1026` — [#1026](https://github.com/wladku/Vereino/pull/1026) feat(activities): SZSP copy view phase 4 — outline reminder for higher levels (#1023) — complete, withheld 0
- `om-auto-sec-report-pr pr:1070 --base main --slug pr-1070` — [#1070](https://github.com/wladku/Vereino/pull/1070) fix(club_core): seed-pilot refuses a shell without an environment marker (#1050) — complete, withheld 0
- `om-auto-sec-report-pr pr:1046 --base main --slug pr-1046` — [#1046](https://github.com/wladku/Vereino/pull/1046) fix(deps): clear in-range dependency advisories (December audit) — complete, withheld 0

### 2026-12-02

- `om-auto-sec-report-pr pr:1045 --base main --slug pr-1045` — [#1045](https://github.com/wladku/Vereino/pull/1045) docs(specs): spec close-out VI — tick built criteria since 27 November, link every gap (#1030) — complete, withheld 0
- `om-auto-sec-report-pr pr:1025 --base main --slug pr-1025` — [#1025](https://github.com/wladku/Vereino/pull/1025) feat(activities): SZSP copy view phase 3 — attendance in SZSP terms, copied mark, lock reminders (#1022) — complete, withheld 0
- `om-auto-sec-report-pr pr:1047 --base main --slug pr-1047` — [#1047](https://github.com/wladku/Vereino/pull/1047) docs(qa): manual QA scenarios for everything merged since 27 November (#1031) — complete, withheld 0
- `om-auto-sec-report-pr pr:1106 --base main --slug pr-1106` — [#1106](https://github.com/wladku/Vereino/pull/1106) fix(ci): batch max age from MERGE_TRAIN_BATCH_MAX_AGE_MINUTES — complete, withheld 0

### Excluded

- #1065 — the previous security report.
- #931, #932, #933, #952, #1088, #1091, #1092, #1093, #1162, #1202 — run logs only.
