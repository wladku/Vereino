---
number: D-047
date: 2026-11-29
owner: Władek Kuć
source: the owner's decision of 2026-11-29 in a Claude Code session, after reading the Railway cost view of the staging environment for its first full day ("musimy ten hosting przenieść na CyberFolks", then "Tak, spisz"); the Railway figures are from that cost view; the cyber_Folks plan prices are from the whtop.com listing read by Claude the same day and are not yet checked on cyberfolks.pl
status: confirmed (direction) / open (plan sizes, data centre location, processing agreement and certifications, checked by the owner before the purchase)
supersedes: D-039 points 1, 2 and 5 (Railway Pro for production, its pre-data steps and the Google Cloud triggers); D-039 points 3 and 4 stay
---
# D-047 Vereino runs on its own VPS at cyber_Folks instead of Railway

## Context

D-039 started production on Railway Pro in EU West. Production does not exist yet. Staging has run on Railway since
2026-11-28 (`app.staging.vereino.org`, the fictional club KS Victoria). Its cost view for the first full day showed:

| Service | Average memory | Cost per day |
|---|---|---|
| app | about 1.24 GB | $0.43 |
| worker | about 0.47 GB | $0.17 |
| PostgreSQL and Redis | about 0.12 GB | $0.06 |
| leftover services from the move to EU West, and deleted services | — | $0.06 |
| **total** | | **$0.72** |

About 85 % of the cost is memory, billed at about $10 per GB per month. CPU costs almost nothing. The app and the
worker keep their memory all day, whether or not anyone uses them.

That makes staging about $20 a month. Production would cost at least as much. Together with the Pro seat
($20 a month, which includes $20 of usage) the host costs about $40–45 a month (about 170–190 zł) **before any club
pays**. The cost does not fall when the clubs are few, and it rises with every GB of memory.

