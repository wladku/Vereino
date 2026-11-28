// Key-store test helpers (key-store spec #740, *Integration Coverage*). The runner starts a Vault container and runs the
// app with `VEREINO_KEY_STORE=vault` (`scripts/vereino-ephemeral-vault.mjs`); the specs reach that Vault directly with
// the test-only `VEREINO_QA_VAULT_*` variables to read, seal, rotate and delete keys, and run the shell commands with
// the environment an operator would give them.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { expect } from '@playwright/test'
import { APP_ROOT } from './club'

export const VAULT_ADDR = process.env.VEREINO_QA_VAULT_ADDR ?? ''
export const VAULT_ROOT_TOKEN = process.env.VEREINO_QA_VAULT_ROOT_TOKEN ?? ''
export const VAULT_ADMIN_TOKEN = process.env.VEREINO_QA_VAULT_ADMIN_TOKEN ?? ''
const UNSEAL_KEY = process.env.VEREINO_QA_VAULT_UNSEAL_KEY ?? ''
/** The fallback secret production derived keys from before the cutover; equals the pinned pepper (DD-K04). */
export const DERIVED_SECRET = process.env.VEREINO_QA_DERIVED_SECRET ?? ''

/** Whether this run has the key store (the runner's default); the key-store specs skip without it. */
export const HAS_VAULT = process.env.VEREINO_KEY_STORE === 'vault' && VAULT_ADDR !== '' && VAULT_ROOT_TOKEN !== ''

export type VaultAnswer = { status: number; body: Record<string, unknown> | null }

export async function vault(
  method: string,
  apiPath: string,
  token = VAULT_ROOT_TOKEN,
  body?: unknown,
): Promise<VaultAnswer> {
  const response = await fetch(`${VAULT_ADDR}/v1/${apiPath}`, {
    method,
    headers: { 'X-Vault-Token': token, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  return { status: response.status, body: text ? (JSON.parse(text) as Record<string, unknown>) : null }
}

/** The DEK of a tenant as stored in Vault (root token), or `null` when there is none. */
export async function storedKey(tenantId: string): Promise<string | null> {
  const answer = await vault('GET', `secret/data/tenant_key_${tenantId}`)
  if (answer.status === 404) return null
  expect(answer.status).toBe(200)
  const data = (answer.body?.data as { data?: { key?: string } } | undefined)?.data
  return data?.key ?? null
}

/** The platform's DEK fingerprint (12 hex characters of SHA-256 over the base64 key). */
export function fingerprint(key: string): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 12)
}

export async function sealVault(): Promise<void> {
  expect((await vault('PUT', 'sys/seal')).status).toBe(204)
}

/** Unseals and waits until the node is active again (Raft elects itself after unsealing). */
export async function unsealVault(): Promise<void> {
  await fetch(`${VAULT_ADDR}/v1/sys/unseal`, { method: 'PUT', body: JSON.stringify({ key: UNSEAL_KEY }) })
  await expect
    .poll(async () => (await fetch(`${VAULT_ADDR}/v1/sys/health`)).status, { timeout: 60_000, intervals: [500] })
    .toBe(200)
}

export type CliRun = { exitCode: number | null; output: Record<string, unknown> | null; stderr: string }

/** The environment of a shell run: this run's own (vault mode) plus `extra`; `null` values remove a variable. */
export function cliEnv(extra: Record<string, string | null> = {}): NodeJS.ProcessEnv {
  const removed = new Set(Object.keys(extra).filter((name) => extra[name] === null))
  const kept = Object.entries({ ...process.env, OM_LOG_DESTINATION: 'stderr', ...extra }).filter(
    ([name, value]) => !removed.has(name) && value !== null,
  )
  return Object.fromEntries(kept)
}

/** The environment of a process of an instance still on derived keys (before the cutover, J-K01). */
export function derivedEnv(extra: Record<string, string | null> = {}): NodeJS.ProcessEnv {
  return cliEnv({
    VEREINO_KEY_STORE: 'derived',
    // Empty, not removed: the app's `.env` (from `.env.example`) would fill in a removed variable.
    VAULT_ADDR: '',
    VAULT_TOKEN: '',
    TENANT_DATA_ENCRYPTION_FALLBACK_KEY: DERIVED_SECRET,
    ...extra,
  })
}

/** `yarn mercato <args>`: the exit code and the JSON line carrying a `status` (or the last JSON line). */
export function cli(args: string[], env: NodeJS.ProcessEnv = cliEnv()): CliRun {
  const run = spawnSync('yarn', ['mercato', ...args], {
    cwd: APP_ROOT,
    env,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 300_000,
  })
  const lines = run.stdout
    .split(/\r?\n/)
    .filter((entry) => entry.trim().startsWith('{'))
    .map((entry) => {
      try {
        return JSON.parse(entry) as Record<string, unknown>
      } catch {
        return null
      }
    })
    .filter((entry): entry is Record<string, unknown> => entry !== null)
    .reverse()
  const output = lines.find((entry) => typeof entry.status === 'string') ?? lines[0] ?? null
  return { exitCode: run.status, output, stderr: run.stderr }
}

export function encryptionKeys(args: string[], env?: NodeJS.ProcessEnv): CliRun {
  return cli(['foundation', 'encryption-keys', ...args], env)
}

export type CliClub = { slug: string; tenantId: string; organizationId: string; adminUserId: string }

/** `club_core create-club` in a given environment (vault mode by default; `derivedEnv()` for a pre-cutover club). */
export function createClubCli(slug: string, env: NodeJS.ProcessEnv = cliEnv()): CliClub {
  const run = cli(
    [
      'club_core',
      'create-club',
      '--slug',
      slug,
      '--name',
      `Key store ${slug}`,
      '--admin-email',
      `${slug}@example.org`,
      '--admin-first-name',
      'Ada',
      '--admin-last-name',
      'Admin',
    ],
    env,
  )
  expect(run.exitCode, `${JSON.stringify(run.output)} ${run.stderr.slice(-2000)}`).toBe(0)
  return run.output as unknown as CliClub
}
