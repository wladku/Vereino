import { describe, expect, it } from '@jest/globals'
import { invalidFields, missingFields } from '../dialog-fields'

describe('dialog fields (#999)', () => {
  it('requires the agreed tier to mark a club paid, the reason elsewhere', () => {
    expect(missingFields('mark-paid', { agreedTierLabel: '  ', reason: '' })).toEqual(['agreedTierLabel'])
    expect(missingFields('mark-paid', { agreedTierLabel: 'M', reason: '' })).toEqual([])
    expect(missingFields('extend', { agreedTierLabel: '', reason: ' ' })).toEqual(['reason'])
    expect(missingFields('end', { agreedTierLabel: '', reason: 'done' })).toEqual([])
    expect(missingFields('edit', { agreedTierLabel: '', reason: '' })).toEqual(['reason'])
  })

  it('reads the dialog fields named by validation details', () => {
    const error = Object.assign(new Error('Validation failed'), {
      details: [
        { path: ['agreedTierLabel'], code: 'too_small' },
        { path: ['agreedTierLabel'], code: 'too_big' },
        { path: ['reason'], code: 'too_small' },
        { path: ['updatedAt'], code: 'invalid_type' },
        { path: 'agreedTierLabel' },
        { code: 'custom' },
        null,
      ],
    })
    expect(invalidFields(error)).toEqual(['agreedTierLabel', 'reason'])
  })

  it('reads nothing from an error without validation details', () => {
    expect(invalidFields(new Error('boom'))).toEqual([])
    expect(invalidFields({ details: 'agreedTierLabel' })).toEqual([])
    expect(invalidFields(null)).toEqual([])
  })
})
