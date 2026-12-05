// Push fixtures (web push spec *Integration Coverage*; #1123): a push-service stub — an HTTP server on a loopback
// address that records every request and answers per endpoint path from a plan (default 201) — devices with their
// own P-256 key pair and auth secret, so a test decrypts the recorded payload (RFC 8291, aes128gcm) and reads the
// lock-screen text, and a small club: the team Żaki with its coach, a guardian with an account and her child, one
// match a few days ahead. The integration runner sets `VEREINO_WEB_PUSH=on`, the VAPID pair and
// `VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS=1` (`scripts/vereino-ephemeral.mjs`).
import { createECDH, createDecipheriv, createHmac, randomBytes, type ECDH } from 'node:crypto'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, type APIRequestContext } from '@playwright/test'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { safeDay } from './activities'
import { memberAccount, type Member } from './attendance'
import { create } from './club-structure'
import { birthDateTurning, calendarDate, call, createPerson, mercato, type Club } from './club'
import { addMembership, createGroup, signedInStaff } from './groups'
import { createMatch } from './lifts'
import { createGuardianship } from './people'

export type StubRequest = { path: string; headers: http.IncomingHttpHeaders; body: Buffer; at: number }

export type PushStub = {
  url: string
  requests: StubRequest[]
  /** Statuses the stub answers for a path, in order; the last one repeats. Default 201. */
  plan(path: string, statuses: number[]): void
  forPath(path: string): StubRequest[]
  close(): Promise<void>
}

