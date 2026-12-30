# Key store of the tenants' data-encryption keys (#740, `.ai/specs/2026-11-26-vereino-key-store-and-key-inventory.md`,
# DD-K01, DD-K09). One HashiCorp Vault node with integrated (Raft) storage on a Railway volume mounted at /vault/data,
# reachable only on the Railway private network. The entry script unseals it after every restart from two of the
# three Shamir shares (VAULT_UNSEAL_KEY_1, VAULT_UNSEAL_KEY_2: sealed variables of this service only). Setup, policies,
# tokens, rotation and monitoring: docs/ops/key-store.md. Base image pinned by digest (S14.2); bump tag and digest
# together.
# Build context is this directory (`docker build docker/vault`; Railway: Root Directory `docker/vault`), not the
# repository root: Railway built the root `Dockerfile` for a service whose Dockerfile path named this file (#1326).
FROM hashicorp/vault:2.2.3@sha256:df86384e9c87a4b5fdabfd7440a2f00ca5689cbc78742278d53900dec781bf0f

# Since 2.0 the base image runs as `vault`. The entry script must start as root to take over the volume, which Railway
# mounts owned by root; the upstream entrypoint then runs the server as `vault`.
USER root

COPY vault.hcl /vault/config/vault.hcl
# Policies for the setup shell (docs/ops/key-store.md); outside /vault/config, which the server loads as config.
COPY policies/ /vault/policies/
COPY vereino-vault-entry.sh /usr/local/bin/vereino-vault-entry.sh
# COPY keeps the checkout's file modes: a checkout made with umask 077 would leave the config and policies unreadable for
# the `vault` user the server drops to (`open /vault/config/vault.hcl: permission denied`, #1110). The build runs as root.
RUN chmod 0644 /vault/config/vault.hcl \
    && chmod -R a+rX /vault/policies \
    && chmod 0755 /usr/local/bin/vereino-vault-entry.sh

# The listener has no TLS (Railway's private network is WireGuard-encrypted, D-039); the CLI inside the container talks
# to the local listener. VAULT_API_ADDR is overridden per environment with the service's private domain.
# SKIP_SETCAP: mlock is disabled for Raft storage (vault.hcl), so the image need not grant IPC_LOCK.
ENV VAULT_ADDR=http://127.0.0.1:8200 \
    SKIP_SETCAP=1 \
    VAULT_API_ADDR=http://vault.railway.internal:8200 \
    VAULT_CLUSTER_ADDR=http://127.0.0.1:8201

EXPOSE 8200
ENTRYPOINT ["/usr/local/bin/vereino-vault-entry.sh"]
