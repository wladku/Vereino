import { describe, expect, it, jest } from '@jest/globals'
import {
  ANONYMIZE_COMMAND_ID,
  AUDIT_STRIP_ATTEMPTS,
  AUDIT_STRIP_DELAY_MS,
  PERSON_AUDIT_ENTITY,
  personAuditRefs,
  strippedOnAnonymize,
  stripWithRetry,
  type AuditStripPass,
  type AuditStripRef,
} from '../audit-strip'

const ORG = 'org-1'

function ref(recordId: string): AuditStripRef {
  return { entityType: PERSON_AUDIT_ENTITY, recordId, organizationId: ORG }
}

describe('personAuditRefs (#1664)', () => {
  it('names each distinct person once, in the club organization, and skips empty ids', () => {
    expect(personAuditRefs(ORG, ['p1', 'p2', 'p1', ''])).toEqual([ref('p1'), ref('p2')])
    expect(personAuditRefs(ORG, [])).toEqual([])
  })
})

type StripFn = (refs: readonly AuditStripRef[]) => Promise<AuditStripPass>

function stripReturning(...passes: AuditStripPass[]) {
  const last = passes[passes.length - 1]
  return jest.fn<StripFn>(() => Promise.resolve(passes.length > 1 ? (passes.shift() as AuditStripPass) : last))
}

describe('stripWithRetry (#1664)', () => {
  const noSleep = () => Promise.resolve()

  it('strips once when nothing is pending', async () => {
    const strip = stripReturning({ stripped: 3, pending: 0, pendingRefs: [] })
    const sleep = jest.fn(noSleep)
    expect(await stripWithRetry(strip, [ref('p1')], { sleep })).toEqual({ stripped: 3, pending: 0 })
    expect(strip).toHaveBeenCalledTimes(1)
    expect(sleep).not.toHaveBeenCalled()
  })

  it('does nothing without refs', async () => {
    const strip = stripReturning({ stripped: 1, pending: 0, pendingRefs: [] })
    expect(await stripWithRetry(strip, [], { sleep: noSleep })).toEqual({ stripped: 0, pending: 0 })
    expect(strip).not.toHaveBeenCalled()
  })

  it('retries only the pending refs after a growing pause and sums the rows', async () => {
    const strip = stripReturning(
      { stripped: 2, pending: 1, pendingRefs: [ref('p2')] },
      { stripped: 1, pending: 0, pendingRefs: [] },
    )
    const sleep = jest.fn(noSleep)
    const outcome = await stripWithRetry(strip, [ref('p1'), ref('p2')], { sleep, delayMs: 10 })
    expect(outcome).toEqual({ stripped: 3, pending: 0 })
    expect(strip.mock.calls.map(([refs]) => refs)).toEqual([[ref('p1'), ref('p2')], [ref('p2')]])
    expect(sleep.mock.calls).toEqual([[10]])
  })

  it('keeps the refs when a pass names none and reports what is still pending after the last attempt', async () => {
    const strip = stripReturning({ stripped: 0, pending: 2, pendingRefs: [] })
    const sleep = jest.fn(noSleep)
    expect(await stripWithRetry(strip, [ref('p1')], { sleep })).toEqual({ stripped: 0, pending: 2 })
    expect(strip).toHaveBeenCalledTimes(AUDIT_STRIP_ATTEMPTS)
    expect(strip.mock.calls.every(([refs]) => refs.length === 1 && refs[0].recordId === 'p1')).toBe(true)
    expect(sleep.mock.calls).toEqual([[AUDIT_STRIP_DELAY_MS], [AUDIT_STRIP_DELAY_MS * 2], [AUDIT_STRIP_DELAY_MS * 3]])
  })

  it('runs at least once whatever the attempts', async () => {
    const strip = stripReturning({ stripped: 1, pending: 1, pendingRefs: [ref('p1')] })
    expect(await stripWithRetry(strip, [ref('p1')], { sleep: noSleep, attempts: 0 })).toEqual({
      stripped: 1,
      pending: 1,
    })
    expect(strip).toHaveBeenCalledTimes(1)
  })
})

describe('strippedOnAnonymize (#1664)', () => {
  const done = { auditRowsStripped: 4, auditRowsPending: 0 }

  it('is true when the anonymisation entry records a complete strip', () => {
    expect(ANONYMIZE_COMMAND_ID).toBe('people.persons.anonymize')
    expect(
      strippedOnAnonymize([
        { commandId: 'people.persons.create', contextJson: null },
        { commandId: ANONYMIZE_COMMAND_ID, contextJson: done },
      ]),
    ).toBe(true)
    expect(
      strippedOnAnonymize([{ commandId: ANONYMIZE_COMMAND_ID, contextJson: { ...done, auditRowsStripped: 0 } }]),
    ).toBe(true)
  })

  it('is false before #1664, after a failure, with rows pending, or without the entry or its context', () => {
    expect(strippedOnAnonymize([])).toBe(false)
    expect(strippedOnAnonymize([{ commandId: 'people.persons.update', contextJson: done }])).toBe(false)
    expect(strippedOnAnonymize([{ commandId: ANONYMIZE_COMMAND_ID, contextJson: null }])).toBe(false)
    expect(strippedOnAnonymize([{ commandId: ANONYMIZE_COMMAND_ID, contextJson: 'text' }])).toBe(false)
    expect(strippedOnAnonymize([{ commandId: ANONYMIZE_COMMAND_ID, contextJson: { reason: 'x' } }])).toBe(false)
    expect(
      strippedOnAnonymize([{ commandId: ANONYMIZE_COMMAND_ID, contextJson: { ...done, auditRowsPending: 1 } }]),
    ).toBe(false)
    expect(
      strippedOnAnonymize([{ commandId: ANONYMIZE_COMMAND_ID, contextJson: { ...done, auditStripFailed: true } }]),
    ).toBe(false)
  })
})