export async function startPushStub(): Promise<PushStub> {
  const requests: StubRequest[] = []
  const plans = new Map<string, number[]>()
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => {
      const path = req.url ?? '/'
      requests.push({ path, headers: req.headers, body: Buffer.concat(chunks), at: Date.now() })
      const plan = plans.get(path) ?? [201]
      const status = plan.length > 1 ? (plan.shift() ?? 201) : plan[0]
      res.writeHead(status).end()
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${String(port)}`,
    requests,
    plan: (path, statuses) => plans.set(path, [...statuses]),
    forPath: (path) => requests.filter((request) => request.path === path),
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => {
          resolve()
        })
      }),
  }
}

export type Device = { name: string; path: string; endpoint: string; ecdh: ECDH; auth: Buffer; p256dh: string }

/** A browser-like device subscribed on the stub at `/push/<name>`. */
export function newDevice(stub: PushStub, name: string): Device {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const path = `/push/${name}`
  return {
    name,
    path,
    endpoint: `${stub.url}${path}`,
    ecdh,
    auth: randomBytes(16),
    p256dh: ecdh.getPublicKey().toString('base64url'),
  }
}

function hmac(key: Buffer, data: Buffer): Buffer {
  return createHmac('sha256', key).update(data).digest()
}

/** Decrypts an aes128gcm Web Push body (RFC 8291 §3.4, RFC 8188) as the device would. */
export function decryptPush(device: Device, body: Buffer): unknown {
  const salt = body.subarray(0, 16)
  const idLength = body.readUInt8(20)
  const serverKey = body.subarray(21, 21 + idLength)
  const ciphertext = body.subarray(21 + idLength)
  const shared = device.ecdh.computeSecret(serverKey)
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), device.ecdh.getPublicKey(), serverKey])
  const ikm = hmac(hmac(device.auth, shared), Buffer.concat([keyInfo, Buffer.from([1])]))
  const prk = hmac(salt, ikm)
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01')).subarray(0, 16)
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01')).subarray(0, 12)
  const decipher = createDecipheriv('aes-128-gcm', cek, nonce)
  decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16))
  const padded = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()])
  let end = padded.length - 1
  while (end > 0 && padded[end] === 0) end -= 1
  return JSON.parse(padded.subarray(0, end).toString('utf8')) as unknown
}

export type PushPayload = {
  v: number
  id: string
  category: string
  title: string
  body: string
  url: string
  tag: string
  urgent: boolean
}

export function payloadsFor(stub: PushStub, device: Device): PushPayload[] {
  return stub.forPath(device.path).map((request) => decryptPush(device, request.body) as PushPayload)
}

export async function subscribe(
  request: APIRequestContext,
  token: string,
  device: Device,
  locale = 'pl',
): Promise<{ status: number; id: string; body: Record<string, unknown> | null }> {
  const result = await call<{ id?: string }>(request, 'POST', '/api/web_push/subscriptions', token, {
    data: {
      endpoint: device.endpoint,
      keys: { p256dh: device.p256dh, auth: device.auth.toString('base64url') },
      locale,
    },
  })
  return { status: result.status, id: String(result.body?.id), body: result.body as Record<string, unknown> | null }
}

export async function setPreferences(request: APIRequestContext, token: string, change: Record<string, unknown>) {
  const current = await call<{ updatedAt?: string | null }>(request, 'GET', '/api/web_push/preferences', token)
  const saved = await call(request, 'PUT', '/api/web_push/preferences', token, {
    data: { updatedAt: current.body?.updatedAt ?? null, ...change },
  })
  expect(saved.status, `PUT /api/web_push/preferences ${JSON.stringify(saved.body)}`).toBe(200)
  return saved
}

export type DeliveryRow = {
  id: string
  subscription_id: string
  status: string
  urgent: boolean
  deferred: boolean
  not_before: Date
  attempts: number
  notification_id: string | null
  category: string
}

export async function deliveriesOf(subscriptionId: string): Promise<DeliveryRow[]> {
  return withClient(async (client) => {
    const result = await client.query<DeliveryRow>(
      `select id, subscription_id, status, urgent, deferred, not_before, attempts, notification_id, category
         from web_push_deliveries where subscription_id = $1 order by created_at`,
      [subscriptionId],
    )
    return result.rows
  })
}

export async function subscriptionExists(subscriptionId: string): Promise<boolean> {
  return withClient(async (client) => {
    const result = await client.query('select 1 from web_push_subscriptions where id = $1', [subscriptionId])
    return (result.rowCount ?? 0) > 0
  })
}

/** Makes the club's `web_push:<job>` due now and runs the club job sweep for it in the CLI. */
export async function runClubJob(club: Club, job: 'sweep' | 'cleanup'): Promise<void> {
  await withClient((client) =>
    client.query(
      `insert into foundation_club_jobs (tenant_id, organization_id, job_key, next_due_at, created_at, updated_at)
         values ($1, $2, $3, now() - interval '1 minute', now(), now())
         on conflict (tenant_id, organization_id, job_key)
         do update set next_due_at = now() - interval '1 minute', lease_until = null`,
      [club.tenant.tenantId, club.tenant.organizationId, `web_push:${job}`],
    ),
  )
  mercato(['foundation', 'club-jobs', 'sweep', '--job', `web_push:${job}`])
}

export type PushClub = {
  club: Club
  place: string
  zaki: string
  coach: Member
  guardian: Member
  child: string
}

/** Żaki with its coach, the guardian Anna Kowalska with an account and her son Kuba Kowalski (10) in Żaki. */
export async function pushClubFor(request: APIRequestContext, club: Club): Promise<PushClub> {
  const admin = club.adminToken
  const section = await create(request, admin, 'sections', { name: 'Akademia piłkarska' })
  const place = await create(request, admin, 'places', { name: 'Boisko A', kind: 'pitch', capacityGroups: 2 })
  const zaki = await createGroup(request, admin, { sectionId: section, name: 'Żaki 2018', kind: 'team' })
  const coach = await signedInStaff(request, club, { firstName: 'Tomasz', lastName: 'Trener', role: 'coach' })
  const since = calendarDate(-30)
  await addMembership(request, admin, { groupId: zaki, personId: coach.personId, role: 'coach', validFrom: since })
  const guardianPerson = await createPerson(request, admin, {
    firstName: 'Anna',
    lastName: 'Kowalska',
    birthDate: birthDateTurning(40),
  })
  const guardian = await memberAccount(request, club, guardianPerson, 'push-guardian')
  const child = await createPerson(request, admin, {
    firstName: 'Kuba',
    lastName: 'Kowalski',
    birthDate: birthDateTurning(10),
  })
  await addMembership(request, admin, { groupId: zaki, personId: child, role: 'participant', validFrom: since })
  await createGuardianship(request, admin, {
    guardianPersonId: guardianPerson,
    wardPersonId: child,
    isPrimaryPayer: true,
    consents: { regulations: true },
    validFrom: since,
  })
  return { club, place, zaki, coach, guardian, child }
}

/** A match of Żaki on `day` (default: in a few days), as the club administrator. */
export function matchOf(request: APIRequestContext, push: PushClub, day = safeDay(undefined, 4), name = 'Mecz ligowy') {
  return createMatch(request, push.club, {
    groupId: push.zaki,
    placeId: push.place,
    coachPersonId: push.coach.personId,
    day,
    name,
  })
}

/**
 * An init script standing in for `PushManager` and the permission prompt (headless Chromium has no push service;
 * #1125, #1170). The subscription and the permission live in `localStorage`, so they survive a navigation like a real
 * browser's; `window.__permissionAsks` counts the prompts.
 */
export function mockPush() {
  return ({ endpoint, p256dh, auth }: { endpoint: string; p256dh: string; auth: string }) => {
    const counted = window as unknown as { __permissionAsks: number }
    counted.__permissionAsks = 0
    const STORE = '__mockPush'
    type Stored = { permission: NotificationPermission; key: number[] | null }
    let state: Stored = { permission: 'default', key: null }
    try {
      state = { ...state, ...(JSON.parse(window.localStorage.getItem(STORE) ?? '{}') as Partial<Stored>) }
    } catch {
      // No storage on this document (about:blank): start fresh.
    }
    const save = () => {
      try {
        window.localStorage.setItem(STORE, JSON.stringify(state))
      } catch {
        // As above.
      }
    }
    const subscription = (): PushSubscription | null =>
      state.key === null
        ? null
        : ({
            endpoint,
            options: { applicationServerKey: new Uint8Array(state.key).buffer },
            toJSON: () => ({ endpoint, keys: { p256dh, auth } }),
            unsubscribe: () => {
              state.key = null
              save()
              return Promise.resolve(true)
            },
          } as unknown as PushSubscription)
    Object.defineProperty(Notification, 'permission', { get: () => state.permission, configurable: true })
    Notification.requestPermission = () => {
      counted.__permissionAsks += 1
      state.permission = 'granted'
      save()
      return Promise.resolve(state.permission)
    }
    PushManager.prototype.getSubscription = function () {
      return Promise.resolve(subscription())
    }
    PushManager.prototype.subscribe = function (options?: PushSubscriptionOptionsInit) {
      const key = options?.applicationServerKey
      state.key = key instanceof Uint8Array ? Array.from(key) : []
      save()
      return Promise.resolve(subscription() as PushSubscription)
    }
  }
}
