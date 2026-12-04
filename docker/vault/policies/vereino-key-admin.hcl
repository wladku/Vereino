# Policy of the operator token (VAULT_ADMIN_TOKEN / VEREINO_KEY_IMPORT_VAULT_TOKEN, #740, DD-K05): import, inspect and
# delete tenant DEKs from a shell run. Held in the password manager only, never stored as a Railway variable.
path "secret/data/tenant_key_*" {
  capabilities = ["create", "read"]
}

path "secret/metadata/tenant_key_*" {
  capabilities = ["read", "delete"]
}

path "secret/metadata/" {
  capabilities = ["list"]
}

# `yarn mercato web_push vapid init [--rotate]` (web push spec DD-WP05; #1123): create the VAPID pair (check-and-set 0)
# or replace it on rotation, and read its public key back.
path "secret/data/web_push_vapid" {
  capabilities = ["create", "read", "update"]
}
