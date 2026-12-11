// Key-store spec #740 (unit part, REQ-K07, DD-K02, DD-K05, DD-K11, DD-K12): paths, fingerprints, Vault answers, the
// import decision, the command arguments and the fail-closed write rule.
import { describe, expect, it } from '@jest/globals'
import { createHash, randomBytes } from 'node:crypto'
import {
  checkStoredValue,
  grantsDelete,
  guardedKeys,
  importDecision,
  importEnvProblem,
  isDek,
  isSealedEmptyString,
  isTenantId,
  keyFingerprint,
  keyMetadataDir,
  kvMount,
  listedKeyNames,
  orphanKeys,
  parseEncryptionKeysArgs,
  parseHealth,
  parseKeyRead,
  readKeyStoreMode,
  selectTenants,
  strayAliasKeys,
  tallyRow,
  tenantIdOfKeyName,
  tenantKeyPaths,
  tokenExpiry,
  unencryptedWrites,
} from '../key-store'

const TENANT = '0b6f2f4e-2d1c-4c3a-9d7e-1a2b3c4d5e6f'
const OTHER = '9f8e7d6c-5b4a-4321-8fed-cba987654321'
const KEY = randomBytes(32).toString('base64')

describe('readKeyStoreMode', () => {
  it('defaults to derived and accepts the two modes only', () => {
    expect(readKeyStoreMode(undefined)).toBe('derived')
    expect(readKeyStoreMode('  ')).toBe('derived')
    expect(readKeyStoreMode(' vault ')).toBe('vault')
    expect(readKeyStoreMode('derived')).toBe('derived')
    expect(readKeyStoreMode('kms')).toBeNull()
  })
})

describe('paths', () => {
  it('derives the mount from the data path', () => {
    expect(kvMount(undefined)).toBe('secret')
    expect(kvMount('/secret/data/')).toBe('secret')
    expect(kvMount('kv/vereino/data')).toBe('kv/vereino')
    expect(kvMount('secret')).toBeNull()
  })

  it('builds the data and metadata paths of a tenant key', () => {
    expect(tenantKeyPaths('secret/data', TENANT.toUpperCase())).toEqual({
      data: `secret/data/tenant_key_${TENANT}`,
      metadata: `secret/metadata/tenant_key_${TENANT}`,
    })
    expect(tenantKeyPaths('secret', TENANT)).toBeNull()
    expect(tenantKeyPaths('secret/data', 'system:auth:user')).toBeNull()
    expect(keyMetadataDir(undefined)).toBe('secret/metadata/')
    expect(keyMetadataDir('nope')).toBeNull()
  })

  it('reads tenant ids from key names', () => {
    expect(isTenantId(TENANT)).toBe(true)
    expect(tenantIdOfKeyName(`tenant_key_${TENANT.toUpperCase()}`)).toBe(TENANT)
    expect(tenantIdOfKeyName('tenant_key_system:x')).toBeNull()
    expect(tenantIdOfKeyName('other')).toBeNull()
  })
})

describe('keys', () => {
  it('fingerprints like the platform and recognises a 32-byte key', () => {
    expect(keyFingerprint(KEY)).toBe(createHash('sha256').update(KEY).digest('hex').slice(0, 12))
    expect(isDek(KEY)).toBe(true)
    expect(isDek(randomBytes(16).toString('base64'))).toBe(false)
    expect(isDek('not base64!')).toBe(false)
    expect(isDek(42)).toBe(false)
  })

  it('parses KV v2 reads', () => {
    expect(parseKeyRead(200, { data: { data: { key: KEY }, metadata: { version: 3 } } })).toEqual({
      state: 'stored',
      key: KEY,
      version: 3,
    })
    expect(parseKeyRead(200, { data: { data: { key: KEY } } })).toEqual({ state: 'stored', key: KEY, version: null })
    expect(parseKeyRead(200, { data: null })).toEqual({ state: 'invalid' })
    expect(parseKeyRead(200, [])).toEqual({ state: 'invalid' })
    expect(parseKeyRead(404, null)).toEqual({ state: 'missing' })
    expect(parseKeyRead(403, null)).toEqual({ state: 'denied' })
    expect(parseKeyRead(503, null)).toBeNull()
    expect(parseKeyRead(400, null)).toBeNull()
  })

  it('never overwrites a stored key on import', () => {
    expect(importDecision(KEY, { state: 'missing' })).toBe('import')
    expect(importDecision(KEY, { state: 'stored', key: KEY, version: 1 })).toBe('present')
    expect(importDecision(KEY, { state: 'stored', key: randomBytes(32).toString('base64'), version: 1 })).toBe(
      'conflict',
    )
    expect(importDecision(KEY, { state: 'invalid' })).toBe('conflict')
  })
})

