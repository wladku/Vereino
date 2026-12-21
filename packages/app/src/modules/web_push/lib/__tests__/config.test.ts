import { createECDH } from 'node:crypto'
import { describe, expect, it } from '@jest/globals'
import {
  SENDS_PER_SECOND_DEFAULT,
  VAPID_SUBJECT_DEFAULT,
  clubSendsPerSecond,
  pushSwitchOn,
  unavailability,
  vapidKeysFromEnv,
  vapidKeysValid,
  vapidSubject,
} from '../config'

// A fixed private key: `getPrivateKey()` drops leading zero bytes, so a random key is 31 bytes about once in 256
// runs and the valid-pair assertions fail (lesson `random-test-keys-drop-leading-zero-bytes`).
const ecdh = createECDH('prime256v1')
ecdh.setPrivateKey(Buffer.alloc(32, 0x5a))
const keys = {
  publicKey: ecdh.getPublicKey().toString('base64url'),
  privateKey: ecdh.getPrivateKey().toString('base64url'),
}

describe('push configuration (REQ-WP11, DD-WP05)', () => {
  it('is on only with VEREINO_WEB_PUSH=on', () => {
    expect(pushSwitchOn({ VEREINO_WEB_PUSH: ' ON ' })).toBe(true)
    expect(pushSwitchOn({ VEREINO_WEB_PUSH: '1' })).toBe(false)
    expect(pushSwitchOn({})).toBe(false)
  })

  it('checks the VAPID pair shape', () => {
    expect(vapidKeysValid(keys)).toBe(true)
    expect(vapidKeysValid({ publicKey: keys.privateKey, privateKey: keys.privateKey })).toBe(false)
    expect(vapidKeysValid({ publicKey: keys.publicKey, privateKey: 'short' })).toBe(false)
    expect(vapidKeysValid({ publicKey: 'not base64!', privateKey: keys.privateKey })).toBe(false)
    const wrongFirst = Buffer.from(keys.publicKey, 'base64url')
    wrongFirst[0] = 0x02
    expect(vapidKeysValid({ publicKey: wrongFirst.toString('base64url'), privateKey: keys.privateKey })).toBe(false)
    expect(vapidKeysValid({})).toBe(false)
  })

  it('reads the sealed variables', () => {
    expect(
      vapidKeysFromEnv({
        VEREINO_WEB_PUSH_VAPID_PUBLIC_KEY: keys.publicKey,
        VEREINO_WEB_PUSH_VAPID_PRIVATE_KEY: ` ${keys.privateKey} `,
      }),
    ).toEqual(keys)
    expect(vapidKeysFromEnv({})).toBeNull()
  })

  it('picks the VAPID subject', () => {
    expect(vapidSubject({ VEREINO_WEB_PUSH_SUBJECT: 'mailto:ops@example.org' })).toBe('mailto:ops@example.org')
    expect(vapidSubject({ VEREINO_WEB_PUSH_SUBJECT: 'https://vereino.example' })).toBe('https://vereino.example')
    expect(vapidSubject({ VEREINO_WEB_PUSH_SUBJECT: 'nope', VEREINO_OPERATOR_CONTACT_EMAIL: 'c@example.org' })).toBe(
      'mailto:c@example.org',
    )
    expect(vapidSubject({ VEREINO_OPERATOR_CONTACT_EMAIL: 'broken' })).toBe(VAPID_SUBJECT_DEFAULT)
    expect(vapidSubject({})).toBe(VAPID_SUBJECT_DEFAULT)
  })

  it('reads the club pacing', () => {
    expect(clubSendsPerSecond({ VEREINO_WEB_PUSH_CLUB_SENDS_PER_SECOND: '2' })).toBe(2)
    expect(clubSendsPerSecond({ VEREINO_WEB_PUSH_CLUB_SENDS_PER_SECOND: '0' })).toBe(SENDS_PER_SECOND_DEFAULT)
    expect(clubSendsPerSecond({ VEREINO_WEB_PUSH_CLUB_SENDS_PER_SECOND: '5000' })).toBe(SENDS_PER_SECOND_DEFAULT)
    expect(clubSendsPerSecond({ VEREINO_WEB_PUSH_CLUB_SENDS_PER_SECOND: 'fast' })).toBe(SENDS_PER_SECOND_DEFAULT)
    expect(clubSendsPerSecond({})).toBe(SENDS_PER_SECOND_DEFAULT)
  })

  it('says why push is unavailable', () => {
    expect(unavailability(false, keys)).toBe('switched_off')
    expect(unavailability(true, null)).toBe('keys_missing')
    expect(unavailability(true, keys)).toBeNull()
  })
})
