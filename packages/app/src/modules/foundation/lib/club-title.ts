// The club name in in-app notification titles (guardian account spec phase 5, DD-GA12, REQ-GA08; #1143). A person whose
// accounts in several clubs are linked into one account (`account_links`) cannot tell which club a "new message"
// notice comes from, so their notices carry a `{club}: ` prefix; everyone else's titles stay as they are (Q-GA06). The
// title of a stored notification is translated in the browser from its `titleKey` and `titleVariables`, so the prefix
// is a sibling catalog key — the type's title key plus `WithClub` ("{club}: New message") — and the club's short name
// travels as the `club` variable. Pure: the service (`services/club-title.ts`) asks the optional hook which recipients
// are linked.
import { withoutVocabulary } from './notification-vocabulary'

/** The suffix of a club title key: `communication.notifications.reply.title` → `…reply.titleWithClub`. */
export const CLUB_TITLE_SUFFIX = 'WithClub'

/** The title variable that carries the club's short name. */
export const CLUB_TITLE_VARIABLE = 'club'

/** The catalog key of `titleKey`'s club variant (`{club}: ` in front of the same text). */
export function clubTitleKey(titleKey: string): string {
  return `${titleKey}${CLUB_TITLE_SUFFIX}`
}

/**
 * The title key without the club variant's suffix and without the words' suffix (`__instruction`, #1683): what the
 * sending module chose (web push picks its text by it).
 */
export function baseTitleKey(titleKey: string | null | undefined): string | null | undefined {
  const key = withoutVocabulary(titleKey)
  if (!key || !key.endsWith(CLUB_TITLE_SUFFIX)) return key
  return key.slice(0, -CLUB_TITLE_SUFFIX.length)
}

/**
 * The only channel the platform may deliver a Vereino notice on (messaging primitives spec AC-M04; #1977). Vereino
 * sends its e-mails itself (`dispatch`, with its templates, language and opt-out rules); a per-send target keeps a
 * stored type override (`PATCH /api/notifications/types`) from turning the platform's notification e-mail on.
 */
export const NOTICE_CHANNELS: readonly string[] = ['in_app']

/** The batch with the per-send channel target `NOTICE_CHANNELS`, whatever channels the caller set. */
export function inAppOnly<T extends object>(batch: T): T & { channels: string[] } {
  return { ...batch, channels: [...NOTICE_CHANNELS] }
}

/** Which recipients of one club get the prefix, and the club's short name. */
export type ClubTitlePrefix = { club: string; userIds: readonly string[] }

/** The parts of a batch notification this module reads and writes. */
export type ClubTitledBatch = {
  recipientUserIds: string[]
  titleKey?: string
  title?: string
  titleVariables?: Record<string, string>
}

/**
 * The batch split into the recipients without the prefix (unchanged) and the linked ones (the club title key and the
 * `club` variable). A part without recipients is left out; without a prefix, a club name, a title key or a linked
 * recipient the batch comes back as it is. A `title` equal to the key (the platform builder's fallback) follows the key.
 */
export function splitByClubTitle<T extends ClubTitledBatch>(batch: T, prefix: ClubTitlePrefix | null): T[] {
  const club = prefix?.club.trim() ?? ''
  const linked = new Set(prefix?.userIds ?? [])
  const prefixed = batch.recipientUserIds.filter((userId) => linked.has(userId))
  if (!club || !batch.titleKey || prefixed.length === 0) return [batch]
  const plain = batch.recipientUserIds.filter((userId) => !linked.has(userId))
  const titleKey = clubTitleKey(batch.titleKey)
  const withClub: T = {
    ...batch,
    recipientUserIds: prefixed,
    titleKey,
    ...(batch.title === undefined ? {} : { title: batch.title === batch.titleKey ? titleKey : batch.title }),
    titleVariables: { ...(batch.titleVariables ?? {}), [CLUB_TITLE_VARIABLE]: club },
  }
  return plain.length === 0 ? [withClub] : [{ ...batch, recipientUserIds: plain }, withClub]
}
