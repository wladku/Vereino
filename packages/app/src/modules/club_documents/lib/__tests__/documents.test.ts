import { describe, expect, it } from '@jest/globals'
import { CLUB_DOCUMENTS_CLUB_TABLES } from '../club-tables'
import {
  BODY_MAX,
  bodySha256,
  datesProblem,
  editProblem,
  normalizeBody,
  publishProblem,
  scopeProblem,
  statusAfter,
  storedScope,
  versionAsksAgain,
} from '../documents'
import { errorCodes } from '../error-codes'

describe('normalizeBody', () => {
  it('folds line ends, trims trailing spaces and blank lines around the text', () => {
    expect(normalizeBody('\r\n\n§1. Zajęcia  \r\n\r\n§2. Uczestnik\t\r\n\n')).toBe('§1. Zajęcia\n\n§2. Uczestnik')
  })

  it('keeps leading spaces of a line (simple lists)', () => {
    expect(normalizeBody('Lista:\n  - jeden\r- dwa')).toBe('Lista:\n  - jeden\n- dwa')
  })

  it('keeps other trailing white space, which is part of the hashed text', () => {
    expect(normalizeBody('a\u00a0\nb\u00a0 ')).toBe('a\u00a0\nb\u00a0')
  })

  it('stays linear on long inner runs of spaces and blank lines', () => {
    // With a backtracking pattern each of these takes tens of seconds, far over the test's time limit.
    const spaces = `a${' '.repeat(200_000)}b`
    const blankLines = `a${'\n'.repeat(200_000)}b`
    expect(normalizeBody(spaces) === spaces).toBe(true)
    expect(normalizeBody(blankLines) === blankLines).toBe(true)
  })

  it('answers null for nothing or only blanks', () => {
    expect(normalizeBody(null)).toBeNull()
    expect(normalizeBody(undefined)).toBeNull()
    expect(normalizeBody(' \n \r\n')).toBeNull()
  })
})

