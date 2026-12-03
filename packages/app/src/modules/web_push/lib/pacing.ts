// Per-club pacing of sends (web push spec REQ-WP09, Q-WP06; #1123): at most `max` sends per club in any second, the
// shape of `foundation`'s `createClubSendRateLimiter` (which is not public). Per process: the worker and the sweep of
// one process share it; idle clubs are forgotten so the map stays small.

export type ClubPacer = { acquire(clubKey: string): Promise<void> }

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
  const sent = new Map<string, number[]>()

  function prune(times: number[], at: number): number[] {
    return times.filter((time) => at - time < windowMs)
  }

  return {
    async acquire(clubKey) {
      for (;;) {
        const at = now()
        if (sent.size > maxClubs) {
          for (const [key, times] of sent) if (prune(times, at).length === 0) sent.delete(key)
        }
        const times = prune(sent.get(clubKey) ?? [], at)
        if (times.length < options.max) {
          times.push(at)
          sent.set(clubKey, times)
          return
        }
        sent.set(clubKey, times)
        await sleep(Math.max(1, windowMs - (at - (times[0] as number))))
      }
    },
  }
}
