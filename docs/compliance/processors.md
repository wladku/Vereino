# Processor and recipient register

> **Status: draft — not approved.** Approved by the product owner on: _(date)_. Next review: _(approval date + 12
> months, or earlier when a processor, region or plan changes)_.

Engineering standards S9.1 and S9.7; GDPR art. 28 (processors) and art. 30(1)(d)–(e) (recipients, transfers). Hosting
facts come from the owner decisions ENG-Q-03, ENG-Q-04 and ENG-Q-05 (epics #460 and #461) and D-047 (own VPS at
cyber_Folks, `.ai/specs/2026-11-29-vereino-own-vps.md`) and the runbooks in
[`docs/ops/`](../ops/). It is not legal advice.

## Roles

| Who | Role | For what |
|---|---|---|
| The club (the pilot club's association) | **controller** (S9.1) | its members', guardians', staff's and renters' data |
| The host — the product owner, who runs and pays for the cyber_Folks VPSes (ENG-Q-03, D-047) | **processor** of the club | runs the instance, the backups and the monitoring; the processors below are the host's **sub-processors** |
| Stripe | **independent controller** for payment data (S9.7, ADR-010) | the club's own Stripe account; Vereino stores no card data (S10.8) |

**Open item P-0 (blocks the pilot data gate):** who signs the data processing agreement with the club is not decided
(ENG-Q-03, epic #461). Until it is signed, the club must not enter real people. The DPA itself is out of scope of this
register (#468). The DPA must list the sub-processors below and the club's right to object to a new one (GDPR art.
28(2), (4)).

## Register

"Confirmed" means the fact comes from an owner decision or a file in this repository; anything taken from a vendor's
public pages and not yet checked against the signed terms is marked **to confirm**. A processor whose region is not
known is an **open item**, never assumed (#468 negative case).

| # | Recipient | Role | Data it can see | Region | Transfer outside the EEA and mechanism | DPA | Review date |
|---|---|---|---|---|---|---|---|
| P-1 | **cyber_Folks** (cyber_Folks S.A., Poland; the contracting entity and its seat **to confirm** against the processing agreement, O-9) — two virtual servers (VPS) of Vereino's own (D-047): `production` (the real data of every club) and `staging` (fictional data only), each running the app, the worker, PostgreSQL 17, Redis, Vault and Caddy with Docker Compose ([`vps.md`](../ops/vps.md)). Replaces Railway, where production never started (**open item P-1c** until the owner records O-9) | sub-processor | everything Vereino stores ([`ropa.md`](ropa.md)) on the production VPS disk, including the Vault data and the uploaded files; container and host logs (journald, 30 days, [`monitoring.md`](../ops/monitoring.md)). Whether the disk is encrypted at rest is **to confirm** (D-047 *Risks*); everything leaving the host is `age`-encrypted first ([`backups.md`](../ops/backups.md)) | **_(O-9: data centre — city and operator, to be recorded by the owner)_**; D-047 requires a data centre in Poland | none expected: a Polish company with a data centre in Poland, so no transfer outside the EEA (D-047 *Why*); **to confirm** with O-9 that support staff and subcontractors with access sit in the EEA. Certifications held for the service: **_(O-9: ISO 27001 / SOC 2 / none — to be recorded by the owner, with the certificate's scope and date)_** | **_(O-9: processing agreement (umowa powierzenia przetwarzania danych osobowych) — date concluded and where the signed copy is kept, to be recorded by the owner)_** | _(on approval)_ |
| P-2 | **Resend** — outbound e-mail (`SYSTEM_EMAIL_PROVIDER`, `RESEND_API_KEY`, [`deploy.md`](../ops/deploy.md)) | sub-processor | recipient address, name in the greeting, subject and body of each message (links, receipts, announcements); delivery status | sending region **`eu-west-1`** (S12.1); where the vendor stores logs and account data is **to confirm** | the vendor is a US company: **open item P-2a** — confirm the mechanism from Resend's DPA | **open item P-2b** — accept Resend's DPA and link it here | _(on approval)_ |
| P-3 | **Stripe** — online payments of charges and orders (`gateway_stripe`, S10.8) | **independent controller** (not a processor) | payer name and e-mail, amount, the charge or order id in `metadata`; card or Przelewy24/BLIK data are entered on Stripe's side only | the contracting entity for a Polish account is **to confirm** when the club's account is opened (Stripe's terms name an EEA entity for EEA accounts) | Stripe's own terms and privacy policy, as controller: **to confirm** at account opening | not applicable (independent controller); the club accepts Stripe's services agreement | at account opening |
| P-4 | **Off-site backup storage** — S3-compatible bucket at a second EU provider ([`backups.md`](../ops/backups.md), ENG-Q-04) | sub-processor | the nightly `pg_dump`, encrypted with `age` before upload; the private key is held only by the owner and a second person, never by the provider | **open item P-4** — the provider is **not chosen yet**; the decision requires an EU region | **open item P-4** — not known until the provider is chosen | **open item P-4** | when chosen |
| P-5 | **Uptime monitor** — HTTP checks and heartbeats ([`monitoring.md`](../ops/monitoring.md), ENG-Q-05) | recipient; a sub-processor only if it sees personal data | the URLs of `/api/healthz`, `/login` and `/p/<club-slug>` and their responses (no personal data on these pages, S8.6); heartbeat pings carry no payload; alert e-mails and phone numbers of the two maintainers | **open item P-5** — the vendor is **not chosen yet** (candidates in [`monitoring.md`](../ops/monitoring.md)); prefer an EU data region | **open item P-5** | **open item P-5** — needed only if it can see personal data | when chosen |
| P-6 | **Tailscale** (Tailscale Inc.) — the private network that alone reaches SSH on both VPSes; CI joins it with an ephemeral, tagged auth key (Q-H02 (a), [`vps.md`](../ops/vps.md) → *Access*) | recipient of the maintainers' data only; **not** a sub-processor of club data | the maintainers' accounts (login, e-mail), their devices' names, operating systems, addresses and connection times; the traffic itself is end-to-end encrypted (WireGuard) between the devices and is not visible to Tailscale. No club data passes its coordination servers | the coordination service's location is **to confirm** (the vendor is a US company) | **open item P-6** — record the vendor's transfer mechanism for the maintainers' data (its terms or DPA); it concerns the host's own staff, not the clubs, so the club's DPA does not list it | not needed for club data; the maintainers accept the vendor's terms | when the account changes |

### Recipients that are not processors of the host

| Recipient | Basis | What they receive |
|---|---|---|
| The club's accountant or bookkeeping office | the club's own engagement (club spec Q-034) | exports of payments, cash receipts and handovers, as the club decides |
| The club's bank | the club's own account | nothing from Vereino; the treasurer imports the bank's statement file into Vereino (`payments_bank_imports`) |
| Public authorities (UODO, tax office, courts) | legal obligation, on request | only what the request requires; entered in the data-subject or breach register when it concerns a person |

### Not recipients

- **GitHub** holds the source code, issues and CI logs. Staging uses synthetic data only (S15.10) and runbooks forbid
  copying production data there; no personal data of club members goes to GitHub.
- **GitHub Container Registry (GHCR)** holds the release images (`ghcr.io/wladku/vereino-*`, D-047, DD-H09). The images
  hold code only, no personal data; the hosts only pull from it. GitHub is no new processor of club data.
- **Open Mercato** is installed software running on the VPS (P-1); its vendor receives no data.
- **HashiCorp Vault** (the per-club encryption keys, #740) is installed software running as a container on the VPS
  (P-1); HashiCorp receives no data, so it is no recipient ([`key-store.md`](../ops/key-store.md)).
- **Railway** ran staging only, with fictional data (D-039, D-047); production never started there. It is no
  recipient of club data and leaves this register for good when the Railway project is deleted (VPS spec phase 5,
  #1037). Its former open items P-1a and P-1b are closed as not applicable.
- No analytics, error-tracking, tracing or log vendor is used in 1.0 (ENG-Q-05, S15.3, S9.9). Adding one is a spec
  change and a new row here before it receives data.
- No edge proxy (CDN, WAF or DDoS service) sits in front of `vereino.org` (D-043, #739). One terminates TLS and sees
  every request, so when a trigger of D-043 fires it becomes the next row here, with its DPA signed and the clubs told,
  before it carries real traffic ([`edge-proxy.md`](../ops/edge-proxy.md) → *Make it a sub-processor first*).
- Social sign-in (`.ai/specs/2026-10-27-vereino-social-sign-in.md`) is not enabled in 1.0; each identity provider
  becomes a row here when it is.

## Open items

| Id | What | Who | Blocks |
|---|---|---|---|
| P-0 | Decide who signs the DPA with the club and sign it | product owner, club board | pilot data gate |
| P-1a, P-1b | ~~Railway: upgrade to Pro (D-039), confirm the region's location and the transfer mechanism, sign the standard DPA, turn on volume backups and PITR, require two-factor sign-in, decide who is a member of the workspace that holds production~~ **Closed as not applicable:** production does not start on Railway (D-047); Railway held fictional staging data only | product owner | — |
| P-1c | cyber_Folks (VPS, D-047, owner action O-9 of the VPS spec): confirm the data centre is in Poland, conclude the processing agreement (umowa powierzenia), record the certifications held for the service, and fill the three _(O-9: …)_ placeholders of row P-1; also confirm whether the disk is encrypted at rest and where support staff with access sit. Gates the purchase of the production VPS (Q-H08) | product owner | production VPS purchase, pilot data gate |
| P-2a, P-2b | Resend: confirm storage location, the transfer mechanism, accept the DPA | product owner | pilot data gate |
| P-3 | Stripe: record the contracting entity and terms when the club's account is opened | club treasurer, product owner | online payments |
| P-4 | Choose the backup provider (EU region), record region and DPA | product owner | first production backup |
| P-5 | Choose the uptime monitor, record region; decide whether it is a processor | product owner | production monitoring |
| P-6 | Tailscale: record the location of the coordination service and the transfer mechanism for the maintainers' data | product owner | — (no club data) |

## How to change this register

A new processor, a new region or a plan change is a pull request that edits this file before the change goes live,
updates the review date, and informs the club (art. 28(2)).
