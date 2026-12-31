# Base images are pinned by digest (engineering standards S14.8, #463); Renovate (`docker:pinDigests`) moves tag and
# digest together. The deployed `runner` stage runs as the non-root `omuser`; `yarn dockerfiles:check` (in `yarn verify`)
# fails on an unpinned base or a root final stage.
#
# Vereino Enterprise (enterprise package spec DD-E12, #713, #1056): no secret ever enters this build. The private
# package arrives as a named build context that replaces the `enterprise-source` stage below: the maintainer (or CI)
# fetches `wladku/vereino-enterprise` at a full 40-character commit SHA outside Docker, with the read-only token on that
# machine only, into `<dir>/enterprise` without `.git`, and builds with
# `--build-context enterprise-source=<dir> --build-arg ENTERPRISE_REF=<that sha>` (`docs/ops/deploy.md`, "Building an
# Enterprise image"). The builder then overlays `@vereino/enterprise` and builds with `NEXT_PUBLIC_VEREINO_ENTERPRISE=true`,
# and refuses a build where the argument and the context disagree. The Dockerfile uses no `RUN --mount` other than
# `type=cache`, because Railway rejects every other mount type (`yarn dockerfiles:check`). Without the context the stage
# below yields an empty folder and every other stage does exactly what it did before.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS enterprise-source

RUN mkdir -p /enterprise

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS builder

ARG ENTERPRISE_REF=
# `true` only in the Railway staging image (#1729): build without a registered Enterprise module the package lacks.
ARG ENTERPRISE_SKIP_MISSING_MODULES=
ENV NEXT_TELEMETRY_DISABLED=1 \
    PATH=/app/packages/app/node_modules/.bin:/app/node_modules/.bin:$PATH \
    NEXT_PUBLIC_VEREINO_ENTERPRISE=${ENTERPRISE_REF:+true}
ARG OPEN_MERCATO_DOCKER_REGISTRY_HOST=host.docker.internal
ARG NEXT_PUBLIC_DOCUMENTS_COLLAB_URL
ENV NEXT_PUBLIC_DOCUMENTS_COLLAB_URL=${NEXT_PUBLIC_DOCUMENTS_COLLAB_URL}

WORKDIR /app

RUN apk add --no-cache python3 make g++ ca-certificates openssl
RUN corepack enable

COPY package.json yarn.lock .yarnrc.yml ./
# Local patches of platform packages (`patch:` resolutions in package.json, CONTRIBUTING.md "Local patches")
COPY .yarn/patches .yarn/patches
# Workspace manifests first, so dependency installation stays cached until they change
COPY packages/app/package.json packages/app/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/ui/package.json packages/ui/package.json
# Root postinstall links framework sources for the agent guides; it must exist before yarn install
COPY scripts/link-framework-sources.mjs scripts/link-framework-sources.mjs
# The Enterprise overlay (DD-E12): the package from the `enterprise-source` context (an empty folder without it) and its
# script. `ENTERPRISE_REF` and the context must come together, and the ref must be a full commit SHA.
COPY --from=enterprise-source /enterprise /enterprise-src
COPY scripts/enterprise-overlay.mjs scripts/enterprise-overlay.mjs
RUN if [ -n "$ENTERPRISE_REF" ]; then \
      if ! printf '%s' "$ENTERPRISE_REF" | grep -Eq '^[0-9a-f]{40}$'; then \
        echo "ENTERPRISE_REF must be a full 40-character commit SHA, got: $ENTERPRISE_REF" >&2; exit 1; \
      fi; \
      if [ ! -f /enterprise-src/package.json ]; then \
        echo "ENTERPRISE_REF is set but no Enterprise sources reached the build (--build-context enterprise-source=<dir holding enterprise/>)" >&2; exit 1; \
      fi; \
    elif [ -f /enterprise-src/package.json ]; then \
      echo "Enterprise sources reached the build without ENTERPRISE_REF; pass the commit SHA they were fetched at" >&2; exit 1; \
    fi
