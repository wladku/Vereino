import { describe, expect, it } from '@jest/globals'
import {
  SIGNUP_DOCUMENTS_MAX,
  isPublicDocument,
  isUuid,
  publicDocumentPath,
  signupAnswerAllowed,
  signupConfirmer,
  signupDocuments,
  signupQuestionKey,
  versionIdOfKey,
  type SignupCandidate,
} from '../signup'

const VERSION = '0B6C1A2E-3F4D-4a5b-8c9d-0e1f2a3b4c5d'

const doc = (overrides: Partial<SignupCandidate> & { id: string }): SignupCandidate => ({
  title: 'Rules',
  scopeKind: 'club',
  sectionId: null,
  status: 'published',
  validUntil: null,
  currentVersionId: 'v-1',
  ...overrides,
})

describe('question keys of versions (#1699)', () => {
  it('turns a version id into a key and back', () => {
    const key = signupQuestionKey(VERSION)
    expect(key).toBe('v0b6c1a2e3f4d4a5b8c9d0e1f2a3b4c5d')
    expect(key).toMatch(/^[a-z][a-z0-9_]{0,47}$/)
    expect(versionIdOfKey(key)).toBe(VERSION.toLowerCase())
    expect(versionIdOfKey('v123')).toBeNull()
    expect(versionIdOfKey('q0b6c1a2e3f4d4a5b8c9d0e1f2a3b4c5d')).toBeNull()
  })

  it('recognises a version id', () => {
    expect(isUuid(VERSION)).toBe(true)
    expect(isUuid('not-a-uuid')).toBe(false)
  })
})

describe('signupDocuments', () => {
  const today = '2026-12-17'

  it('asks the club- and section-wide documents that ask today, club-wide first, then by title', () => {
    const documents = [
      doc({ id: 'd1', title: 'Section B rules', scopeKind: 'section', sectionId: 'b' }),
      doc({ id: 'd2', title: 'Section A rules', scopeKind: 'section', sectionId: 'a' }),
      doc({ id: 'd3', title: 'Zeta', scopeKind: 'club' }),
      doc({ id: 'd4', title: 'Alpha', scopeKind: 'club' }),
      doc({ id: 'd0', title: 'Alpha', scopeKind: 'club' }),
      doc({ id: 'd5', title: 'Group', scopeKind: 'group' }),
      doc({ id: 'd6', title: 'Draft', status: 'draft', currentVersionId: null }),
      doc({ id: 'd7', title: 'Archived', status: 'archived' }),
      doc({ id: 'd8', title: 'Past', validUntil: '2026-12-16' }),
      doc({ id: 'd9', title: 'Last day', validUntil: today }),
      doc({ id: 'd10', title: 'No version', currentVersionId: null }),
    ]
    expect(signupDocuments(documents, 'a', today).map((d) => d.id)).toEqual(['d0', 'd4', 'd9', 'd3', 'd2'])
  })

  it('stops at the per-module limit', () => {
    const many = Array.from({ length: SIGNUP_DOCUMENTS_MAX + 2 }, (_, index) =>
      doc({ id: `d${String(index).padStart(2, '0')}`, title: 'Same' }),
    )
    expect(signupDocuments(many, 'a', '2026-12-17')).toHaveLength(SIGNUP_DOCUMENTS_MAX)
  })
})

describe('the public text page', () => {
  it('builds the path on the club address and shows only published club- or section-wide documents', () => {
    expect(publicDocumentPath('my club', VERSION)).toBe(`/p/my%20club/documents/${VERSION}`)
    expect(isPublicDocument({ status: 'published', scopeKind: 'club' })).toBe(true)
    expect(isPublicDocument({ status: 'published', scopeKind: 'section', deletedAt: null })).toBe(true)
    expect(isPublicDocument({ status: 'published', scopeKind: 'group' })).toBe(false)
    expect(isPublicDocument({ status: 'draft', scopeKind: 'club' })).toBe(false)
    expect(isPublicDocument({ status: 'archived', scopeKind: 'club' })).toBe(false)
    expect(isPublicDocument({ status: 'published', scopeKind: 'club', deletedAt: new Date() })).toBe(false)
  })
})

describe('signupAnswerAllowed', () => {
  it("stores an answer to a published club-wide document or one of the form's section", () => {
    expect(signupAnswerAllowed({ status: 'published', scopeKind: 'club' }, 'a')).toBe(true)
    expect(signupAnswerAllowed({ status: 'published', scopeKind: 'section', sectionId: 'a' }, 'a')).toBe(true)
    expect(signupAnswerAllowed({ status: 'published', scopeKind: 'section', sectionId: 'b' }, 'a')).toBe(false)
    expect(signupAnswerAllowed({ status: 'archived', scopeKind: 'club' }, 'a')).toBe(false)
    expect(signupAnswerAllowed({ status: 'published', scopeKind: 'group' }, 'a')).toBe(false)
  })
})

describe('signupConfirmer', () => {
  it('names the guardian of a child and the adult applicant themself', () => {
    expect(signupConfirmer({ participantPersonId: 'c', guardianPersonId: 'g' })).toEqual({
      byPersonId: 'g',
      byRole: 'guardian',
    })
    expect(signupConfirmer({ participantPersonId: 'a', guardianPersonId: null })).toEqual({
      byPersonId: 'a',
      byRole: 'self',
    })
    expect(signupConfirmer({ participantPersonId: 'a', guardianPersonId: 'a' })).toEqual({
      byPersonId: 'a',
      byRole: 'self',
    })
  })
})
