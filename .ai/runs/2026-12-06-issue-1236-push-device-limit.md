# Run — #1236 Security M-7: device limit for push subscriptions per user

- **Trigger:** cezar run `vereino-issue` for issue #1236 (owner decision of 2026-12-06 on #1223 to fix M-7 of the security report #1208, PR #1226).
- **Branch:** `fix/issue-1236-push-device-cap`
- **Spec:** `.ai/specs/2026-12-02-vereino-web-push-notifications.md` (changelog file `2026-12-06-issue-1236-device-limit.md`).

## Goal

The report's finding: the subscribe command stores any number of subscriptions per user, and a send the push library refuses for unusable keys settles `failed` without counting against the subscription, so such a row stays until the 60-day cleanup. Fix direction: cap the devices of one user (10, the oldest dropped on a new subscribe) and treat the unusable-key refusal as a dead subscription.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1236. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `lib/delivery-rules.ts`: `MAX_DEVICES_PER_USER = 10` (the report's number) and the pure `devicesOverLimit` (drops the devices confirmed longest ago, creation time breaks a tie, never the new one). Chose "oldest dropped" over "refused with a business error": no new error code, no contract change, and a person who changes phones is never locked out.
3. `commands/subscriptions.ts`: after a created or moved subscription, the user's rows over the limit are deleted in scope; each emits `web_push.subscription.removed`; the action log gets the dropped ids (ids only).
4. `lib/subscription-input.ts`: `isUsablePublicKey` — a `p256dh` must be a point on P-256 (ECDH `computeSecret`), so such keys are refused at subscribe with the existing `invalid_subscription`.
5. `services/sender.ts` + `services/outbox.ts`: a stored key that fails the same check is refused as `keys_invalid` before the request builder; the outbox deletes the subscription and settles the push `gone`, as for 404/410. **Decision:** other builder refusals (`request_invalid`, `endpoint_not_allowed`) are not deleted at once — they could come from an instance-wide fault such as broken VAPID keys, which would then delete every device of the instance; they now count as a failure of the subscription, so the existing 5-failures-over-3-days rule removes a row that can never be sent much sooner than the 60-day rule.
6. `listDevices` comment updated (rows bounded by the cap); the unbounded cleanup read noted in the report is now bounded by users × 10, left as is.
7. Docs: `docs/ops/web-push.md` (devices per user row, refusal handling, error codes).

## Tests

- Unit: `npx jest src/modules/web_push/lib` → 11 suites, 67 tests passed (new cases for `devicesOverLimit`, `isUsablePublicKey`).
- Integration: `yarn test:integration:vereino --filter ISSUE-1236` → `1 passed (1.9m)` (11th subscribe drops the longest-unconfirmed device, the re-confirmed one stays, another user's devices do not count, an off-curve key is refused with `invalid_subscription`, a stored off-curve key is deleted at its first send with the push `gone` and nothing reaching the stub).
- Gate: `yarn verify` — see the PR.

## Files changed

- `packages/app/src/modules/web_push/lib/delivery-rules.ts`, `lib/subscription-input.ts` and their tests
- `packages/app/src/modules/web_push/commands/subscriptions.ts`
- `packages/app/src/modules/web_push/services/sender.ts`, `services/outbox.ts`, `services/own-rows.ts`
- `packages/app/.ai/qa/tests/web_push/ISSUE-1236-web-push-device-limit.spec.ts`
- `docs/ops/web-push.md`
- `.ai/specs/changelog/2026-12-02-vereino-web-push-notifications/2026-12-06-issue-1236-device-limit.md`

## Open problems / next steps

- None for this finding. Existing users above 10 devices are trimmed on their next new subscribe, not by a backfill.