RUN if grep -Eq 'http://(localhost|127\\.0\\.0\\.1):' .yarnrc.yml; then \
      sed \
        -e "s#http://localhost:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        -e "s#http://127.0.0.1:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        .yarnrc.yml > .yarnrc.yml.container; \
      if ! grep -Eq '^checksumBehavior:' .yarnrc.yml.container; then \
        printf '\nchecksumBehavior: update\n' >> .yarnrc.yml.container; \
      fi; \
      mv .yarnrc.yml.container .yarnrc.yml; \
    fi
# With the package, `enterprise-overlay.mjs` patches the app manifest, installs and checks that the lockfile resolves no
# third-party package the public lockfile does not; the patched manifest and lockfile are kept for `COPY . .` below.
# Without it the install is immutable: a yarn.lock that does not match the manifests stops the build. The exception is a
# local registry (the rewrite above), whose packages have other checksums.
RUN if [ -f /enterprise-src/package.json ]; then \
      mv /enterprise-src packages/enterprise \
      && node scripts/enterprise-overlay.mjs \
      && mkdir -p /enterprise-overlay \
      && cp packages/app/package.json yarn.lock /enterprise-overlay/; \
    elif grep -Eq '^checksumBehavior: update' .yarnrc.yml; then \
      yarn install --no-immutable; \
    else \
      yarn install --immutable; \
    fi
# What the runner needs of the package: its manifest and sources (an empty folder in a public build).
RUN mkdir -p /enterprise-image \
 && if [ -d packages/enterprise ]; then cp -R packages/enterprise/package.json packages/enterprise/src /enterprise-image/; fi

COPY . .
# `COPY . .` brings back the public app module folders the overlay removed before (it ran when only the manifests were
# here); drop again every public module the package ships, so the package's own files win (#1750).
RUN if [ -d /enterprise-overlay ]; then \
      cp /enterprise-overlay/package.json packages/app/package.json \
      && cp /enterprise-overlay/yarn.lock yarn.lock \
      && node --input-type=module -e "import { dropShadowedAppModules } from './scripts/enterprise-overlay.mjs'; console.log('removed shadowed public modules: ' + (dropShadowedAppModules('.').join(', ') || 'none'))"; \
    fi
# A module `modules.ts` registers from the package but the package lacks would fail `yarn generate` without a reason:
# fail here naming it, or (staging image only) build without it (#1729).
RUN if [ -d /enterprise-overlay ]; then \
      if [ "$ENTERPRISE_SKIP_MISSING_MODULES" = true ]; then \
        node scripts/enterprise-switch.mjs --skip-missing; \
      else \
        node scripts/enterprise-switch.mjs; \
      fi; \
    fi
RUN yarn generate
RUN NODE_ENV=production yarn build

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS dev

ENV NODE_ENV=development \
    NEXT_TELEMETRY_DISABLED=1 \
    PATH=/app/packages/app/node_modules/.bin:/app/node_modules/.bin:$PATH
ARG OPEN_MERCATO_DOCKER_REGISTRY_HOST=host.docker.internal

WORKDIR /app

RUN apk add --no-cache python3 make g++ ca-certificates openssl
RUN corepack enable

COPY package.json yarn.lock .yarnrc.yml ./
# Local patches of platform packages (`patch:` resolutions in package.json, CONTRIBUTING.md "Local patches")
COPY .yarn/patches .yarn/patches
# Workspace manifests first, so dependency installation stays cached until they change
COPY packages/app/package.json packages/app/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/ui/package.json packages/ui/package.json
# Root postinstall links framework sources for the agent guides; it must exist before yarn install
COPY scripts/link-framework-sources.mjs scripts/link-framework-sources.mjs
RUN if grep -Eq 'http://(localhost|127\\.0\\.0\\.1):' .yarnrc.yml; then \
      sed \
        -e "s#http://localhost:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        -e "s#http://127.0.0.1:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        .yarnrc.yml > .yarnrc.yml.container; \
      if ! grep -Eq '^checksumBehavior:' .yarnrc.yml.container; then \
        printf '\nchecksumBehavior: update\n' >> .yarnrc.yml.container; \
      fi; \
      mv .yarnrc.yml.container .yarnrc.yml; \
    fi
