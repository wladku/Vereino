// `sendPush`: the request it hands to `fetch`. A `Content-Length` header of our own made every push fail on Node 25 with
// `undici` 8 loaded in the process, so the header is left to `fetch`.
import { createECDH, randomBytes } from 'node:crypto'
import { afterEach, describe, expect, it, jest } from '@jest/globals'
import { sendPush, type SendTarget } from '../sender'

// `web-push` is ESM only, which Jest does not load here: the stand-in answers what `generateRequestDetails` returns.
jest.mock('web-push', () => ({
  generateRequestDetails: (subscription: { endpoint: string }, payload: string, options: Record<string, unknown>) => ({
    method: 'POST',
    endpoint: subscription.endpoint,
    headers: {
      TTL: options.TTL,
      'Content-Length': payload.length,
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
      Authorization: 'vapid t=token, k=key',
      Urgency: options.urgency,
      Topic: options.topic,
    },
    body: Buffer.from(payload),
  }),
}))

const realFetch = globalThis.fetch

function device(): SendTarget {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  return {
    endpoint: 'https://fcm.googleapis.com/fcm/send/test-device',
    p256dh: ecdh.getPublicKey().toString('base64url'),
    auth: randomBytes(16).toString('base64url'),
  }
}

const env = { APP_URL: 'https://app.example.org' }
const keys = { publicKey: 'public', privateKey: 'private' }
const options = { ttlSeconds: 60, urgent: false, topic: 'topic-1' }

afterEach(() => {
  globalThis.fetch = realFetch
})

describe('sendPush', () => {
  it('leaves Content-Length to fetch and keeps the push headers and the body', async () => {
    const fetchMock = jest.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 201 }))
    globalThis.fetch = fetchMock

    const result = await sendPush(device(), '{"title":"x"}', options, keys, env)

    expect(result).toEqual({ status: 201 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const init = fetchMock.mock.calls[0]?.[1]
    const headers = new Headers(init?.headers)
    expect(headers.has('content-length')).toBe(false)
    expect(headers.get('ttl')).toBe('60')
    expect(headers.get('urgency')).toBe('normal')
    expect(headers.get('topic')).toBe('topic-1')
    expect(headers.get('content-encoding')).toBe('aes128gcm')
    expect(headers.get('authorization')).toMatch(/^vapid /)
    expect(Buffer.from(init?.body as Uint8Array).toString()).toBe('{"title":"x"}')
  })

  it('answers null when the push service cannot be reached', async () => {
    globalThis.fetch = jest.fn<typeof fetch>().mockRejectedValue(new TypeError('fetch failed'))

    expect(await sendPush(device(), '{}', options, keys, env)).toEqual({ status: null })
  })
})
