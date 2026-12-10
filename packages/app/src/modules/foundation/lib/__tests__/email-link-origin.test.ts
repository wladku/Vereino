import { describe, expect, it } from '@jest/globals'
import { originCheckEnv } from '../email-link-origin'

const APP = { APP_URL: 'https://app.vereino.test' }

describe('originCheckEnv', () => {
  it('adds the origin of the club address to the allow-list', () => {
    expect(originCheckEnv(APP, 'https://victoria.vereino.test/')).toEqual({
      ...APP,
      APP_ALLOWED_ORIGINS: 'https://victoria.vereino.test',
    })
  })

  it('keeps the configured allowed origins in front of the club origin', () => {
    expect(
      originCheckEnv(
        { ...APP, APP_ALLOWED_ORIGINS: ' https://a.test,https://b.test ' },
        'http://x.localhost:3001/club',
      ),
    ).toEqual({ ...APP, APP_ALLOWED_ORIGINS: 'https://a.test,https://b.test,http://x.localhost:3001' })
  })

  it('leaves the environment as it is without a usable link base', () => {
    expect(originCheckEnv(APP, null)).toBe(APP)
    expect(originCheckEnv(APP, undefined)).toBe(APP)
    expect(originCheckEnv(APP, '  ')).toBe(APP)
    expect(originCheckEnv(APP, 'not a url')).toBe(APP)
  })

  it('checks nothing without APP_URL, as the platform', () => {
    expect(originCheckEnv({}, 'https://victoria.vereino.test')).toBeNull()
    expect(originCheckEnv({ APP_URL: ' ' }, 'https://victoria.vereino.test')).toBeNull()
  })
})
