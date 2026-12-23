# Findings reported to Open Mercato

This folder has one record per Open Mercato finding: a defect or gap in `@open-mercato/*`, the application scaffold, the create-app template or an `om-*` skill. The process is in `SDLC.md`, section "Reporting to Open Mercato".

- **New record:** copy `_template.md` to `YYYY-MM-DD-slug.md`, with the creation date and a kebab-case English slug.
- **One file per finding**, so parallel pull requests never edit the same file.
- **Status:** `draft` (verified, not filed yet), `filed`, `fixed-upstream`, `declined` or `withdrawn`.
- **Upgrade runs:** a platform upgrade run reads every `filed` and `fixed-upstream` record. Where the new version includes the fix, it removes the workaround named in the record, updates the CONTRIBUTING.md patch table and sets the status to `fixed-upstream`.
- **Security findings never go here.** Stop and tell the owner instead.

## Filed before this folder existed

All of these were filed as `wladku` in open-mercato/open-mercato.

| Upstream | Kind | Title | Filed |
|---|---|---|---|
| #10118 | issue (closed) | CrudForm field labels are not associated with their controls; select triggers have no accessible name | 2026-11-20 |
| #10119 | issue (closed; fixed in 0.11.0, Vereino repair removed in #1930) | AppShell breadcrumb puts aria-label on a role-less current-page span | 2026-11-20 |
| #10120 | issue | AppShell brand link and section back link have an aria-label that leaves out their visible text | 2026-11-20 |
| #10121 | issue | DataTable error state has no retry action and invites raw server messages | 2026-11-20 |
| #10122 | issue | The sign-in page's session probe answers 401 on every visit to /login | 2026-11-20 |
| #10123 | issue | Access-denied pages offer one link only, no way to sign in with another account | 2026-11-20 |
| #10124 | issue | Access-denied and session-expired toasts are English-only and name a default role "admin" | 2026-11-20 |
| #10125 | issue | Switch and Radio hit areas are 20 px high, below the WCAG 2.2 minimum target size | 2026-11-20 |
| #11791 | issue | `channel-fcm`: move to `firebase-admin` 14 (GHSA moderate advisory via `uuid`) | 2026-12-05 |
| #11530 | pull request | Give the Select viewport stylesheet the CSP nonce | 2026-12-10 |
| #11531 | pull request | Register notification types in worker and CLI processes | 2026-12-10 |
| #12205 | pull request | Expose appendDiagnosticLine on the dev runtime supervisor | 2026-12-11 |
