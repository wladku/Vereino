// The 7-day trend of the operator usage statistics (operator usage statistics spec *Rules* → Trend; REQ-US03; #1400).
// Pure: `signins_7d.any` of the latest day against the value 7 days earlier — up from +10 %, down from −10 %, flat in
// between; no trend when either value is absent or both are 0. From 0 to more the trend is up without a percent.

export type UsageTrendDirection = 'up' | 'down' | 'flat'

export type UsageTrend = { direction: UsageTrendDirection; percent: number | null }

/** The threshold of a change, in percent. */
export const TREND_THRESHOLD_PERCENT = 10

export function usageTrend(latest: number | null, earlier: number | null): UsageTrend | null {
  if (latest === null || earlier === null) return null
  if (latest === 0 && earlier === 0) return null
  if (earlier === 0) return { direction: 'up', percent: null }
  const percent = Math.round(((latest - earlier) / earlier) * 100)
  if (percent >= TREND_THRESHOLD_PERCENT) return { direction: 'up', percent }
  if (percent <= -TREND_THRESHOLD_PERCENT) return { direction: 'down', percent }
  return { direction: 'flat', percent }
}