describe('bodySha256', () => {
  it('hashes the exact UTF-8 text as hex', () => {
    expect(bodySha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(bodySha256('zażółć')).toHaveLength(64)
  })
})

describe('scopeProblem and storedScope', () => {
  it('accepts the ids that fit the kind', () => {
    expect(scopeProblem({ scopeKind: 'club' })).toBeNull()
    expect(scopeProblem({ scopeKind: 'section', sectionId: 's' })).toBeNull()
    expect(scopeProblem({ scopeKind: 'group', groupId: 'g', sectionId: null })).toBeNull()
  })

  it('refuses ids that do not fit', () => {
    expect(scopeProblem({ scopeKind: 'club', sectionId: 's' })).toBe('scope_mismatch')
    expect(scopeProblem({ scopeKind: 'club', groupId: 'g' })).toBe('scope_mismatch')
    expect(scopeProblem({ scopeKind: 'section' })).toBe('scope_mismatch')
    expect(scopeProblem({ scopeKind: 'section', sectionId: 's', groupId: 'g' })).toBe('scope_mismatch')
    expect(scopeProblem({ scopeKind: 'group' })).toBe('scope_mismatch')
    expect(scopeProblem({ scopeKind: 'group', groupId: 'g', sectionId: 's' })).toBe('scope_mismatch')
  })

  it('stores only the id of the kind', () => {
    expect(storedScope({ scopeKind: 'club', sectionId: 's', groupId: 'g' })).toEqual({
      scopeKind: 'club',
      sectionId: null,
      groupId: null,
    })
    expect(storedScope({ scopeKind: 'section', sectionId: 's', groupId: 'g' })).toEqual({
      scopeKind: 'section',
      sectionId: 's',
      groupId: null,
    })
    expect(storedScope({ scopeKind: 'group', sectionId: 's', groupId: 'g' })).toEqual({
      scopeKind: 'group',
      sectionId: null,
      groupId: 'g',
    })
    expect(storedScope({ scopeKind: 'section' })).toEqual({ scopeKind: 'section', sectionId: null, groupId: null })
    expect(storedScope({ scopeKind: 'group' })).toEqual({ scopeKind: 'group', sectionId: null, groupId: null })
  })
})

describe('datesProblem', () => {
  it('refuses an end before the start only', () => {
    expect(datesProblem('2026-09-01', '2026-08-31')).toBe('dates_inverted')
    expect(datesProblem('2026-09-01', '2026-09-01')).toBeNull()
    expect(datesProblem(null, '2026-08-31')).toBeNull()
    expect(datesProblem('2026-09-01', null)).toBeNull()
  })
})

describe('editProblem', () => {
  it('refuses any edit of an archived document', () => {
    expect(editProblem({ status: 'archived', everPublished: true }, { kindChanged: false, scopeChanged: false })).toBe(
      'wrong_status',
    )
  })

  it('fixes the kind and the scope after the first publish', () => {
    const published = { status: 'published' as const, everPublished: true }
    expect(editProblem(published, { kindChanged: true, scopeChanged: false })).toBe('fixed_after_publish')
    expect(editProblem(published, { kindChanged: false, scopeChanged: true })).toBe('fixed_after_publish')
    expect(editProblem(published, { kindChanged: false, scopeChanged: false })).toBeNull()
    expect(editProblem({ status: 'draft', everPublished: false }, { kindChanged: true, scopeChanged: true })).toBeNull()
  })
})

describe('publishProblem', () => {
  const base = { status: 'draft' as const, draftBody: 'Text', nextNumber: 1, asksAgain: true, changeReason: null }

  it('publishes a first version with a body', () => {
    expect(publishProblem(base)).toBeNull()
    expect(publishProblem({ ...base, asksAgain: false })).toBeNull()
  })

  it('refuses an archived document, an empty or too long body', () => {
    expect(publishProblem({ ...base, status: 'archived' })).toBe('wrong_status')
    expect(publishProblem({ ...base, draftBody: null })).toBe('empty_body')
    expect(publishProblem({ ...base, draftBody: 'x'.repeat(BODY_MAX + 1) })).toBe('body_too_long')
  })

  it('needs a reason for a correction', () => {
    const later = { ...base, status: 'published' as const, nextNumber: 2, asksAgain: false }
    expect(publishProblem(later)).toBe('reason_required')
    expect(publishProblem({ ...later, changeReason: '  ' })).toBe('reason_required')
    expect(publishProblem({ ...later, changeReason: 'poprawka literówki' })).toBeNull()
    expect(publishProblem({ ...later, asksAgain: true })).toBeNull()
  })

  it('makes version 1 always ask', () => {
    expect(versionAsksAgain(1, false)).toBe(true)
    expect(versionAsksAgain(2, false)).toBe(false)
    expect(versionAsksAgain(2, true)).toBe(true)
  })
})

describe('statusAfter', () => {
  it('archives a published document and restores an archived one only', () => {
    expect(statusAfter('archive', 'published')).toBe('archived')
    expect(statusAfter('archive', 'draft')).toBeNull()
    expect(statusAfter('archive', 'archived')).toBeNull()
    expect(statusAfter('restore', 'archived')).toBe('published')
    expect(statusAfter('restore', 'published')).toBeNull()
  })
})

describe('module tables and codes', () => {
  it('lists the three phase 1 tables and the phase 3 sign-up answers', () => {
    expect(CLUB_DOCUMENTS_CLUB_TABLES).toEqual([
      'club_documents_documents',
      'club_documents_versions',
      'club_documents_confirmations',
      'club_documents_signup_answers',
    ])
  })

  it('keys every error code under the module catalog', () => {
    for (const entry of errorCodes) expect(entry.messageKey).toBe(`club_documents.errors.${entry.code}`)
    expect(new Set(errorCodes.map((entry) => entry.code)).size).toBe(errorCodes.length)
  })
})