# Immutable except with a local registry, as in the builder stage.
RUN if grep -Eq '^checksumBehavior: update' .yarnrc.yml; then yarn install --no-immutable; else yarn install --immutable; fi

COPY . .

COPY docker/scripts/dev-entrypoint.sh /app/docker/scripts/dev-entrypoint.sh
COPY docker/scripts/init-or-migrate.sh /app/docker/scripts/init-or-migrate.sh
COPY packages/app/scripts/dev-encryption-preflight.mjs /app/docker/scripts/encryption-preflight.mjs
COPY docker/scripts/mcp-entrypoint.sh /app/docker/scripts/mcp-entrypoint.sh
RUN chmod +x /app/docker/scripts/dev-entrypoint.sh
RUN chmod +x /app/docker/scripts/init-or-migrate.sh
RUN chmod +x /app/docker/scripts/mcp-entrypoint.sh

EXPOSE 3000 4101
CMD ["/bin/sh", "/app/docker/scripts/dev-entrypoint.sh"]

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS runner

ARG CONTAINER_PORT=3000
ARG DOCUMENTS_COLLAB_PORT=4101
ARG OPEN_MERCATO_DOCKER_REGISTRY_HOST=host.docker.internal
# Chromium backs the Documents PDF export (puppeteer-core). Build with
# --build-arg INSTALL_CHROMIUM=1 to include it; PDF export otherwise returns 503.
ARG INSTALL_CHROMIUM=0
# Enterprise (DD-E12): the CLI processes (pre-deploy, worker) read `src/modules.ts` at run time, so they need the same
# switch the build had; empty without `ENTERPRISE_REF`.
ARG ENTERPRISE_REF=

ENV NODE_ENV=production \
    DEMO_MODE=false \
    NEXT_TELEMETRY_DISABLED=1 \
    PATH=/app/packages/app/node_modules/.bin:/app/node_modules/.bin:$PATH \
    PORT=${CONTAINER_PORT} \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium \
    NEXT_PUBLIC_VEREINO_ENTERPRISE=${ENTERPRISE_REF:+true}

WORKDIR /app

# The base image lags behind Alpine's fixes for BusyBox, and its npm is never run here (Yarn and Node start everything):
# take the patched packages and drop npm, so a scan reports only what this image uses (docs/ops/security-scans.md).
RUN apk upgrade --no-cache busybox busybox-binsh ssl_client \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

RUN if [ "$INSTALL_CHROMIUM" = "1" ]; then \
      apk add --no-cache ca-certificates chromium openssl; \
    else \
      apk add --no-cache ca-certificates openssl; \
    fi
# Yarn is prepared at build time into a Corepack home every user reads (#961): the image runs as `omuser`, and with
# Corepack's default home (root's `~/.cache`) each start of the app, the worker and the pre-deploy step downloaded Yarn
# from `repo.yarnpkg.com` again. `COREPACK_ENABLE_NETWORK=0` (set after the install) makes a missing Yarn fail at once
# instead of reaching the registry, so no start depends on egress (proved by `scripts/image-smoke.sh`).
ENV COREPACK_HOME=/usr/local/share/corepack
RUN corepack enable

COPY package.json yarn.lock .yarnrc.yml ./
# Local patches of platform packages (`patch:` resolutions in package.json, CONTRIBUTING.md "Local patches")
COPY .yarn/patches .yarn/patches
RUN corepack install \
 && chmod -R a+rX "$COREPACK_HOME"
