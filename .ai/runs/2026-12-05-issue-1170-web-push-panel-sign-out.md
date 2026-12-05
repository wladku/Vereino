# Run: #1170 — panel sign-out leaves the browser's push subscription

- **Goal and trigger:** cezar run `93b61c62` (workflow `vereino-issue`, `om-auto-fix-issue 1170`), issue labelled `cezar` on 2026-12-05.
- **Issue / branch:** #1170 (follow-up of the #1166 review; web push spec `.ai/specs/2026-12-02-vereino-web-push-notifications.md`, epic #1076), branch `fix/issue-1170-web-push-sign-out-subscription`.

## Steps

1. Duplicate guard (`/api/v1/runs`): no earlier run for 1170.
2. The issue offered three options and asked for an owner decision, and none was recorded. The run first stopped without claiming and posted a comment recommending option 1 (issuecomment-7430019170).
3. In the cockpit the owner told the run to continue on its own and make reasonable assumptions (2026-12-05). The run applied the recommended option 1 and recorded that on the issue together with the claim (assignee, `in-progress`, 🤖 comment issuecomment-7430026711).
4. Fix, all inside `web_push`:
   - `lib/client-state.ts`: pure `isSignOutFormAction(action, origin)` (same origin, path `/api/auth/logout`), with unit tests.
   - `components/WebPushClient.tsx`: the before-sign-out hook (`registerBeforeSignOut`, `@vereino/ui`) is now registered on panel pages too, whatever the permission at page start. On panel pages a capture-phase `submit` listener catches the platform user menu's logout form. When a hook is registered it prevents the post, runs `runBeforeSignOut()` (2 s cap, failures ignored) and then posts with `HTMLFormElement.prototype.submit`.
   - `components/push-client.ts`: `unsubscribeThisDevice({ silent })` sends the silent-refusal headers from the hook, so a refusal never redirects the page that is signing out.
5. Decision: catch the form's submit rather than replace the platform's built-in `sign-out` menu item. Catching covers both platform menus (`ProfileDropdown` and `UserMenu`), keeps the platform's markup, and needs no framework change. The member shell keeps its own hook path, because the listener is only installed on `/backend` pages.
6. Test `ISSUE-1170-web-push-panel-sign-out` (new): push on at `/backend/profile/push`, then "Sign out" from the profile menu on the same page load. It checks: `DELETE` 204, `/login` reached, the browser subscription gone, 0 devices, test push to the old id answers 404, no payload at the stub. `mockPush` moved from TEST-WP08 into `_fixtures/web-push.ts` so both tests share it.
7. `docs/ops/web-push.md` → Panel and a spec changelog file updated.

## Results

- `yarn workspace @vereino/app jest src/modules/web_push/lib/__tests__/client-state.test.ts`: 9 passed.
- `yarn test:integration:vereino --filter ISSUE-1170-web-push-panel-sign-out`: `1 passed (1.5m)`.
- `yarn test:integration:vereino --filter ISSUE-1125-web-push-panel --no-build`: `ISSUE-1125-web-push-08 … (22.6s)`, `1 passed (1.7m)`.
- `yarn verify`: 21 steps; first run failed at `lint` (3 errors: a void arrow in `WebPushClient.tsx`, unsafe `any` in the new test), fixed, `yarn verify --from lint` all passed; new test rerun after the fix: `1 passed (1.4m)`. `yarn guard`: no blocking findings.

## Open problems / next steps

- A session that ends some other way (expiry, a direct logout call) still leaves the subscription. The panel confirm does not renew it for the next user, so the 60-day cleanup removes it. This is documented.