describe('Vault answers', () => {
  it('maps health codes', () => {
    expect(parseHealth(200)).toBe('ready')
    expect(parseHealth(429)).toBe('standby')
    expect(parseHealth(501)).toBe('uninitialized')
    expect(parseHealth(503)).toBe('sealed')
    expect(parseHealth(null)).toBe('unreachable')
    expect(parseHealth(500)).toBe('unreachable')
  })

  it('reads the token expiry and warns 30 days ahead', () => {
    const now = new Date('2026-11-28T00:00:00Z')
    expect(tokenExpiry({ data: { expire_time: '2027-11-28T00:00:00Z' } }, now)).toEqual({
      expiresAt: '2027-11-28T00:00:00.000Z',
      daysLeft: 365,
      expiringSoon: false,
    })
    expect(tokenExpiry({ data: { expire_time: '2026-12-20T00:00:00Z' } }, now).expiringSoon).toBe(true)
    expect(tokenExpiry({ data: { expire_time: null } }, now)).toEqual({
      expiresAt: null,
      daysLeft: null,
      expiringSoon: false,
    })
    expect(tokenExpiry({ data: { expire_time: 'soon' } }, now).expiringSoon).toBe(true)
    expect(tokenExpiry(null, now).expiringSoon).toBe(true)
  })

  it('reads delete capabilities', () => {
    expect(grantsDelete({ 'secret/metadata/x': ['read', 'delete'] }, 'secret/metadata/x')).toBe(true)
    expect(grantsDelete({ capabilities: ['root'] }, 'secret/metadata/x')).toBe(true)
    expect(grantsDelete({ capabilities: ['read'] }, 'secret/metadata/x')).toBe(false)
    expect(grantsDelete(null, 'p')).toBe(false)
  })

  it('lists key names and finds orphans', () => {
    expect(listedKeyNames({ data: { keys: [`tenant_key_${TENANT}`, 7] } })).toEqual([`tenant_key_${TENANT}`])
    expect(listedKeyNames({})).toEqual([])
    expect(
      orphanKeys([`tenant_key_${OTHER}`, `tenant_key_${TENANT}`, 'tenant_key_system:x'], new Set([TENANT])),
    ).toEqual([OTHER])
  })
})

describe('parseEncryptionKeysArgs', () => {
  it('accepts one target per action', () => {
    expect(parseEncryptionKeysArgs(['status', '--all'])).toEqual({
      action: 'status',
      target: { kind: 'all' },
      dryRun: false,
      reencrypt: false,
    })
    expect(parseEncryptionKeysArgs(['import-derived', '--club', 'tsv', '--dry-run'])).toEqual({
      action: 'import-derived',
      target: { kind: 'club', slug: 'tsv' },
      dryRun: true,
      reencrypt: false,
    })
    expect(parseEncryptionKeysArgs(['verify', '--tenant', TENANT.toUpperCase()])).toEqual({
      action: 'verify',
      target: { kind: 'tenant', tenantId: TENANT },
      dryRun: false,
      reencrypt: false,
    })
    expect(parseEncryptionKeysArgs(['sync-maps', '--all', '--dry-run', '--reencrypt'])).toEqual({
      action: 'sync-maps',
      target: { kind: 'all' },
      dryRun: true,
      reencrypt: true,
    })
  })

  it('names the first problem', () => {
    expect(parseEncryptionKeysArgs([])).toEqual({ error: 'Missing action' })
    expect(parseEncryptionKeysArgs(['rotate'])).toEqual({ error: 'Unknown action rotate' })
    expect(parseEncryptionKeysArgs(['status', '--club'])).toEqual({ error: '--club needs a value' })
    expect(parseEncryptionKeysArgs(['status', '--tenant', '--all'])).toEqual({ error: '--tenant needs a value' })
    expect(parseEncryptionKeysArgs(['status', '--tenant', 'x'])).toEqual({
      error: '--tenant must be a tenant id (UUID)',
    })
    expect(parseEncryptionKeysArgs(['status', '--force'])).toEqual({ error: 'Unknown option --force' })
    expect(parseEncryptionKeysArgs(['status'])).toEqual({
      error: 'Give exactly one of --all, --club <slug>, --tenant <id>',
    })
    expect(parseEncryptionKeysArgs(['status', '--all', '--club', 'a'])).toEqual({
      error: 'Give exactly one of --all, --club <slug>, --tenant <id>',
    })
    expect(parseEncryptionKeysArgs(['verify', '--all', '--dry-run'])).toEqual({
      error: '--dry-run is accepted by import-derived and sync-maps only',
    })
    expect(parseEncryptionKeysArgs(['verify', '--all', '--reencrypt'])).toEqual({
      error: '--reencrypt is accepted by sync-maps only',
    })
  })
})

