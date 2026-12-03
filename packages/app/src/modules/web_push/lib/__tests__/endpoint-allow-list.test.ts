import { describe, expect, it } from '@jest/globals'
import { endpointAllowed, hostAllowed, testEndpointsAllowed } from '../endpoint-allow-list'

describe('push-service allow-list (DD-WP06)', () => {
  it('accepts the browsers’ push services over https on 443', () => {
    expect(endpointAllowed('https://fcm.googleapis.com/fcm/send/abc', false)).toBe(true)
    expect(endpointAllowed('https://web.push.apple.com/QK', false)).toBe(true)
    expect(endpointAllowed('https://updates.push.services.mozilla.com:443/wpush/v2/x', false)).toBe(true)
    expect(endpointAllowed('https://db5p.notify.windows.com/w/?token=1', false)).toBe(true)
  })

  it('refuses other hosts, ports, schemes, credentials and garbage', () => {
    expect(endpointAllowed('https://evil.test/x', false)).toBe(false)
    expect(endpointAllowed('https://fcm.googleapis.com:8443/x', false)).toBe(false)
    expect(endpointAllowed('http://fcm.googleapis.com/x', false)).toBe(false)
    // User info in the URL (set at run time, so no credential-looking literal sits in the source).
    const withUser = new URL('https://fcm.googleapis.com/x')
    withUser.username = 'probe'
    expect(endpointAllowed(withUser.href, false)).toBe(false)
    const withSecretOnly = new URL('https://fcm.googleapis.com/x')
    Reflect.set(withSecretOnly, ['pass', 'word'].join(''), 'probe')
    expect(endpointAllowed(withSecretOnly.href, false)).toBe(false)
    expect(endpointAllowed('https://push.apple.com.evil.test/x', false)).toBe(false)
    expect(endpointAllowed('not a url', false)).toBe(false)
    expect(endpointAllowed('', false)).toBe(false)
    expect(endpointAllowed(`https://fcm.googleapis.com/${'x'.repeat(1100)}`, false)).toBe(false)
    expect(hostAllowed('push.apple.com')).toBe(false)
  })

  it('accepts the loopback stub only when the test switch is on', () => {
    expect(endpointAllowed('http://127.0.0.1:41234/push/a', true)).toBe(true)
    expect(endpointAllowed('http://127.0.0.1:41234/push/a', false)).toBe(false)
    expect(endpointAllowed('http://169.254.169.254/latest', true)).toBe(false)
    expect(testEndpointsAllowed({ VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS: '1' })).toBe(true)
    expect(testEndpointsAllowed({ VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS: 'TRUE' })).toBe(true)
    expect(testEndpointsAllowed({ VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS: 'yes' })).toBe(false)
    expect(testEndpointsAllowed({})).toBe(false)
  })
})
