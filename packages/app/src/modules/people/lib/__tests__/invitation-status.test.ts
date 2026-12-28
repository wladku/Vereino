// The counts-only activation report (gap analysis round 3, P27; #2050): the channel of an active account, the state
// of an invited one, and the counts of the shell command `people invitations status`.
import { describe, expect, it } from '@jest/globals'
import {
  activationChannel,
  invitationStatus,
  invitationStatusCounts,
  type StatusContact,
  type StatusLink,
} from '../invitation-status'

const NOW = new Date('2027-01-20T12:00:00Z')
const at = (iso: string) => new Date(iso)

const link = (overrides: Partial<StatusLink> = {}): StatusLink => ({
  createdByUserId: null,
  usedCount: 0,
  lastUsedAt: null,
  expiresAt: at('2027-01-10T00:00:00Z'),
  revokedAt: null,
  ...overrides,
})
const used = (createdByUserId: string | null, lastUsedAt: string | null): StatusLink =>
  link({ createdByUserId, usedCount: 1, lastUsedAt: lastUsedAt ? at(lastUsedAt) : null })
const contact = (overrides: Partial<StatusContact> = {}): StatusContact => ({
  accountState: 'active',
  links: [],
  liveSetupLink: false,
  ...overrides,
})

describe('activationChannel', () => {
  it('is the first e-mail without a link, or with links never used', () => {
    expect(activationChannel([])).toBe('first_email')
    expect(activationChannel([link(), link({ createdByUserId: 'staff-1' })])).toBe('first_email')
  })
  it('is the reminder link for a used link without a creator, the staff link for one with a creator', () => {
    expect(activationChannel([used(null, '2027-01-05T10:00:00Z')])).toBe('reminder_link')
    expect(activationChannel([used('staff-1', '2027-01-05T10:00:00Z')])).toBe('staff_link')
  })
  it('counts an account that used both the first e-mail and a later link once, by the link', () => {
    // The first e-mail leaves no row; the used reminder link is the only trace, so the account counts by it.
    expect(activationChannel([link(), used(null, '2027-01-08T09:00:00Z')])).toBe('reminder_link')
  })
  it('takes the most recently used link when several were used, whatever their order', () => {
    const reminder = used(null, '2027-01-05T10:00:00Z')
    const staff = used('staff-1', '2027-01-07T10:00:00Z')
    expect(activationChannel([reminder, staff])).toBe('staff_link')
    expect(activationChannel([staff, reminder])).toBe('staff_link')
    expect(activationChannel([used('staff-1', '2027-01-03T10:00:00Z'), used(null, '2027-01-04T10:00:00Z')])).toBe(
      'reminder_link',
    )
  })
  it('treats a used link without a time as the oldest', () => {
    expect(activationChannel([used('staff-1', null), used(null, '2027-01-04T10:00:00Z')])).toBe('reminder_link')
    expect(activationChannel([used(null, '2027-01-04T10:00:00Z'), used('staff-1', null)])).toBe('reminder_link')
    expect(activationChannel([used('staff-1', null)])).toBe('staff_link')
  })
})

describe('invitationStatus', () => {
  it('reads an active account by its channel', () => {
    expect(invitationStatus(contact({ links: [used('staff-1', '2027-01-02T00:00:00Z')] }), NOW)).toBe('staff_link')
  })
  it('is still invited with a live password-setup link or a live personal link', () => {
    expect(invitationStatus(contact({ accountState: 'invited', liveSetupLink: true }), NOW)).toBe('still_invited')
    const live = link({ expiresAt: at('2027-01-25T00:00:00Z') })
    expect(invitationStatus(contact({ accountState: 'invited', links: [live] }), NOW)).toBe('still_invited')
  })
  it('is expired when every way in has ended: links expired, revoked or none', () => {
    const revoked = link({ expiresAt: at('2027-01-25T00:00:00Z'), revokedAt: at('2027-01-15T00:00:00Z') })
    const endsNow = link({ expiresAt: NOW })
    expect(invitationStatus(contact({ accountState: 'invited' }), NOW)).toBe('expired')
    expect(invitationStatus(contact({ accountState: 'invited', links: [revoked, endsNow, link()] }), NOW)).toBe(
      'expired',
    )
  })
  it('follows no contact without an account or with a blocked one', () => {
    expect(invitationStatus(contact({ accountState: 'none' }), NOW)).toBeNull()
    expect(invitationStatus(contact({ accountState: 'blocked', liveSetupLink: true }), NOW)).toBeNull()
  })
})

describe('invitationStatusCounts', () => {
  it('is all zeros without contacts', () => {
    expect(invitationStatusCounts([], NOW)).toEqual({
      invited: 0,
      activatedFirstEmail: 0,
      activatedReminderLink: 0,
      activatedStaffLink: 0,
      stillInvited: 0,
      expired: 0,
    })
  })
  it('counts each followed contact once and skips the others', () => {
    const contacts: StatusContact[] = [
      contact(),
      contact({ links: [link()] }),
      contact({ links: [used(null, '2027-01-06T00:00:00Z')] }),
      contact({ links: [used(null, '2027-01-06T00:00:00Z'), used('staff-1', '2027-01-07T00:00:00Z')] }),
      contact({ accountState: 'invited', liveSetupLink: true }),
      contact({ accountState: 'invited' }),
      contact({ accountState: 'invited', links: [link()] }),
      contact({ accountState: 'none' }),
      contact({ accountState: 'blocked' }),
    ]
    expect(invitationStatusCounts(contacts, NOW)).toEqual({
      invited: 7,
      activatedFirstEmail: 2,
      activatedReminderLink: 1,
      activatedStaffLink: 1,
      stillInvited: 1,
      expired: 2,
    })
  })
})
