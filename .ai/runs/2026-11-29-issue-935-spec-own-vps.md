# Spec: Vereino on its own VPS (#935, D-047)

- **Date:** 2026-11-29
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-issue → om-auto-write-spec → om-spec-writing `--autonomous`, Cezar run eb9e6e0f
- **Trigger:** `cezar` label on issue #935 (E33-S01, epic #934), filed by the owner
- **Spec / issue / branch:** `.ai/specs/2026-11-29-vereino-own-vps.md`, #935, `docs/issue-935-vereino-own-vps`
- **Status:** completed (design-only spec PR; owner answers Q-H01…Q-H08)

## Goal

Write the design-only spec for moving staging and production from Railway to cyber_Folks VPSes (D-047): host stack,
TLS and hosts, deploys, hardening, backups and recovery, monitoring, the staging move, docs, phasing; every owner
choice as an Open Question with a recommended default; every purchase, DNS change and production step as an owner
action.

## Steps

1. Claimed #935 (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Read D-047 from PR #936's branch (not merged yet), the deploy, backups, monitoring, key-store, edge-proxy, capacity
   runbooks, `railway*.toml`, `scripts/railway-*.sh`, the boot check, `club-host.ts`, `lookupClubByPublicSlug`, the
   `Dockerfile`, `BACKWARD_COMPATIBILITY.md` §7 and the key-store spec as the style reference.
3. Wrote the spec (prefix `H`: REQ-H, DD-H, Q-H, A-H, AC-H, TEST-H), its changelog file, and asked a fresh-context
   subagent for an adversarial review (scope cohesion, facts, security, consistency). It found, and the spec now fixes:
   the ask route's "refuse `X-Forwarded-For`" rule would have refused Caddy itself (Caddy always adds the header) →
   a secret header set only by Caddy's internal site (`VEREINO_TLS_ASK_SECRET`); a 60-per-hour issuance limit that
   could not protect Let's Encrypt's 50-per-week quota → 10 per hour and 40 per 7 days, distinct hosts; a registry
   push could run a root-level Compose file on the host → build-attestation check in `vereino-deploy` and no downgrade
   from CI; forced command without `restrict` still allowed tunnels; `backup` and `caddy` had no egress network; one
   env file gave the app the Vault unseal shares → one file per consumer; `caddy_data` not backed up → nightly archive;
   "migrate fails → nothing changed" was false for multi-migration batches. Scope cohesion: an epic, but each phase
   ships alone, so no split.
4. `yarn spec-questions:check`, `yarn spec-changelogs:check`, full `yarn verify`.

## Decisions and reasons

- **Findings worth the owner's attention:** uploaded files live on the local disk (`ATTACHMENTS_STORAGE_ROOT`) and are
  in no backup today (Q-H06 proposes adding them); the boot check's production guards key on
  `RAILWAY_ENVIRONMENT_NAME` and would not apply on a VPS (DD-H08 adds `VEREINO_ENVIRONMENT`); Docker-published ports
  bypass a host firewall, so "only Caddy publishes ports" becomes a gate check (BR-H4).
- **TLS gate** reuses the approved D-024 slug lookup through `clubCorePublicSite`; adding a caller extends a
  system-scope exception, so it is marked ⚠ (Q-H05) and the PR stays a draft until the owner answers.
- **No staging seed script exists in the repository**; loading KS Victoria is a runbook section (A-H09).
- One spec, not several: the phases are separate PRs, but the stack, deploy and host only make sense together; the
  review subagent was asked to challenge this.

## Files changed

- `.ai/specs/2026-11-29-vereino-own-vps.md` (new)
- `.ai/specs/changelog/2026-11-29-vereino-own-vps/2026-11-29-initial-draft.md` (new)
- `.ai/runs/2026-11-29-issue-935-spec-own-vps.md` (this log)

## Commands and results

- `yarn spec-questions:check` — "Spec Open Questions are valid"
- `yarn spec-changelogs:check` — "Spec changelogs are valid"
- `yarn verify` — "all 24 step(s) passed" (run before the review fixes; `spec-questions:check`, `spec-changelogs:check` and `secrets:check` re-run green after them)

## Open problems / next steps

- The owner answers Q-H01…Q-H08 on the PR; D-047 (PR #936) should merge first or together, since the spec cites it.
- Phase 1 (TLS gate, `VEREINO_ENVIRONMENT`) can start once Q-H05 is answered; phase 2 needs no purchase.
