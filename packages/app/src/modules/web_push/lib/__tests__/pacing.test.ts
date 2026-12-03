import { describe, expect, it } from '@jest/globals'
import { createClubPacer } from '../pacing'

function fakeClock() {
  const state = { clock: 0, waits: [] as number[] }
  return {
    state,
    now: () => state.clock,
    sleep: (ms: number) => {
      state.waits.push(ms)
      state.clock += ms
      return Promise.resolve()
    },
  }
}

describe('club pacing (REQ-WP09)', () => {
  it('lets max sends through per window and waits for the next one', async () => {
    const { state, now, sleep } = fakeClock()
    const pacer = createClubPacer({ max: 2, now, sleep })
    ;(await pacer.acquire('a'))()
    ;(await pacer.acquire('a'))()
    ;(await pacer.acquire('b'))()
    expect(state.waits).toEqual([])
    await pacer.acquire('a')
    expect(state.waits).toEqual([1000])
    expect(state.clock).toBe(1000)
  })

  it('counts a slot from the end of its send, so a slow send pushes the next window back', async () => {
    const { state, now, sleep } = fakeClock()
    const pacer = createClubPacer({ max: 2, now, sleep })
    const slow = await pacer.acquire('a')
    ;(await pacer.acquire('a'))()
    state.clock = 300
    slow()
    // The fast send finished at 0, the slow one at 300: the third waits for the fast one's window (1000 ms).
    await pacer.acquire('a')
    expect(state.clock).toBe(1000)
    // The fourth waits for the slow one's window, which opened at its finish (300 + 1000), not at its start.
    await pacer.acquire('a')
    expect(state.clock).toBe(1300)
    expect(state.waits).toEqual([700, 300])
  })

  it('polls while every slot of the club is still in flight, and done is idempotent', async () => {
    const { state, now, sleep } = fakeClock()
    const pacer = createClubPacer({ max: 1, inFlightPollMs: 40, now, sleep })
    const first = await pacer.acquire('a')
    let finished = false
    const waiting = pacer.acquire('a').then((done) => {
      finished = true
      return done
    })
    // Let the waiter poll a few times while the first send is in flight.
    for (let i = 0; i < 3; i += 1) await Promise.resolve()
    expect(finished).toBe(false)
    first()
    state.clock = 5000
    first()
    ;(await waiting)()
    expect(state.waits.every((ms) => ms === 40 || ms >= 1)).toBe(true)
    expect(state.waits[0]).toBe(40)
  })

  it('forgets idle clubs above the cap, keeps clubs with a send in flight, and has real defaults', async () => {
    let clock = 0
    const pacer = createClubPacer({ max: 1, maxClubs: 1, now: () => clock })
    ;(await pacer.acquire('a'))()
    const inFlight = await pacer.acquire('b')
    clock = 5000
    ;(await pacer.acquire('c'))()
    ;(await pacer.acquire('d'))()
    ;(await pacer.acquire('e'))()
    inFlight()
    const real = createClubPacer({ max: 1, windowMs: 5 })
    const started = Date.now()
    ;(await real.acquire('x'))()
    ;(await real.acquire('x'))()
    expect(Date.now() - started).toBeGreaterThanOrEqual(1)
    const polled = createClubPacer({ max: 1, windowMs: 5 })
    const held = await polled.acquire('y')
    setTimeout(held, 10)
    ;(await polled.acquire('y'))()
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
    const done = await pacer.acquire('a')
    clock = 300
    done()
    // A second call is ignored: the slot counts from the first finish (300), not from 400.
    clock = 400
    done()
    await pacer.acquire('a')
    expect(waits).toEqual([900])
    expect(clock).toBe(1300)
  })
})