describe('selectTenants', () => {
  const tenants = [
    { tenantId: TENANT, slug: 'tsv' },
    { tenantId: OTHER, slug: null },
  ]
  it('selects by target', () => {
    expect(selectTenants({ kind: 'all' }, tenants)).toEqual(tenants)
    expect(selectTenants({ kind: 'club', slug: 'tsv' }, tenants)).toEqual([tenants[0]])
    expect(selectTenants({ kind: 'club', slug: 'none' }, tenants)).toEqual([])
    expect(selectTenants({ kind: 'tenant', tenantId: OTHER }, tenants)).toEqual([tenants[1]])
    const unlisted = '11111111-2222-4333-8444-555555555555'
    expect(selectTenants({ kind: 'tenant', tenantId: unlisted }, tenants)).toEqual([{ tenantId: unlisted, slug: null }])
  })
})

describe('importEnvProblem', () => {
  const ok = {
    VEREINO_KEY_IMPORT_VAULT_ADDR: 'http://vault:8200',
    VEREINO_KEY_IMPORT_VAULT_TOKEN: 't',
    TENANT_DATA_ENCRYPTION_FALLBACK_KEY: 'secret',
  }
  it('refuses a Vault source, a missing target and a missing secret', () => {
    expect(importEnvProblem(ok)).toBeNull()
    expect(
      importEnvProblem({ ...ok, TENANT_DATA_ENCRYPTION_FALLBACK_KEY: '', TENANT_DATA_ENCRYPTION_KEY: 'k' }),
    ).toBeNull()
    expect(importEnvProblem({ ...ok, VAULT_ADDR: 'http://vault:8200' })).toBe('vault_variables_set')
    expect(importEnvProblem({ ...ok, VAULT_TOKEN: 't' })).toBe('vault_variables_set')
    expect(importEnvProblem({ ...ok, VEREINO_KEY_IMPORT_VAULT_TOKEN: ' ' })).toBe('import_target_missing')
    expect(importEnvProblem({ ...ok, VEREINO_KEY_IMPORT_VAULT_ADDR: undefined })).toBe('import_target_missing')
    expect(importEnvProblem({ ...ok, TENANT_DATA_ENCRYPTION_FALLBACK_KEY: undefined })).toBe('fallback_secret_missing')
  })
})

describe('verify tallies', () => {
  const isCiphertext = (value: string) => value.endsWith(':v1')
  const decrypt = (value: string) => (value.startsWith('good') ? 'plain' : null)
  it('checks one stored value', () => {
    expect(checkStoredValue(null, isCiphertext, decrypt)).toBeNull()
    expect(checkStoredValue(undefined, isCiphertext, decrypt)).toBeNull()
    expect(checkStoredValue('', isCiphertext, decrypt)).toBeNull()
    expect(checkStoredValue('Ada', isCiphertext, decrypt)).toBe('plaintext')
    expect(checkStoredValue({ a: 1 }, isCiphertext, decrypt)).toBe('plaintext')
    expect(checkStoredValue('good:x:y:v1', isCiphertext, decrypt)).toBe('decrypts')
    expect(checkStoredValue('bad:x:y:v1', isCiphertext, decrypt)).toBe('fails')
    expect(checkStoredValue('good:x:y:v1', isCiphertext, null)).toBe('fails')
    // A cleared name: the sealed empty string is ciphertext the shape check alone rejects.
    expect(checkStoredValue('good::y:v1', () => false, decrypt)).toBe('decrypts')
  })

  it('counts a row once by its worst value', () => {
    const empty = { rows: 0, decrypts: 0, fails: 0, plaintext: 0 }
    expect(tallyRow(empty, ['decrypts', 'fails'])).toEqual({ rows: 1, decrypts: 0, fails: 1, plaintext: 0 })
    expect(tallyRow(empty, ['decrypts', 'plaintext'])).toEqual({ rows: 1, decrypts: 0, fails: 0, plaintext: 1 })
    expect(tallyRow(empty, ['decrypts', null])).toEqual({ rows: 1, decrypts: 1, fails: 0, plaintext: 0 })
    expect(tallyRow(empty, [null])).toEqual({ rows: 1, decrypts: 0, fails: 0, plaintext: 0 })
  })
})

