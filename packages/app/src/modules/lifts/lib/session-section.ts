// Whether the "Lifts" section of a session page reads the session's lifts (#1908). The route answers 404 for a caller
// who is not eligible on the session (REQ-LF06: guardian of a minor participant, participant or the session's staff),
// and a widget on a `/club` spot makes no call the caller would be refused (lesson
// `club-spot-widgets-hide-themselves-when-refused`). The spot context tells the widget enough: the member read found
// the session (the reader or a ward is on it) or the reader runs it as its coach. A section coordinator who reads the
// session only as the coordinator is not eligible, so the section stays away without a request. A cancelled session gets
// no section either (#1909): the page says it is cancelled, and an invitation to share cars to it would say the opposite.

export type SessionLiftsSpotContext = {
  occurrence?: { id?: string | null; status?: string | null } | null
  liftsEnabled?: boolean
  /** The member read of the session page found the session (the reader or one of their wards is on it). */
  memberSession?: boolean
  /** The staff perspective whose read found the session (`coach` or `coordinator`); null without one. */
  staffAs?: string | null
}

/** The session id to read the lifts of, or null when the section renders nothing and makes no call. */
export function sessionLiftsTarget(context: SessionLiftsSpotContext | null | undefined): string | null {
  const id = context?.occurrence?.id
  if (!id || context?.liftsEnabled !== true || context.occurrence?.status === 'cancelled') return null
  if (context.memberSession === true || context.staffAs === 'coach') return id
  return null
}
