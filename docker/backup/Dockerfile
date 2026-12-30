# Job image of the nightly off-site backup (engineering standards S15.7, issue #464) and of the restore drill,
# including the key-store (Vault) snapshot after the dump and its restore (#740, DD-K10; Node's fetch, no Vault CLI),
# and the uploaded-files archive (`tar`, BusyBox; VPS spec DD-H15, #956). On a host of Vereino's own it also runs the
# host check `scripts/vps-host-check.mjs` (DD-H16; the host has no Node). It holds only these scripts, their shared
# helper, the operations-signal helper of the E18-S04 alerts (#465, #519; dependency-free, kept at its repository path so the documented `node packages/app/scripts/vereino-ops-signal.mjs …`
# also runs in the job's shell), the age recipients file and the binaries they call: pg_dump/pg_restore/psql 17
# (PostgreSQL client), age (encryption) and rclone (S3-compatible upload). No application code and no npm dependency. Base image pinned by digest (S14.2); bump tag and digest together.
# Build context is this directory (`docker build docker/backup`; Railway: Root Directory `docker/backup`), not the
# repository root: Railway built the root `Dockerfile` for a service whose Dockerfile path named this file (#1326, #1328).
# The scripts under `scripts/` and `packages/` here are byte-for-byte mirrors of the repository files at the same paths;
# never edit them, run `node scripts/check-dockerfiles.mjs --write` after changing a source (`dockerfiles:check` fails
# on a stale mirror and on a COPY source outside this directory).
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f

# The base image lags behind Alpine's fixes for BusyBox, and its npm is never run here (the job runs plain Node scripts):
# take the patched packages and drop npm, so a scan reports only what this image uses (docs/ops/security-scans.md).
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx
RUN apk add --no-cache postgresql17-client age rclone ca-certificates

WORKDIR /backup
COPY scripts/backup-common.mjs scripts/backup-dump.mjs scripts/backup-restore.mjs scripts/vps-host-check.mjs ./scripts/
COPY packages/app/scripts/vereino-ops-signal.mjs ./packages/app/scripts/vereino-ops-signal.mjs
COPY age-recipients.txt ./docker/backup/age-recipients.txt
# COPY keeps the checkout's file modes: a checkout made with umask 077 would leave the files unreadable for `node` (#924).
RUN chmod -R a+rX /backup

USER node
CMD ["node", "scripts/backup-dump.mjs"]
