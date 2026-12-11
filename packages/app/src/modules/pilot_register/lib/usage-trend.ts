// The 7-day trend of the usage list (operator usage statistics spec *Rules* → Trend; REQ-US03; #1396): accounts
// signed in during the last 7 days on the latest day against the value 7 days earlier. Up at +10 % or more, down at
// −10 % or less, flat between; no trend when either value is absent or both are 0.
export type TrendDirection = 'up' | 'down' | 'flat'

export type UsageTrend = { direction: TrendDirection; percent: number }

/** The threshold in percent (inclusive) for an arrow up or down. */
export const TREND_THRESHOLD_PERCENT = 10

export function usageTrend(latest: number | null, earlier: number | null): UsageTrend | null {
  if (latest === null || earlier === null || (latest === 0 && earlier === 0)) return null
  // From 0 to any count is a full rise (shown as +100 %).
  const percent = earlier === 0 ? 100 : Math.round(((latest - earlier) / earlier) * 100)
  if (percent >= TREND_THRESHOLD_PERCENT) return { direction: 'up', percent }
  if (percent <= -TREND_THRESHOLD_PERCENT) return { direction: 'down', percent }
  return { direction: 'flat', percent }
}
