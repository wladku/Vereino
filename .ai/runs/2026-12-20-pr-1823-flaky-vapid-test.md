# Run: PR #1823 — gate failed on a flaky VAPID key test

- **Trigger:** cezar `vereino-pr` run `0539a016`, 2026-12-20; PR #1823 (issue #1772, docs only) failed the required `gate` check (run 50669427609).
- **Branch:** `docs/issue-1772-calendar-feed-spec-ready`, worked on a detached HEAD at its origin tip, pushed with `git push origin HEAD:docs/issue-1772-calendar-feed-spec-ready` (no force, no rewrite).

## Steps

1. Duplicate guard: no other queued or running run for #1823.
2. Failing log: `yarn verify` step `test`, 2 failures in `web_push/lib/__tests__/config.test.ts` ("checks the VAPID pair shape", "reads the sealed variables"). The generated private key was 31 bytes (`getPrivateKey()` drops a leading zero byte, about 1 in 256 runs), so `vapidKeysValid` returned false. Unrelated to the PR's spec change; a test bug, not a code bug (the 32-byte check is correct).
3. `git merge origin/main`: already up to date.
4. Fix: the test sets a fixed 32-byte private key (`ecdh.setPrivateKey(Buffer.alloc(32, 0x5a))`). Checked the other `generateKeys()` sites (`subscription-input.test.ts`, QA fixtures `web-push.ts`, `seed-web_push.ts`): they use only the public key, fixed at 65 bytes.
5. Lesson `random-test-keys-drop-leading-zero-bytes`.

## Results

- `npx jest src/modules/web_push/lib`: 13 suites, 87 tests passed.
- `yarn lessons:check`: valid. `yarn guard`: "No blocking findings."

## Open / next

- CI reruns on the push; the merge train takes the PR from there.
