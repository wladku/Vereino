# Run: issue #1665 — club roles cannot see in-app notifications

- **Trigger**: cezar `vereino-issue` run (`om-auto-fix-issue 1665`), issue labelled `cezar` by the owner on 2026-12-16.
- **Issue**: #1665 (owner `wladku`; `bug`, `priority-high`, `risk-medium`).
- **Branch**: `fix/issue-1665-club-roles-cannot-see-notifications` (cezar worktree `288b896d-…`).
- **Spec**: none. A bug fix whose proposal, roles and tests the owner wrote on the issue; the feature grant through the
  role ACL sync is requested there (item 3), so the Ask First item counts as approved. No new module, dependency,
  migration or route.

## Steps

1. Duplicate guard: no other queued or running run for #1665. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause:
   - The platform read routes `GET /api/notifications`, `…/unread-count`, `PUT …/{id}/read`, `…/mark-all-read` need only
     `requireAuth` and filter by `recipientUserId`, tenant and the read scope's organizations: the data was always
     reachable and scoped.
   - The only UI was the panel bell (`src/components/BackendHeaderChrome.tsx`), rendered for `notifications.view`, which
     no `vereino_*` role held (the platform grants it only to its own `employee` role).
   - The member app (`/club`) had no notification surface at all; its header spot `vereino:club:shell:header` was rendered
     by only `people`'s `ClubFrame` and `account_links`' `AllClubsFrame`.
3. Fix:
   - `packages/core/src/roles.ts`: `notifications.view` on `vereino_member`; every assignable role implies `member`, so
     every club user holds it and the panel bell appears for the administrator and the other panel roles. The grant
     check (`assertActorCanGrantAclSnapshot`) reads the actor's effective ACL, which includes the member role, so the
     administrator still may assign every role.
   - `communication`: the bell widget `communication.injection.club-notifications` on `vereino:club:shell:header` (unread
     count, refreshed every minute, "99+" cap, a link with an accessible name) and the page `/club/notifications`
     (`notifications.view`; newest first, 20 per page with "Show more", unread mark, opening a linked notice marks it read
     and follows the link, "Mark as read" for one without a link, "Mark all as read"; loading, error with retry, empty).
     Titles and bodies are localized with the platform's `localizeNotificationCopy` (title/body keys + variables).
   - The nine other member frames now render the header spot too, so the bell is on every member page (the club
     switcher of linked accounts now also shows there; it renders nothing for a single-club user).
   - i18n EN/PL keys `communication.notifications.{title,bell,bellUnread,unread,markRead,markAllRead,more,empty,loading,
     errors.load,errors.markRead}`.
4. Tests: unit test of the member feature list (`packages/core/src/__tests__/roles.test.mjs`); integration test
   `ISSUE-1665-club-notifications` (coach in English, coordinator and guardian in Polish at 375 px; a coach of another
   group and a coach of another club see nothing on the API and the page; mark read, mark all read; axe light/dark).
5. Docs: `BACKWARD_COMPATIBILITY.md` §4 entry, `communication/README.md` Pages row, lesson
   `in-app-notices-need-a-surface-their-recipients-see`.

## Decisions

- **Placement**: a bell in the member header (every member page) rather than a More entry: a More entry has no room for
  an unread count and needs a label in all eleven frame catalogs (lesson `member-more-entry-needs-every-frame-catalog`).
  The issue offered either; the bell matches the panel.
- **Owner module**: `communication` (messages and notices; its own notification types link to `/club/messages`). No new
  module (Ask First).
- **Roles**: the grant sits on `vereino_member` only, not on each staff role, because every assignable role implies it.
- **No Vereino route**: the platform routes already scope to the caller; wrapping them would add a contract for nothing.

## Commands and results

- `yarn workspace @vereino/core test` — 230 passed, coverage 100 %.
- `yarn generate` — ok; `yarn typecheck` — exit 0.
- `yarn test:integration:vereino --filter ISSUE-1665` — run 1 failed (guardian part, axe and mark-read passed):
  `expect(locator).toHaveCount(expected) failed … Locator: locator('[data-testid="club-notification"][data-unread="true"]')
  Expected: 1 Received: 2` on the coach's page. The second notice was the platform's `auth.role.assigned` (set when the
  fixture gave the coach the role), a real notice the page rightly shows. The test now checks each user's own
  `communication.*` notice by type and compares the bell with `GET /api/notifications/unread-count`. Run 2: `1 passed
  (2.2m)`.
- `yarn eslint` on the changed files — clean after fixing `no-confusing-void-expression` and
  `restrict-template-expressions`.
- `yarn test:integration:vereino --filter E20-S07` (member header colour and axe, the bell now sits in that bar) — `1 passed (2.1m)`.
- `yarn verify` — all 27 steps passed.

## Open problems / next steps

- Production and staging pick the grant up through the pre-deploy `foundation sync-role-acls-if-changed`.

## Merge of main (2026-12-16, run 64d3ab5c, label `merge-train-conflict`)

- Detached HEAD at `origin/fix/issue-1665-club-roles-cannot-see-notifications` (`f795a741e`), `git merge origin/main`.
- One conflict, `BACKWARD_COMPATIBILITY.md` §4: main added the #1648 `groups.directory` `levelLabel` entry at the same
  place as this PR's #1665 entry. Kept both (main's first). No code file was changed on both sides; main's new code
  (activities, groups, payments, web_push read services) does not touch the bell, the member frames or role defaults.
- `yarn generate`, `yarn typecheck`, `yarn typecheck:qa`, `yarn format:check`, `yarn contracts:check`,
  `yarn qa-texts:check` — all ok; `yarn guard` — no blocking findings. No integration rerun: the conflict was docs only.
