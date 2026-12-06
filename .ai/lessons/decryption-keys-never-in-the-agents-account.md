---
title: "A decryption key never lives in the account that runs the autonomous agents"
modules: ["platform"]
areas: ["architecture"]
topics: ["backups", "age-identity", "agents", "secrets"]
---

# A decryption key never lives in the account that runs the autonomous agents

**Context**: On 2026-12-05 (#855) the private age key of the staging backups was stored in an environment file in the
build host's agent account, next to the staging hosting token, because "staging holds only fictional data". The
security report over the merges since 2026-11-29 (M-15, #1208, #1223) flagged it: the same account runs agents that
read untrusted issue and pull request text, and a staging dump can hold real contact data (each pilot club's first
administrator is the coach's own address). The owner reversed the decision on 2026-12-06 (#1240).

**Problem**: Anything the agents' account can read, a prompt-injected or compromised agent session can read too. A
"test-only" key next to a hosting token turns one injected prompt into a readable dump, and "staging is fictional"
stops being true the day a real person signs in there.

**Rule**: Decryption keys (age identities, Vault unseal shares, signing keys) live in the password managers and are
used only in an account the agents do not run as. An agent may prepare a drill and read its output; the owner
supplies the key, runs the decrypting step and deletes the key file. `scripts/backup-restore.mjs` refuses an
identity file another account can read, so a drill run in a separate account cannot leave the key readable by the
agents' account. Run logs and docs name secret files by role, never by path or token shape.

**Applies to**: `docs/ops/backups.md` (*Staging drill key*, *Restore drill*, host restore), `scripts/backup-restore.mjs`,
any future drill or release step that needs a private key (Android upload key, Vault shares).
