import { describe, expect, it } from '@jest/globals'
import { IN_APP_ONLY_PLATFORM_NOTIFICATION_TYPES, withoutEmailChannel } from '../platform-notification-channels'

function type(id: string, channels?: string[]) {
  return { type: id, module: 'auth', titleKey: `${id}.title`, ...(channels ? { channels } : {}) }
}

describe('withoutEmailChannel', () => {
  it('drops e-mail from both password notifications and keeps the other channels', () => {
    const input = [
      type('auth.password_reset.requested', ['in_app', 'email']),
      type('auth.password_reset.completed', ['in_app', 'email', 'push']),
    ]
    const result = withoutEmailChannel(input)
    expect(result.map((entry) => entry.channels)).toEqual([['in_app'], ['in_app', 'push']])
    expect(result[0]).toMatchObject({
      type: 'auth.password_reset.requested',
      titleKey: 'auth.password_reset.requested.title',
    })
    expect(input[0].channels).toEqual(['in_app', 'email'])
  })

  it('names the password, role and security alert notification types by default', () => {
    expect(IN_APP_ONLY_PLATFORM_NOTIFICATION_TYPES).toEqual([
      'auth.password_reset.requested',
      'auth.password_reset.completed',
      'auth.role.assigned',
      'auth.role.revoked',
      'auth.account.locked',
      'auth.login.new_device',
    ])
  })

  it('leaves every other type untouched, the same object', () => {
    const other = type('auth.user.created', ['in_app', 'email'])
    const [result] = withoutEmailChannel([other])
    expect(result).toBe(other)
  })

  it('drops e-mail from the account-locked and new-device alerts', () => {
    const result = withoutEmailChannel([
      type('auth.account.locked', ['in_app', 'email']),
      type('auth.login.new_device', ['in_app', 'email']),
    ])
    expect(result.map((entry) => entry.channels)).toEqual([['in_app'], ['in_app']])
  })

  it('keeps in_app for a restricted type that declares no channels or only e-mail', () => {
    const result = withoutEmailChannel([type('a'), type('b', ['email'])], ['a', 'b'])
    expect(result.map((entry) => entry.channels)).toEqual([['in_app'], ['in_app']])
  })
})
