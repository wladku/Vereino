# Policy of the app, worker and scheduler token (#740, BR-K2): read and create tenant DEKs, nothing else. The platform
# adapter creates a DEK with check-and-set 0 and reads it; it never updates or deletes one (docs/ops/key-store.md).
path "secret/data/tenant_key_*" {
  capabilities = ["create", "read"]
}

# The instance's VAPID key pair of push notifications (web push spec DD-WP05, Q-WP02 item 4; #1123): read only; the
# operator writes it with `web_push vapid init` under the key-admin token.
path "secret/data/web_push_vapid" {
  capabilities = ["read"]
}
