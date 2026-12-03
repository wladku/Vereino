---
title: "A Dependabot alert dismissal needs an owner decision, reason not_used for unreachable code, and a comment of at most 280 characters"
modules: ["platform"]
areas: ["debugging"]
topics: ["dependencies", "security-advisories", "dependabot"]
---

# A Dependabot alert dismissal needs an owner decision, reason not_used for unreachable code, and a comment of at most 280 characters

**Context**: #1041 (2026-12-02): the owner decided to dismiss 17 `tar` 7.x alerts that only `tar` 8 fixes, because `node-gyp` (the only dependent) extracts only the Node.js headers tarball at install time. The first dismissal loop failed for every alert with `Invalid property /dismissed_comment: Only 280 characters are allowed; 283 were supplied. (HTTP 422)`.

**Problem**: The GitHub REST API caps `dismissed_comment` at 280 characters and rejects the whole request above it; a full reachability argument plus the decision reference easily runs longer. Dismissing an alert also hides a known vulnerability, so it is a risk decision, not a routine fix.

**Rule**: Dismiss an alert only after the owner recorded the decision on the issue (#741 triage). Use `gh api -X PATCH repos/{owner}/{repo}/dependabot/alerts/{n} -f state=dismissed -f dismissed_reason=not_used -f dismissed_comment="…"` (`not_used` is "Vulnerable code is not actually used"; the others are `fix_started`, `inaccurate`, `no_bandwidth`, `tolerable_risk`). Keep the comment to 280 characters or fewer (check `${#C}`): name the only dependent, why the code is unreachable, and the issue holding the decision; the full reasoning stays on the issue. Leave alerts a lockfile-only bump fixes open; they close when the bump lands.

**Applies to**: Dependency advisory audits and Dependabot alert triage (#741, #1033, #1041).
