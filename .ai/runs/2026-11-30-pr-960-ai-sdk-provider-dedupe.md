# Run: PR #960 — dedupe `@ai-sdk/provider` after the `@ai-sdk/openai` bump

- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr), PR #960 labelled `merge-train-failed`.
- **PR / branch:** #960, `renovate/ai-sdk-openai-4.x-lockfile` (Renovate, no issue).
- **Goal:** get the required checks green without weakening anything.

## Diagnosis

`gate` (`yarn verify` → `typecheck`), `enterprise-overlay`, `browser-smoke` and the integration shards all failed on the same error:

```
node_modules/@open-mercato/core/src/modules/attachments/lib/ocrService.ts(111,9): error TS2322: Type 'LanguageModelV4' is not assignable to type 'LanguageModel'.
  ... The types of 'finishReason.unified' are incompatible between these types.
    Type '"interrupted"' is not assignable to type '"length" | "error" | "stop" | "other" | "tool-calls" | "content-filter"'.
```

`@ai-sdk/openai@4.0.123` depends on exact `@ai-sdk/provider@4.0.39` (adds the `interrupted` finish reason),
while the lockfile kept `ai@7.0.142` on `@ai-sdk/provider@4.0.28`. Two copies of the provider types meant
an OpenAI model was no longer assignable to the `LanguageModel` that `ai` expects.

## Fix

Lockfile-only: `yarn set resolution "ai@npm:^7.0.83" npm:7.0.181`. That moves `ai` 7.0.142 → 7.0.181
(and its `@ai-sdk/gateway` 4.0.115 → 4.0.154), inside the existing `^7.0.83` range. `ai@7.0.181` uses the
same `@ai-sdk/provider@4.0.39` and `@ai-sdk/provider-utils@5.0.83` as `@ai-sdk/openai@4.0.123`.
It was published 2026-11-23, older than Renovate's 5-day `minimumReleaseAge`. No `package.json` change and no new
package name in `yarn.lock`, so this needs no Ask First approval.

## Checks

- `yarn verify`: all 25 steps passed (typecheck 34s, build 62s).
- `yarn guard`: no blocking findings.
- `yarn test:integration:vereino --filter ENG-TEST-05`: 1 passed (production build boots, sign-in works).
  No integration test covers the AI SDK paths.

## Files changed

- `yarn.lock`
- `.ai/runs/2026-11-30-pr-960-ai-sdk-provider-dedupe.md`

## Open problems / next steps

- The other `@ai-sdk/*` providers (anthropic, google, cohere, bedrock) still resolve `@ai-sdk/provider@4.0.28`.
  Their types are a subset of 4.0.39, so they still typecheck. Weekly lock-file maintenance will bring them up to 4.0.39.
- The merge train retries the PR after CI passes.
