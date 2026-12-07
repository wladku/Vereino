import { createECDH, randomBytes } from 'node:crypto'
import { describe, expect, it } from '@jest/globals'
import { isUsablePublicKey, normalizedKeys, subscriptionProblem } from '../subscription-input'

const ecdh = createECDH('prime256v1')
ecdh.generateKeys()
const p256dh = ecdh.getPublicKey().toString('base64url')
const auth = randomBytes(16).toString('base64url')

describe('subscription input (REQ-WP08)', () => {
  it('normalizes padded base64url keys', () => {
    expect(normalizedKeys({ p256dh: `${p256dh}=`, auth: `${auth}==` })).toEqual({ p256dh, auth })
  })

  it('refuses keys of the wrong length or encoding', () => {
    expect(normalizedKeys({ p256dh: auth, auth })).toBeNull()
    expect(normalizedKeys({ p256dh: 'bad!', auth })).toBeNull()
    expect(normalizedKeys({ p256dh, auth: p256dh })).toBeNull()
    const wrongFirst = Buffer.from(p256dh, 'base64url')
    wrongFirst[0] = 0x03
    expect(normalizedKeys({ p256dh: wrongFirst.toString('base64url'), auth })).toBeNull()
  })

  it('refuses a 65-byte key that is not a point on the curve (#1236)', () => {
    const offCurve = Buffer.alloc(65, 0x01)
    offCurve[0] = 0x04
    const key = offCurve.toString('base64url')
    expect(isUsablePublicKey(key)).toBe(false)
    expect(isUsablePublicKey(p256dh)).toBe(true)
    expect(normalizedKeys({ p256dh: key, auth })).toBeNull()
  })

  it('names the problem', () => {
    expect(subscriptionProblem('https://fcm.googleapis.com/fcm/send/x', { p256dh, auth }, false)).toBeNull()
    expect(subscriptionProblem('https://evil.test/x', { p256dh, auth }, false)).toBe('endpoint_not_allowed')
    expect(subscriptionProblem('https://fcm.googleapis.com/x', { p256dh: 'x', auth }, false)).toBe(
      'invalid_subscription',
    )
  })
})
