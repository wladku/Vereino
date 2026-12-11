# Run — issue #1367: shell command `web_push status` (counts for one club)

- **Trigger:** cezar run `2df84e7f-6d4d-4438-ac79-ffafc9c9d9f4` (workflow `vereino-issue`, label `cezar` on #1367), skill `om-auto-fix-issue`.
- **Issue / spec:** #1367 (E38-S07, epic #1076); spec `.ai/specs/implemented/2026-12-02-vereino-web-push-notifications.md` (*Users, permissions and scope*, operator row).
- **Branch:** `feat/issue-1367-shell-command-web-push-status`.

## Steps

1. Duplicate guard: no other queued/running run for #1367. Claimed the issue (assignee, `in-progress`, 🤖 comment naming the run).
2. Spec gate: `reuse-spec` — the implemented spec already lists the command; the issue fixes the scope to one club, so no new system-scope read and no AGENTS.md exception change.
3. Built:
   - `web_push/lib/status.ts` — `statusScope(argv)` (both `--tenant` and `--org` as ids, nothing else, else refused), `statusWindows(now)` (60-day unconfirmed split, 7-day delivery window), `deliveryCounts(rows)` (every state present, unknown states ignored); unit test `lib/__tests__/status.test.ts`, 100 % lines/branches/functions.
   - `web_push/services/status.ts` — `webPushStatus(container, scope)`: counts in the club's scope only (subscriptions total and confirmed before the 60-day line, preference rows, one `group by status` over `web_push_deliveries` since 7 days) plus `pushAvailability()`; prints counts only.
   - `web_push/cli.ts` — `status` command; usage on stderr and a thrown error (exit 1) without both options.
   - Integration test `packages/app/.ai/qa/tests/web_push/ISSUE-1367-web-push-status.spec.ts` (CLI pattern of ISSUE-1287): two devices (one back-dated 61 days), preferences, delivery rows written by SQL (one 10 days old, not counted), a second organization in the same tenant with its own device, preferences and a delivery (not counted); checks the exact counts, that no id/endpoint/key is printed, `VEREINO_WEB_PUSH=off` → `switched_off`, and the three refusals.
   - `docs/ops/web-push.md` section; spec changelog file `2026-12-09-issue-1367-status-command.md`.

## Decisions

- "Unconfirmed over 60 days" = `confirmed_at` older than `UNCONFIRMED_DAYS` (the rule the cleanup job deletes by); "confirmed" = the rest.
- Deliveries are windowed by `created_at` (rows written in the last 7 days), whatever state they reached.
- The report holds no tenant/organization id either, so the output is counts and the availability flag only.
- Tenant/org values must be UUIDs: a typo is refused with the usage line instead of a database error.

## Results

- Unit: `jest src/modules/web_push/lib/__tests__/status.test.ts` — 7 passed, `lib/status.ts` 100 % lines/branches/functions.
- Integration: `yarn test:integration:vereino --filter ISSUE-1367` — 1 passed (2.1 min).
- `yarn verify`: first run failed at `format:check` (two new files not formatted); `yarn format`, then `yarn verify --from format:check` — every step passed (typecheck, lint, secrets steps had passed in the first run).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None in scope. Counts across all clubs stay out of scope (a new system-scope read, Ask First).