The monthly fee a small club can pay (the owner's estimate; business notes not public) leaves no room for that at
the pilot scale. A virtual server at a Polish host has a fixed monthly price.
cyber_Folks (where `vereino.org` was bought, D-036) lists, per the whtop.com listing of 2026-11-29 (not yet checked
on cyberfolks.pl):

| Plan | vCPU | Memory | Disk | Price per month |
|---|---|---|---|---|
| vroot_START! | 1 | 2 GB | 30 GB NVMe | 24.90 zł |
| vroot_RUN! | 2 | 4 GB | 60 GB NVMe | 49.90 zł |
| vroot_JUMP! | not listed | not listed | NVMe | 89.90 zł |
| vadmin_JUMP! | 8 | 16 GB | not listed | 99.90 zł |

Whether the prices include VAT is not stated.

## Decision

1. **Production starts on a VPS at cyber_Folks, not on Railway.** No production environment is built on Railway.
2. **Staging gets its own, smaller VPS at cyber_Folks** and holds only fictional data. It is kept apart from production
   because staging runs builds before review, and testers from clubs have accounts there. It does not go on cezar-ws,
   which is a workstation on a private network and is not meant to serve outside testers.
3. **Railway staging stays until the VPS staging serves KS Victoria.** KS Victoria is then loaded again with the same
   seed scripts, the `*.staging.vereino.org` records point at the VPS, and the Railway project is deleted and the plan
   cancelled. Until then, the leftover services are deleted and PR environments are switched off, so Railway costs
   only what staging needs.
4. **One host runs the whole stack with Docker Compose:**
   - the app and the worker from the same image as today (D-039 point 4: one Docker image, no Railway-only feature);
   - PostgreSQL 17 with pgvector;
   - Redis with append-only persistence and `noeviction`;
   - the key store of #740;
   - a reverse proxy that terminates TLS (Caddy is the candidate).

   The proxy obtains a certificate for each club host when it is first opened, after asking the app whether the host
   is a known club. No DNS API is needed for `*.vereino.org`, and club custom domains (D-036 point 4) have no limit on
   their number.
5. **Deploys come from CI.** CI builds the image once and pushes it to a registry. Staging is deployed from `main`
   automatically, production after the owner's approval. Migrations run before the new version starts, as the
   pre-deploy step does today. The previous image stays on the host for a rollback.
6. **The host is now Vereino's to run:**
   - sign-in over SSH with keys only;
   - a firewall that opens only 80 and 443 to the internet;
   - automatic security updates;
   - log rotation;
   - disk and memory alerts.

   The nightly encrypted off-site dump (D-039 point 3, `docs/ops/backups.md`) stays the recovery floor. A restore of
   it onto a fresh VPS is drilled before the first real club data.
7. **A bigger plan instead of a new platform:**
   - When memory stays above 75 % for a week, or the disk passes 70 %, production moves to the next plan.
   - When one host no longer holds the clubs (stage 3 of D-034, about 300 clubs), the database moves to its own
     server. A managed cloud is chosen again then.
8. **Before the first real club data** the owner:
   - confirms that the VPS runs in a data centre in Poland;
   - concludes cyber_Folks' processing agreement (umowa powierzenia);
   - records which certifications cyber_Folks holds for the service (ISO 27001 or none);
   - replaces the Railway row P-1 in `docs/compliance/processors.md` with the cyber_Folks row.

## Why

- **Cost.** Two plans, a 4 GB one for staging and a bigger one for production, cost about 140–150 zł a month together
  at the listed prices. Railway would bill about 170–190 zł. The saving at the pilot scale is modest; the real
  difference is headroom. On Railway every GB of memory adds about $10 (about 40 zł) a month, so the listed 16 GB plan
  costs about as much as 2.5 GB there. The cost stays fixed as clubs are added, until a trigger of point 7.
- **Data in Poland and a Polish contract.** The processor is a Polish company. There is no transfer outside the EEA,
  so Railway's open items P-1a (transfer mechanism) and P-1b (DPA signed through DocuSign) fall away. This holds once
  the data centre's location is confirmed (point 8).
- **The move is cheap now.** The app is one image with PostgreSQL and Redis (D-039 point 4), and production holds no
  data yet. A later move would need a restore and a downtime with real clubs on it.

## Risks the owner accepts

- **Running the host is Vereino's work:**
  - updates, disk space, certificates and restarts;
  - incidents at night.

  Railway did these, apart from the app itself.
- **One host is a single point of failure.** If the VPS fails, the clubs are down until it is restored onto a new VPS
  from the nightly dump (RTO in hours, RPO up to 24 hours). Railway's volume backups and point-in-time recovery are
  lost. Archiving the database's write-ahead log off site is a later choice (see *Not decided here*).
- **What cyber_Folks offers is not known yet:**
  - SOC 2 or ISO 27001 (to be recorded, point 8);
  - an SLA;
  - encryption of the disk at rest.

  The dumps are encrypted with `age` before they leave the host either way.
- **No host edge tools.** The edge rules and Under Attack Mode of D-043 point 3 are Railway's and go with it. Until an
  edge proxy exists (D-043 triggers), an attack is answered by the app's limits (#751), then by blocking addresses on
  the host's firewall or the proxy, then by the edge proxy. `RATE_LIMIT_TRUST_PROXY_DEPTH` is measured again behind the
  host's proxy.
- **Staging data stays fictional** (the cost of a second VPS is accepted so that testers never share a host with club
  data).

## Not decided here

| Topic | Where it is settled |
|---|---|
| The plans for production and staging (memory, disk) | the owner, at purchase, from the measured memory of the app and the worker |
| How the maintainers reach the host over SSH (open to chosen addresses, or only through a private network) | the E33 spec |
| The image registry, the deploy step and how a rollback is triggered | the E33 spec |
| Archiving the write-ahead log for point-in-time recovery | the E33 spec proposes; the owner decides |
| The off-site backup bucket and the uptime monitor | P-4 and P-5 in `processors.md` |
| What happens to `railway.toml`, `railway.worker.toml` and `railway.backup.toml` and the Railway parts of `docs/ops/` | rewritten for the VPS in E33; removed when Railway staging is deleted |

## Applied in

- D-039: points 1, 2 and 5 superseded; its status line points here.
- ENG-Q-03: the hosting answer points here.
- Product brief: a D47 row; D39 is marked superseded in part.
- `docs/compliance/processors.md`: P-1 and its open items note that production does not start on Railway.
- Backlog: epic E33 [#934](https://github.com/wladku/Vereino/issues/934) (move hosting to the VPS), its spec story [#935](https://github.com/wladku/Vereino/issues/935) first.

**Sources:**
- the Railway cost view of the staging project (2026-11-29);
- [Railway pricing](https://railway.com/pricing);
- the cyber_Folks plans on whtop.com: [vroot_START!](https://www.whtop.com/amp/plans/cyberfolks.pl/141427), [vroot_RUN!](https://www.whtop.com/amp/plans/cyberfolks.pl/141428), [vroot_JUMP!](https://www.whtop.com/amp/plans/cyberfolks.pl/141430), [vadmin_JUMP!](https://www.whtop.com/amp/plans/cyberfolks.pl/141434).

**To change:** a superseding record approved by the owner.
