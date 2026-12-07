---
title: "Security findings in this public repository go to a private advisory, with a detail-free public issue"
modules: ["platform"]
areas: ["debugging", "spec-pr"]
topics: ["security-report", "disclosure", "advisory"]
---

# Security findings in this public repository go to a private advisory, with a detail-free public issue

**Context**: The owner asked the internal security review (#743, 2026-11-26) to "file an issue for every finding at high or critical". The repository is public. `SECURITY.md` forbids public issues for vulnerabilities, and the `om-auto-sec-report` disclosure policy (`withhold-live`) keeps live high and critical findings out of every published surface.

**Problem**: A normal issue for a live high finding publishes its location and cause before a fix exists. The opposite mistake is to keep the finding only in a local, git-ignored withheld file: it then never reaches the tracker, and the next run cannot see it.

**Rule**: For a live high or critical finding:
- Create a draft repository security advisory (`gh api -X POST repos/{owner}/{repo}/security-advisories`, ecosystem `other`) holding the withheld entry. Leave out the `disclosure-tokens` block.
- File a public issue that names only the finding id, its severity, its OWASP category and coarse reachability, and points to the advisory by finding id.
- Give the public issue no `cezar` label: an autonomous run cannot read the advisory.
- In the committed report, cite the issue number next to the placeholder.
- Before publishing, re-read the unit fragments for indirect hints (vector names, recommended lines) and reword them. The token-based disclosure check does not catch paraphrases. In the #1032 window report (2026-12-02) both withheld units still named the weakness in their vector tables ("delegated issuing scope", "runner trust boundary") and next steps after the token check passed.
- "Medium or higher" in an owner's request means `minor` and above: the reports map blocker = critical, major = high, minor = medium.
- When parallel analysts write the fragments, give them the exact finding heading shape (`### [Minor] A05 … — \`path:line\``) in the brief. In #1032 one batch wrote `### minor: …` headings, so counting by heading missed four findings; count from each fragment's summary line instead.
- Run the disclosure check over the whole assembled report, not only over the fragment that holds the withheld finding. In the #1208 window report (2026-12-06), an analyst of another batch named the withheld finding's file in a next step of an unrelated PR. Only the token grep over the aggregate caught it.
- For a high finding that needs an owner decision, label the detail-free issue `question` instead of `cezar`. List the medium findings in one table issue with an owner-decision column, so the owner can split out the ones an autonomous run may fix.

**Applies to**: `om-auto-sec-report`, `om-auto-sec-report-pr`, `.ai/analysis/sec-report-*.md`, any run that files security findings for this repository.