ENV COREPACK_ENABLE_NETWORK=0
# Workspace manifests first, so dependency installation stays cached until they change
COPY packages/app/package.json packages/app/package.json
COPY packages/core/package.json packages/core/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/ui/package.json packages/ui/package.json
# Root postinstall links framework sources for the agent guides; it must exist before yarn install
COPY scripts/link-framework-sources.mjs scripts/link-framework-sources.mjs
# Enterprise (DD-E12): the builder's patched app manifest and lockfile, and the package (manifest and sources). In a
# public build the builder's manifest and lockfile are the ones copied above and `/enterprise-image` is empty. The
# package is moved under `/app` (which `chown -R omuser` covers below), a move `dockerfiles:check` cannot follow, so its
# copy names the owner itself: uid 1001 is `omuser` (#1184).
COPY --from=builder /app/packages/app/package.json packages/app/package.json
COPY --from=builder /app/yarn.lock yarn.lock
COPY --from=builder --chown=1001:1001 /enterprise-image /enterprise-image
RUN if [ -f /enterprise-image/package.json ]; then mv /enterprise-image packages/enterprise; else rmdir /enterprise-image; fi
RUN if grep -Eq 'http://(localhost|127\\.0\\.0\\.1):' .yarnrc.yml; then \
      sed \
        -e "s#http://localhost:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        -e "s#http://127.0.0.1:#http://${OPEN_MERCATO_DOCKER_REGISTRY_HOST}:#g" \
        .yarnrc.yml > .yarnrc.yml.container; \
      if ! grep -Eq '^checksumBehavior:' .yarnrc.yml.container; then \
        printf '\nchecksumBehavior: update\n' >> .yarnrc.yml.container; \
      fi; \
      mv .yarnrc.yml.container .yarnrc.yml; \
    fi
RUN yarn workspaces focus @vereino/app --production
# The shared packages (`@vereino/ui`, `@vereino/db`) declare React and MikroORM as peer dependencies, which the app
# provides; a production install puts them only into `packages/app/node_modules`. Every `yarn mercato` process (the
# pre-deploy script, `yarn start`, the worker) loads their source outside the Next bundle, and Node resolves a package
# imported from `packages/<name>/src` by walking up to `packages/node_modules`: link it to the app's, so their peers
# resolve to the app's single copy (#727; checked by `scripts/image-smoke.sh`).
RUN ln -s app/node_modules packages/node_modules
# Enterprise (DD-E12): the overlaid package must resolve from the app, or the server would refuse to start.
RUN if [ -n "$ENTERPRISE_REF" ]; then \
      node -e "require.resolve('@vereino/enterprise/package.json', { paths: ['/app/packages/app'] })"; \
    fi

COPY --from=builder /app/packages/app/.mercato ./packages/app/.mercato
COPY --from=builder /app/packages/app/public ./packages/app/public
COPY --from=builder /app/packages/app/src ./packages/app/src
COPY --from=builder /app/packages/app/types ./packages/app/types
COPY --from=builder /app/packages/app/next.config.ts ./packages/app/next.config.ts
COPY --from=builder /app/packages/app/postcss.config.mjs ./packages/app/postcss.config.mjs
COPY --from=builder /app/packages/app/components.json ./packages/app/components.json
COPY --from=builder /app/packages/app/tsconfig.json ./packages/app/tsconfig.json
COPY --from=builder /app/packages/app/scripts ./packages/app/scripts
COPY --from=builder /app/packages/core/src ./packages/core/src
COPY --from=builder /app/packages/db/src ./packages/db/src
COPY --from=builder /app/packages/ui/src ./packages/ui/src
COPY --from=builder /app/scripts ./scripts
COPY docker/scripts/init-or-migrate.sh /app/docker/scripts/init-or-migrate.sh
COPY packages/app/scripts/dev-encryption-preflight.mjs /app/docker/scripts/encryption-preflight.mjs
# Used by the optional `mcp` service (compose profile `agents`).
COPY docker/scripts/mcp-entrypoint.sh /app/docker/scripts/mcp-entrypoint.sh
RUN chmod +x /app/docker/scripts/init-or-migrate.sh
RUN chmod +x /app/docker/scripts/mcp-entrypoint.sh
# The stack of a host of Vereino's own (VPS spec DD-H02): `vereino-deploy` extracts `/app/deploy/vps` from the image it
# deploys, so the Compose file and the Caddyfile always match the release. The attachments volume is mounted at
# `packages/app/storage`; the directory exists in the image so a new named volume takes the owner `omuser` below.
COPY deploy/vps /app/deploy/vps
RUN mkdir -p /app/packages/app/storage

RUN adduser -D -u 1001 omuser \
 && chown -R omuser:omuser /app

USER omuser

EXPOSE ${CONTAINER_PORT} ${DOCUMENTS_COLLAB_PORT}
CMD ["yarn", "start"]
