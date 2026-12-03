// Per-club pacing of sends (web push spec REQ-WP09, Q-WP06; #1123): at most `max` sends per club in any second, the
// shape of `foundation`'s `createClubSendRateLimiter` (which is not public). Per process: the worker and the sweep of
// one process share it; idle clubs are forgotten so the map stays small.
//
// A slot counts from when its send is let through until the window after the send finished (`done`, #1124): a send let
// through later never starts within a window of an earlier one's arrival at the push service, whatever the latency of
// each request (counting from the start alone let a slow first and a fast eleventh request land in the same second).

/** Call `done` when the send has finished (answered or failed); its slot then counts from that instant. */
export type PacerSlot = { done(): void }

export type ClubPacer = { acquire(clubKey: string): Promise<PacerSlot> }

export function createClubPacer(options: {
  max: number
  windowMs?: number
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  maxClubs?: number
}): ClubPacer {
  const windowMs = options.windowMs ?? 1000
  const now = options.now ?? Date.now
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const maxClubs = options.maxClubs ?? 200
  const sent = new Map<string, { at: number }[]>()

  function prune(slots: { at: number }[], at: number): { at: number }[] {
    return slots.filter((slot) => at - slot.at < windowMs)
  }

  return {
    async acquire(clubKey) {
      for (;;) {
        const at = now()
        if (sent.size > maxClubs) {
          for (const [key, slots] of sent) if (prune(slots, at).length === 0) sent.delete(key)
        }
        const slots = prune(sent.get(clubKey) ?? [], at)
        if (slots.length < options.max) {
          const slot = { at }
          slots.push(slot)
          sent.set(clubKey, slots)
          return {
            done() {
              slot.at = Math.max(slot.at, now())
            },
          }
        }
        sent.set(clubKey, slots)
        const oldest = Math.min(...slots.map((slot) => slot.at))
        await sleep(Math.max(1, windowMs - (at - oldest)))
      }
    },
  }
}
