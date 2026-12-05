// The instance's VAPID key pair (web push spec DD-WP05, REQ-WP08, Q-WP03; #1123): in Vault at `<VAULT_KV_PATH>/
// web_push_vapid` (fields `publicKey`, `privateKey`) when the key store is Vault, from the sealed variables
// `VEREINO_WEB_PUSH_VAPID_PUBLIC_KEY` / `_PRIVATE_KEY` otherwise. Cached in the process: a pair for 10 minutes, so a
// `vapid init --rotate` reaches every running process without a restart (#1136); a missing pair is read again after a
// minute, and a Vault that does not answer keeps the pair already read. In Vault mode the variables serve until the
// Vault entry exists. The private key never reaches a log, an error or the browser. `vapid init` writes a new
// pair into Vault only with check-and-set 0 unless `--rotate`, or prints the variable lines outside Vault mode.
import { generateVAPIDKeys } from 'web-push'
import { keyStoreModeOf } from '@/modules/foundation'
import {
  pushSwitchOn,
  unavailability,
  vapidKeysFromEnv,
  vapidKeysValid,
  type Unavailability,
  type VapidKeys,
} from '../lib/config'

export const VAPID_SECRET_NAME = 'web_push_vapid'
const TIMEOUT_MS = 5_000
const MISSING_RETRY_MS = 60_000
const KEYS_TTL_MS = 10 * 60_000

type Env = Record<string, string | undefined>

function kvDataPath(env: Env): string {
  const path = (env.VAULT_KV_PATH ?? '').trim().replace(/^\/+|\/+$/g, '') || 'secret/data'
  return `${path}/${VAPID_SECRET_NAME}`
}

async function vaultCall(
  env: Env,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number | null; json: unknown }> {
  const addr = (env.VAULT_ADDR ?? '').trim().replace(/\/+$/, '')
  const token = (env.VAULT_TOKEN ?? '').trim()
  if (!addr || !token) return { status: null, json: null }
  try {
    const response = await fetch(`${addr}/v1/${path}`, {
      method,
      headers: { 'X-Vault-Token': token, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const text = await response.text().catch(() => '')
    let json: unknown = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }
    return { status: response.status, json }
  } catch {
    return { status: null, json: null }
  }
}

function keysOfVaultAnswer(json: unknown): VapidKeys | null {
  const data = (json as { data?: { data?: { publicKey?: unknown; privateKey?: unknown } } } | null)?.data?.data
  const keys = {
    publicKey: typeof data?.publicKey === 'string' ? data.publicKey : null,
    privateKey: typeof data?.privateKey === 'string' ? data.privateKey : null,
  }
  return vapidKeysValid(keys) ? keys : null
}

let cached: { keys: VapidKeys | null; at: number } | null = null

/** The VAPID pair of this instance, or null when it is missing or unreadable. */
export async function readVapidKeys(env: Env = process.env): Promise<VapidKeys | null> {
  const now = Date.now()
  if (cached && now - cached.at < (cached.keys ? KEYS_TTL_MS : MISSING_RETRY_MS)) return cached.keys
  let keys: VapidKeys | null
  if (keyStoreModeOf(env as NodeJS.ProcessEnv) === 'vault') {
    const { status, json } = await vaultCall(env, 'GET', kvDataPath(env))
    // Before `vapid init` wrote the pair into Vault (404) the sealed variables still serve (the integration runner's
    // Vault lane among them). Any other answer keeps the pair already read (asked again in a minute), else no keys.
    if (status !== 200 && status !== 404 && cached?.keys) {
      cached = { keys: cached.keys, at: now - KEYS_TTL_MS + MISSING_RETRY_MS }
      return cached.keys
    }
    keys = status === 200 ? keysOfVaultAnswer(json) : status === 404 ? vapidKeysFromEnv(env) : null
  } else {
    keys = vapidKeysFromEnv(env)
  }
  cached = { keys, at: now }
  return keys
}

export type PushAvailability =
  { available: true; keys: VapidKeys } | { available: false; reason: Unavailability; keys: null }

/** Whether push is available on this instance (REQ-WP11), with the keys when it is. */
export async function pushAvailability(env: Env = process.env): Promise<PushAvailability> {
  const on = pushSwitchOn(env)
  const keys = on ? await readVapidKeys(env) : null
  const reason = unavailability(on, keys)
  return reason === null && keys
    ? { available: true, keys }
    : { available: false, reason: reason ?? 'keys_missing', keys: null }
}

export type VapidStatus = {
  switch: 'on' | 'off'
  keyStore: 'vault' | 'derived'
  keys: 'present' | 'missing'
  publicKey: string | null
}

/** `web_push vapid status`: the switch, where the keys live and the public key (never the private one). */
export async function vapidStatus(env: Env = process.env): Promise<VapidStatus> {
  cached = null
  const keys = await readVapidKeys(env)
  return {
    switch: pushSwitchOn(env) ? 'on' : 'off',
    keyStore: keyStoreModeOf(env as NodeJS.ProcessEnv),
    keys: keys ? 'present' : 'missing',
    publicKey: keys?.publicKey ?? null,
  }
}

export type VapidInitResult =
  | { status: 'created' | 'rotated'; keyStore: 'vault'; publicKey: string }
  | { status: 'exists'; keyStore: 'vault'; publicKey: string | null }
  | { status: 'vault_refused'; keyStore: 'vault'; httpStatus: number | null }
  | { status: 'variables'; keyStore: 'derived'; lines: string[] }

/**
 * `web_push vapid init [--rotate]`: in Vault mode writes a new pair (check-and-set 0, so an existing pair is kept
 * unless `rotate`); otherwise returns the two sealed-variable lines for the operator to store. Rotation makes every
 * device re-subscribe on its next app start (the client compares the public key).
 */
export async function vapidInit(rotate: boolean, env: Env = process.env): Promise<VapidInitResult> {
  const pair = generateVAPIDKeys()
  if (keyStoreModeOf(env as NodeJS.ProcessEnv) !== 'vault') {
    return {
      status: 'variables',
      keyStore: 'derived',
      lines: [
        `VEREINO_WEB_PUSH_VAPID_PUBLIC_KEY=${pair.publicKey}`,
        `VEREINO_WEB_PUSH_VAPID_PRIVATE_KEY=${pair.privateKey}`,
      ],
    }
  }
  const body = {
    data: { publicKey: pair.publicKey, privateKey: pair.privateKey },
    ...(rotate ? {} : { options: { cas: 0 } }),
  }
  const { status } = await vaultCall(env, 'POST', kvDataPath(env), body)
  cached = null
  if (status === 200 || status === 204) {
    return { status: rotate ? 'rotated' : 'created', keyStore: 'vault', publicKey: pair.publicKey }
  }
  if (status === 400 && !rotate) {
    const existing = await vaultCall(env, 'GET', kvDataPath(env))
    return { status: 'exists', keyStore: 'vault', publicKey: keysOfVaultAnswer(existing.json)?.publicKey ?? null }
  }
  return { status: 'vault_refused', keyStore: 'vault', httpStatus: status }
}