describe('unencryptedWrites (DD-K12)', () => {
  const fields = [
    { field: 'pesel', keys: guardedKeys('pesel', 'pesel') },
    { field: 'first_name', keys: guardedKeys('first_name', undefined) },
    { field: 'note', keys: guardedKeys('note', 'note_text') },
  ]
  const isCiphertext = (value: unknown) => typeof value === 'string' && value.endsWith(':v1')
  it('lists the keys a field may appear under', () => {
    expect(guardedKeys('firstName', 'first_name')).toEqual(['firstName', 'first_name'])
    expect(guardedKeys('first_name', undefined)).toEqual(['first_name', 'firstName'])
  })

  it('finds set fields that are no ciphertext', () => {
    expect(
      unencryptedWrites({ pesel: 'a:b:c:v1', firstName: 'Ada', note_text: null }, fields, isCiphertext, true),
    ).toEqual(['first_name'])
    expect(unencryptedWrites({ pesel: 'a:b:c:v1', other: 'x' }, fields, isCiphertext, true)).toEqual([])
  })

  it('accepts empty strings and the sealed empty string (a cleared name)', () => {
    expect(
      unencryptedWrites({ pesel: 'iv::tag:v1', firstName: '', note_text: 'iv:ct:tag:v1' }, fields, () => false, true),
    ).toEqual(['note'])
    expect(unencryptedWrites({ firstName: '' }, fields, isCiphertext, false)).toEqual([])
    expect(unencryptedWrites({ pesel: 'iv::tag:v1' }, fields, isCiphertext, false)).toEqual(['pesel'])
  })

  it('recognises only the four-part empty envelope as a sealed empty string', () => {
    expect(isSealedEmptyString('0GiA2ax1lA+JgLvJ::2dKGi6U0lfySJGDM26grHw==:v1')).toBe(true)
    expect(isSealedEmptyString(42)).toBe(false)
    expect(isSealedEmptyString('iv:ct:tag:v1')).toBe(false)
    expect(isSealedEmptyString('::tag:v1')).toBe(false)
    expect(isSealedEmptyString('iv:::v1')).toBe(false)
    expect(isSealedEmptyString('iv::tag:v2')).toBe(false)
    expect(isSealedEmptyString('iv::tag')).toBe(false)
  })

  it('counts every set field while encryption is unavailable', () => {
    expect(unencryptedWrites({ pesel: 'a:b:c:v1', firstName: undefined }, fields, isCiphertext, false)).toEqual([
      'pesel',
    ])
  })
})

describe('strayAliasKeys (#740, PR #916)', () => {
  const properties = new Set(['id', 'commandPayload', 'snapshotBefore', 'tenant_id'])

  it('names the snake_case aliases of camelCase properties', () => {
    expect(strayAliasKeys(['id', 'commandPayload', 'command_payload', 'snapshot_before'], properties)).toEqual([
      'command_payload',
      'snapshot_before',
    ])
  })

  it('names the camelCase alias of a snake_case property', () => {
    expect(strayAliasKeys(['tenant_id', 'tenantId'], properties)).toEqual(['tenantId'])
  })

  it('keeps properties and keys that alias nothing', () => {
    expect(strayAliasKeys(['id', 'commandPayload', 'extra', 'other_field', '__helper'], properties)).toEqual([])
  })
})
