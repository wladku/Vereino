# Run: issue #1038 — VPS phase 6, production host and cyber_Folks in the processor register

- **Trigger:** cezar run `9eff9451-15cd-4364-a914-a51697207e31` (`om-auto-fix-issue`, label `cezar` on #1038), 2026-12-02.
- **Spec:** `.ai/specs/2026-11-29-vereino-own-vps.md`, phase 6 (REQ-H12 compliance half, AC-H10). Epic #934.
- **Branch:** `docs/issue-1038-vps-production-processor-register`.
- **Scope decision:** owner comment on #1038 (2026-12-02): prepare the docs PR now with placeholders for the
  cyber_Folks data centre, processing agreement and certifications; label the PR `do-not-merge`; merged only after the
  owner records O-9; the production deploy waits for the owner.

## Steps

1. Duplicate guard: no other queued/running run for #1038. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the spec (phase 6, O-9…O-12, AC-H10, compliance section, Q-H02/Q-H08), D-047 point 8, `processors.md`,
   `deploy.md` *Lock down production*, `vps.md`, `backups.md` (DRILL-H01), `github-settings.md` section 10.
3. `docs/compliance/processors.md`: P-1 Railway → cyber_Folks with three `_(O-9: …)_` placeholders; Railway to *Not
   recipients*; P-1a/P-1b closed as not applicable; P-6 Tailscale (spec compliance section: Tailscale gets its own row);
   GHCR as no recipient; Roles row names the VPSes; P-1c open item now gates the production purchase (Q-H08).
4. `docs/ops/deploy.md` *Lock down production*: Railway checklist replaced by the VPS checklist L-1…L-9 (only Caddy
   published, internal network, root-only secrets files, no secret shared with staging, `production` environment
   rules, credential inventory, no production credential on build agents, people who reach production, monthly access
   record export). Anchors `#lock-down-production` and `#lock-down-checklist` kept (linked from `incident.md`,
   `edge-proxy.md`).
5. `docs/ops/vps.md`: new section *Production host (phase 6)* with the ordered steps and the exit gate's run log.
6. Spec changelog file `2026-12-02-issue-1038-phase-6-docs.md`. Spec status line and AC-H10 untouched.

## Decisions

- The rest of `deploy.md` (Environments, Railway service settings, Deploy, Rollback, Variables) still describes
  Railway: that rewrite is phase 5 (#1037), so this PR touches only *Lock down production*, as the issue asks.
- The cyber_Folks legal entity, data-centre location, at-rest encryption and certifications are not asserted: each is a
  placeholder or **to confirm** for O-9.
- The monthly audit export is kept (journald access records, Tailscale configuration log, GitHub deployment history),
  so the change does not weaken the audit cadence of the Railway list.
- No first production deploy or DRILL-H01 happened in this run: both are owner actions after O-9…O-12; `vps.md` names
  the run log that records them.

## Results

- `yarn verify`: all 25 steps passed (2026-12-02; lint warnings only, pre-existing).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Owner: O-9; then fill the placeholders on this branch (or after merge) and remove `do-not-merge`.
- Phase 5 (#1037) for the rest of `deploy.md` and the Railway deletion; then O-10…O-12, DRILL-H01, lock-down pass.
