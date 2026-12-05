# Run: issue #1171 — web push panel page review nits

- **Goal and trigger:** cezar `vereino-issue` run (`issue.labeled`, label `cezar`) for #1171, the non-blocking review findings of PR #1166 (web push phase 3, #1125).
- **Spec / issue / branch:** web push spec (`.ai/specs/` web push); issue #1171; branch `fix/issue-1171-web-push-review-nits`.
- **Route:** `backend-ui` + `testing`, `direct` (minor fix, no spec change).

## Steps

1. Duplicate guard: no other queued/running run for #1171. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Finding 1 — `ISSUE-1125-web-push-panel.spec.ts` now collects every console error, as the facilities tests do, instead of only those matching `/web_push|push/i`. No known-noise filter was added: the local run showed none was needed (see results).
3. Finding 2 — the issue suggested `BellRing`, but the user dropdown resolves names through `resolveInjectedIcon` → the panel's registered Lucide set (`lucideRegistry.generated.tsx`), which holds `bell` and no `bell-ring`; `BellRing` would have drawn no icon. Used `smartphone` (registered; "push to this device") for the menu item and, for consistency, the page's own icon.
4. Finding 3 — new `components/PushMessage.tsx`: a `status` region and an `alert` region, both mounted while the settings are shown (`sr-only` when there is no message, so no layout gap). Used by `PanelPushSettings` and the member `ProfilePushSection`; the `data-testid`s stay on the wrapper, so the existing `toHaveText` assertions hold.
5. Finding 4 — the `hidden` state of `PanelPushSettings` (no `web_push.use`, refused earlier by the page's `requireFeatures`) kept as a guard with its own text `web_push.panel.noAccess` (en, pl) and testid `backend-profile-push-no-access`, instead of the device state "unavailable" text. No test used the old testid.

## Files changed

- `packages/app/.ai/qa/tests/web_push/ISSUE-1125-web-push-panel.spec.ts`
- `packages/app/src/modules/web_push/components/{PushMessage.tsx (new), PanelPushSettings.tsx, ProfilePushSection.tsx}`
- `packages/app/src/modules/web_push/widgets/injection/profile-push-menu/widget.ts`
- `packages/app/src/modules/web_push/backend/profile/push/page.meta.ts`
- `packages/app/src/modules/web_push/i18n/{en,pl}.json`

## Commands and results

- `yarn generate` — ok.
- `yarn test:integration:vereino --filter ISSUE-1125-web-push-panel` — 1 passed (1.7m), with every console error collected: none appeared, so no noise filter.
- `yarn test:integration:vereino --filter ISSUE-1123-web-push-profile` — 2 passed (1.5m); the member section's message assertions hold with the always-mounted live regions.
- `yarn verify` — all 25 steps passed.
- `yarn lessons:check` — valid (new lesson `panel-icons-come-from-the-registered-lucide-set`).

## Open problems / next steps

- None known.
