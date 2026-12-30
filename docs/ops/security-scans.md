# Weekly security scans

`.github/workflows/security-scan.yml` runs every Wednesday at 03:23 UTC and on demand (*Actions → Security scan → Run
workflow*, on `main`). It adds what the other checks cannot see: the running staging and the finished Docker images.
Code (CodeQL, SonarQube, Snyk) and `yarn.lock` (`security.yml`, Dependabot) are covered elsewhere.

| Job | Tool | What it does |
|---|---|---|
| `staging` | ZAP | Visits the public pages of the operator host and of the fictional demo club KS Victoria and checks the responses. Passive: no attacks, no forms sent, no sign-in |
| `image (app, vault, backup)` | Grype | Builds each image from `main` and lists known vulnerabilities that an update can fix |

## Where the findings are

*Security → Code scanning*, tools **ZAP** and **Grype**. Only people with write access see them. The repository is
public, so the logs show counts at most and no report is uploaded as an artifact; keep it that way, and describe an
unfixed exploitable finding in a private security advisory, never in a public issue.

## Triage

- Fix times are those of S16.3 (high 7 days, critical exploitable 48 hours).
- A base-image finding is usually closed by Renovate's Docker digest pull request. The app and backup images also
  upgrade BusyBox from Alpine and remove the npm of the Node image, which they never run.
- Dismiss an alert only with a written reason. A finding that is gone in the next run closes itself.
- A red run means the scan did not work (staging down, an image that does not build), not that it found something.

## Limits

The scan does not sign in, so it does not test whether one club can reach another club's data. That is the job of the
integration tests and of the external penetration test (#743). The staging host names are in
`.github/zap/staging-baseline.yaml`; change them when staging moves (D-047). Never add a pilot club or production.
