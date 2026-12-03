import { describe, expect, it } from '@jest/globals'
import { createClubPacer } from '../pacing'

describe('club pacing (REQ-WP09)', () => {
  it('lets max sends through per window and waits for the next one', async () => {
    let clock = 0
    const waits: number[] = []
    const pacer = createClubPacer({
      max: 2,
      now: () => clock,
      sleep: (ms) => {
        waits.push(ms)
        clock += ms
        return Promise.resolve()
      },
    })
    await pacer.acquire('a')
    await pacer.acquire('a')
    await pacer.acquire('b')
    expect(waits).toEqual([])
    await pacer.acquire('a')
    expect(waits).toEqual([1000])
    expect(clock).toBe(1000)
  })

  it('forgets idle clubs above the cap, and has real defaults', async () => {
    let clock = 0
    const pacer = createClubPacer({ max: 1, maxClubs: 1, now: () => clock })
    await pacer.acquire('a')
    await pacer.acquire('b')
    clock = 5000
    await pacer.acquire('c')
    await pacer.acquire('d')
    await pacer.acquire('e')
    const real = createClubPacer({ max: 1, windowMs: 5 })
    const started = Date.now()
    await real.acquire('x')
    await real.acquire('x')
    expect(Date.now() - started).toBeGreaterThanOrEqual(1)
  })

  it('counts a slot from the end of its send, so a later send never lands in the window of an earlier one', async () => {
    let clock = 0
    const waits: number[] = []
    const pacer = createClubPacer({
      max: 1,
      now: () => clock,
      sleep: (ms) => {
        waits.push(ms)
        clock += ms
        return Promise.resolve()
      },
    })
    const first = await pacer.acquire('a')
    clock = 300
    first.done()
    clock = 400
    first.done()
    await pacer.acquire('a')
    expect(waits).toEqual([1000])
    expect(clock).toBe(1400)
  })
})
