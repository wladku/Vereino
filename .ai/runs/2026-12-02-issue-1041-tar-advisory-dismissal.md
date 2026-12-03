# Run: dismiss the tar 7.x advisories that only tar 8 fixes (#1041)

- **Trigger:** Cezar run (`om-auto-fix-issue`), issue #1041 labelled `cezar` by the owner, 2026-12-02.
- **Issue:** #1041, filed by the December dependency advisory audit (#1033, PR #1046).
- **Branch:** `chore/issue-1041-tar-advisory-dismissal`.
- **Owner decision:** option 1 on #1041 (2026-12-02): dismiss Dependabot alerts #101–#109 and #111–#118 as
  "vulnerable code not reachable", no `resolutions` override, take the fix when `node-gyp` moves to `tar` 8.

## Steps

1. Duplicate guard: no other queued or running run for #1041.
2. Claimed #1041 (assignee, `in-progress`, `🤖` claim comment naming this run).
3. Checked the facts of the issue on `main`: `yarn why tar` → only `node-gyp@npm:13.1.0` → `tar@npm:7.5.22`
   (`^7.5.7`); the lockfile still holds 7.5.22 because PR #1046 (7.5.24, alert #110) is not merged yet.
   Open `tar` alerts: #101–#118; all but #110 (patched in 7.5.24) and #112 (8.0.2) name 8.0.0 as first patched.
4. Dismissed alerts #101–#109 and #111–#118 through the REST API
   (`PATCH /repos/wladku/Vereino/dependabot/alerts/{n}`, `state=dismissed`, `dismissed_reason=not_used`) with the
   comment: "Only dependent is node-gyp 13.1.0: it extracts the Node.js headers tarball it downloads from nodejs.org
   when native addons build at install time; no user or club archive reaches tar at run time. Owner decision on #1041
   (2026-12-02, #741 triage); fix when node-gyp moves to tar 8."
5. Left alert #110 open: PR #1046 fixes it inside the declared range, and Dependabot closes it when that lands.

## Decisions

- No repository change besides this log and one lesson: option 1 adds no `resolutions` entry (that would be Ask First, P4).
- `dismissed_reason=not_used` is the API value behind "Vulnerable code is not actually used", the reason the owner chose.

## Files changed

- `.ai/runs/2026-12-02-issue-1041-tar-advisory-dismissal.md` (this log)
- `.ai/lessons/dependabot-dismissal-comment-limit.md`

## Commands and results

- First dismissal loop failed for every alert, verbatim:
  `Invalid property /dismissed_comment: Only 280 characters are allowed; 283 were supplied. (HTTP 422)`.
  Shortened the comment to 279 characters; the second loop printed `<n> dismissed not_used` for all 17 alerts.
- `yarn lessons:check`: first run failed (`front matter title must match the H1`, backticks in the H1); fixed, valid.
- `yarn guard`: no blocking findings.
- `yarn verify`: all 25 steps passed.

## Open problems / next steps

- When `node-gyp` releases a version that depends on `tar` 8, bump it in the lockfile; the dismissed alerts then
  stop applying. Nothing watches for that release today besides Dependabot's own version updates.
