// The group chat text that announces the app (#2052, gap analysis round 3 P33; owner decision of 2026-12-27): staff
// paste it into the families' group chat. It names the club and says to look for the club's invitation e-mail or to
// ask the coach for the code. It never carries a link, a code or personal data: D-044 rejects open join links, so the
// text points to the personal invitation each family gets, never to a way in for anyone who reads the chat.

export const GROUP_CHAT_ANNOUNCEMENT_KEY = 'people.groupChat.text'

/** The one placeholder the text may hold. */
export const GROUP_CHAT_ANNOUNCEMENT_PARAMS = ['club'] as const

type Translate = (key: string, params?: Record<string, string>) => string

/** The text in the reader's language for the club `club` (its short or full name). */
export function groupChatAnnouncement(t: Translate, club: string): string {
  return t(GROUP_CHAT_ANNOUNCEMENT_KEY, { club: club.trim() })
}
