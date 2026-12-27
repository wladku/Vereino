/**
 * The local patch of the Open Mercato Resend adapter (#1932, `.yarn/patches/@open-mercato-channel-resend-*.patch`):
 * an instance-key send keeps the operator address but the caller's display name, else the operator's own.
 * When a platform upgrade drops the patch (its resolution names one version), this test fails.
 */
import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { getResendChannelAdapter } from '@open-mercato/channel-resend/modules/channel_resend/lib/adapter'
import { resendCredentialsSchema } from '@open-mercato/channel-resend/modules/channel_resend/lib/credentials'
import { senderWithDisplayName } from '@vereino/core'

const mockSend = jest.fn<(payload: { from?: string }) => Promise<unknown>>()
jest.mock('resend', () => ({ Resend: jest.fn().mockImplementation(() => ({ emails: { send: mockSend } })) }))

const OPERATOR_KEY = 're_operator_key'
const OPERATOR_ADDRESS = 'noreply@mail.vereino.org'

async function sentFrom(input: { from?: string; apiKey?: string; fromAddress?: string }) {
  mockSend.mockClear()
  mockSend.mockResolvedValue({ data: { id: 'msg_1' } })
  const result = await getResendChannelAdapter().sendMessage({
    credentials: { apiKey: input.apiKey ?? OPERATOR_KEY, fromAddress: input.fromAddress ?? OPERATOR_ADDRESS },
    content: { text: 'Hello' },
    metadata: { to: ['guardian@example.org'], subject: 'Hello', ...(input.from ? { from: input.from } : {}) },
  } as never)
  return { result, from: mockSend.mock.calls[0]?.[0]?.from }
}

describe('Resend adapter: operator sender keeps a display name (#1932)', () => {
  const env = { ...process.env }

  beforeEach(() => {
    process.env.RESEND_API_KEY = OPERATOR_KEY
    process.env.NOTIFICATIONS_EMAIL_FROM = `Vereino <${OPERATOR_ADDRESS}>`
  })

  afterAll(() => {
    process.env = env
  })

  it('shows "<club> via Vereino" in front of the operator address on a club e-mail', async () => {
    const from = senderWithDisplayName('FC Example via Vereino', process.env.NOTIFICATIONS_EMAIL_FROM)
    const sent = await sentFrom({ from: from ?? undefined })
    expect(sent.result.status).toBe('sent')
    expect(sent.from).toBe(`"FC Example via Vereino" <${OPERATOR_ADDRESS}>`)
  })

  it('keeps the operator address when the caller names another one', async () => {
    const sent = await sentFrom({ from: '"Club \\"A\\"" <spoof@example.org>' })
    expect(sent.from).toBe(`"Club \\"A\\"" <${OPERATOR_ADDRESS}>`)
  })

  it('shows the operator display name "Vereino" when the caller sends no name (operator password reset)', async () => {
    expect((await sentFrom({})).from).toBe(`"Vereino" <${OPERATOR_ADDRESS}>`)
    expect((await sentFrom({ from: OPERATOR_ADDRESS })).from).toBe(`"Vereino" <${OPERATOR_ADDRESS}>`)
  })

  it('sends the bare operator address when neither side names a sender', async () => {
    process.env.NOTIFICATIONS_EMAIL_FROM = ` ${OPERATOR_ADDRESS} `
    expect((await sentFrom({})).from).toBe(OPERATOR_ADDRESS)
  })

  it('fails without sending when the operator address is invalid', async () => {
    process.env.NOTIFICATIONS_EMAIL_FROM = 'Vereino <noreply-at-mail.vereino.org>'
    const sent = await sentFrom({ from: '"Club" <noreply@mail.vereino.org>' })
    expect(sent.result.status).toBe('failed')
    expect(mockSend).not.toHaveBeenCalled()
  })

  it("keeps a tenant's own key and sender untouched", async () => {
    const sent = await sentFrom({ apiKey: 're_tenant_key', from: 'Club <club@example.org>' })
    expect(sent.from).toBe('Club <club@example.org>')
  })

  it('accepts "Name <address>" as the stored sender and refuses a value without an address', () => {
    expect(
      resendCredentialsSchema.safeParse({ apiKey: 'k', fromAddress: `Vereino <${OPERATOR_ADDRESS}>` }).success,
    ).toBe(true)
    expect(resendCredentialsSchema.safeParse({ apiKey: 'k', fromAddress: 'Vereino' }).success).toBe(false)
  })
})
