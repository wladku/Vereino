# Run: PR #1169 — re-merge of main after #1167 (2026-12-05)

- **Goal and trigger:** cezar `vereino-pr` run (om-auto-fix-pr) — PR #1169 (issue #1142, guardian account spec phase 4: merge and unlink) conflicted with `main` again after #1167 (phase 2, password sync and social sign-in, #1140) merged.
- **Branch:** `feat/issue-1142-merge-and-unlink-accounts`, worked on a detached HEAD at its origin tip `2fe63528`, pushed with `git push origin HEAD:feat/issue-1142-merge-and-unlink-accounts`; no force-push, history kept.

## Steps

1. Duplicate guard: no other queued/running run for #1169/#1142.
2. `git merge --no-ff origin/main`: seven conflicts.
   - `AGENTS.md` (DD-GA03 caller list): main's text with this PR's phase 4 callers added (`merges/requests`, `memberships/{id}`, the merge and unlink commands, the handoff lookup's `merges/requests`, the `POST merges` club address).
   - `api/me/route.ts`, `components/club/account-links-client.ts`, `services/links.ts`: `LinkedClub` carries both `updatedAt` (this PR, unlink version) and `passwordSynced`/`passwordSyncedAt` (#1140); `linkedClubs` reads both and keeps this PR's "row deleted meanwhile is left out" rule and the `> 1` check.
   - `widgets/injection-table.ts` + the profile section: main added `account_links.injection.profile-clubs` (`ProfileClubsSection`, password state) and this PR `account_links.injection.profile-accounts` (`ProfileAccountsSection`, merge and unlink) on the same spot `vereino:club:profile:sections`, both titled "Accounts in other clubs"; main's component said "Merge and unlink join this section in phase 4". Folded the password state into `ProfileAccountsSection` (explain line, per-club synced/pending state, `data-password-synced` on each `club-profile-accounts-club` item) and removed the `profile-clubs` widget and `ProfileClubsSection`. No test asserted main's `club-profile-linked-*` test ids (TEST-GA06 checks the state through `me` only).
   - `i18n/en.json`, `i18n/pl.json`: union of both key sets, sorted; for the shared `account_links.profile.loadError` this PR's wording ("Your linked clubs could not be loaded.") is kept.
3. Checked the merge command against the password sync: a merged-in row gets no `password_synced_at`, like a phase 1 link; the joining user takes the receiving hash, so `me` reports it synced and the daily retry copies the same hash at most. No change needed.

## Commands and results

- `yarn generate` — ok
- `yarn verify` — first pass failed at `format:check` (`ProfileAccountsSection.tsx is not formatted`, the folded section); after `yarn format`, `yarn verify --from format:check` — all steps passed (generate … lint passed in the first pass)
- `yarn test:integration:vereino --filter TEST-GA09` — 2 passed (1.8m) (merge, unlink, the profile section)
- `yarn test:integration:vereino --filter TEST-GA06` — 1 passed (1.7m) (main's password state through `me`)
- `yarn guard` — no blocking findings; one warning: `AGENTS.md` changed (the DD-GA03 caller list)

## Open problems / next steps

- PR stays `needs-qa` / `risk-high`: the merge train holds it until the owner tests it. No review findings addressed in this run (conflict-only re-merge).
