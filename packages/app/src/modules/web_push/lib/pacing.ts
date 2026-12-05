// Per-club pacing of sends (web push spec REQ-WP09, Q-WP06; #1123): at most `max` sends per club in any second, the
// shape of `foundation`'s `createClubSendRateLimiter` (which is not public). Per process: the worker and the sweep of
// one process share it; idle clubs are forgotten so the map stays small.
//
// A slot counts from the moment its send finishes, not from the moment it starts: a send in flight counts as "now",
// and its window opens when the caller calls `done`. The push service sees a request somewhere between the two, so a
// slow first send of a burst (connection set-up, encryption under load) can no longer let the eleventh request reach
// it less than a second after the first one did.

export type ClubPacer = {
  /** Waits for a free slot of the club and holds it; call the returned `done` once the send has finished. */
  acquire(clubKey: string): Promise<() => void>
}

type Slot = { at: number | null }

export function createClubPacer(options: {
  max: number
  windowMs?: number
  /** How long to wait when every slot of the club is still in flight (no finish time to wait for). */
  inFlightPollMs?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  maxClubs?: number
}): ClubPacer {
  const windowMs = options.windowMs ?? 1000
  const inFlightPollMs = options.inFlightPollMs ?? 50
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const maxClubs = options.maxClubs ?? 200
  const sent = new Map<string, Slot[]>()

  function live(slots: Slot[], at: number): Slot[] {
    return slots.filter((slot) => slot.at === null || at - slot.at < windowMs)
  }

  return {
    async acquire(clubKey) {
      for (;;) {
        const at = now()
        if (sent.size > maxClubs) {
          for (const [key, slots] of sent) if (live(slots, at).length === 0) sent.delete(key)
        }
        const slots = live(sent.get(clubKey) ?? [], at)
        sent.set(clubKey, slots)
        if (slots.length < options.max) {
          const slot: Slot = { at: null }
          slots.push(slot)
          return () => {
            if (slot.at === null) slot.at = now()
          }
        }
        const finished = slots.flatMap((slot) => (slot.at === null ? [] : [slot.at]))
        await sleep(finished.length > 0 ? Math.max(1, windowMs - (at - Math.min(...finished))) : inFlightPollMs)
      }
    },
  }
}
