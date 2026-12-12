# Run: trust the first Enterprise licence signing key (2026-1)

- **Goal and trigger:** owner task (cezar quick-task, 2026-12-12): the owner created the first production Ed25519
  licence signing pair; add its public half to the trusted key list. Issues #649 and #853, spec
  `.ai/specs/2026-11-23-vereino-enterprise-package.md` (DD-E04, phase 2).
- **Branch:** `feat/licence-public-key-2026-1` from `origin/main` (`c0726e661`).

## Steps

1. Checked the given SPKI PEM with `node:crypto`: `createPublicKey(pem).asymmetricKeyType` → `ed25519`; SHA-256 of the
   DER SPKI, first 16 hex → `edf53837e141c6e9` (matches the owner's fingerprint).
2. `foundation/lib/licence-public-keys.ts`: added kid `2026-1` with the PEM; the header comment now records the pair
   (created by the owner 2026-12-12, private half offline with the owner only) and keeps the rotation and `test-` kid
   rules.
3. `lib/__tests__/licence-verify.test.ts`: a test pins the list to `['2026-1']`, the key type and the fingerprint and
   that `trustedLicenceKeys` accepts it; a second test shows a key claiming kid `2026-1` but signed by another private
   key is rejected as `bad_signature` by the default (production) list. The `test-` kid rule tests are unchanged.
4. Docs: `foundation/README.md` (no longer "empty"), `docs/ops/deploy.md` *Enterprise licence keys* (trusted kid,
   fingerprint, rotation), the spec's phase 2 progress and integration-coverage line, a changelog entry
   `changelog/2026-11-23-vereino-enterprise-package/2026-12-12-issue-853-licence-key-2026-1.md`.

## Decisions

- No integration test changed: `ENT-TEST-02` signs with the committed `test-` pair, which this build still rejects as
  `unknown_kid`; the report never lists trusted kids.
- The spec status line stays `In progress`: phase 2's exit gate (staging overlay image, `ENTERPRISE_REF`) is still open.
- Only the public key is in the repository; no private key and no licence key was handled in this run.

## Commands and results

- `npx jest src/modules/foundation/lib/__tests__/licence-verify.test.ts --coverage=false` → 20 passed.
- `yarn verify`: first run failed at `format:check` (`licence-verify.test.ts is not formatted`); after `yarn format`,
  `yarn verify --from format:check` → all 21 steps passed (the earlier steps generate…secrets:check had passed).
- `yarn guard` → "No blocking findings."

## Open problems / next steps

- Owner: the read-only `ENTERPRISE_REF` build token, the staging overlay image (phase 2 exit gate), the EULA text (#853).
