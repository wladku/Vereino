// The instance switch and keys of push (web push spec REQ-WP11, DD-WP05, DD-WP09, Q-WP03; #1123). Push is available
// only with `VEREINO_WEB_PUSH=on` and a valid VAPID pair (from Vault in `vault` key-store mode, from the sealed
// variables otherwise; `services/vapid.ts` reads them) and a VAPID subject. Production keeps the switch off until the
// lawyer item Q-WP08 is answered.

export type VapidKeys = { publicKey: string; privateKey: string }

export type Unavailability = 'switched_off' | 'keys_missing'

export const SENDS_PER_SECOND_DEFAULT = 10
/** The project's site, a valid VAPID subject when no contact address is configured. */
export const VAPID_SUBJECT_DEFAULT = 'https://vereino.pl'
const SENDS_PER_SECOND_MAX = 1000

/** `VEREINO_WEB_PUSH`: only `on` (any case) turns push on. */
export function pushSwitchOn(env: Record<string, string | undefined>): boolean {
  return (env.VEREINO_WEB_PUSH ?? '').trim().toLowerCase() === 'on'
}

function base64UrlBytes(value: string): number | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null
  return Buffer.from(value, 'base64url').length
}

/** A VAPID pair as the browsers take it: an uncompressed P-256 point (65 bytes, 0x04 first) and a 32-byte key. */
export function vapidKeysValid(keys: { publicKey?: string | null; privateKey?: string | null }): keys is VapidKeys {
  const publicKey = keys.publicKey?.trim() ?? ''
  const privateKey = keys.privateKey?.trim() ?? ''
  return (
    base64UrlBytes(publicKey) === 65 &&
    Buffer.from(publicKey, 'base64url')[0] === 0x04 &&
    base64UrlBytes(privateKey) === 32
  )
}

/** The VAPID pair of the sealed variables, or null. */
export function vapidKeysFromEnv(env: Record<string, string | undefined>): VapidKeys | null {
  const keys = {
    publicKey: (env.VEREINO_WEB_PUSH_VAPID_PUBLIC_KEY ?? '').trim(),
    privateKey: (env.VEREINO_WEB_PUSH_VAPID_PRIVATE_KEY ?? '').trim(),
  }
  return vapidKeysValid(keys) ? keys : null
}

/**
 * The VAPID subject (RFC 8292 `sub`): `VEREINO_WEB_PUSH_SUBJECT` (a `mailto:` or `https:` URL), else `mailto:` the
 * operator contact address, else the project's site.
 */
export function vapidSubject(env: Record<string, string | undefined>): string {
  const explicit = (env.VEREINO_WEB_PUSH_SUBJECT ?? '').trim()
  if (/^(mailto:\S+@\S+|https:\/\/\S+)$/.test(explicit)) return explicit
  const contact = (env.VEREINO_OPERATOR_CONTACT_EMAIL ?? '').trim()
  return /^\S+@\S+$/.test(contact) ? `mailto:${contact}` : VAPID_SUBJECT_DEFAULT
}

/** `VEREINO_WEB_PUSH_CLUB_SENDS_PER_SECOND` (REQ-WP09): a whole number 1–1000, default 10. */
export function clubSendsPerSecond(env: Record<string, string | undefined>): number {
  const raw = (env.VEREINO_WEB_PUSH_CLUB_SENDS_PER_SECOND ?? '').trim()
  if (!/^\d+$/.test(raw)) return SENDS_PER_SECOND_DEFAULT
  const value = Number(raw)
  return value >= 1 && value <= SENDS_PER_SECOND_MAX ? value : SENDS_PER_SECOND_DEFAULT
}

/** Why push is unavailable, or null when it is available. */
export function unavailability(switchOn: boolean, keys: VapidKeys | null): Unavailability | null {
  if (!switchOn) return 'switched_off'
  return keys ? null : 'keys_missing'
}
