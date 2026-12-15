// The threads of a pilot club (pilot club seed spec PL-REQ-11, Q-PL08, Q-PL09, *Proposed Solution* 3–4; #968): two
// group threads per group, the first with one follow-up and the second with two, and one club-wide announcement, all
// written by the test coach in the days before the anchor. Texts are Polish data, not UI (they are the club's own
// messages, as a coach would write them). Dates are club-zone dates with wall times; the writer turns them into
// instants. Pure.
import { addCalendarDays, type CalendarDate } from '@vereino/core'
import type { PilotPlanGroup, PilotPlanMessages, PilotPlanThread } from '@/modules/foundation'

/** Days before the anchor of each message of the two group threads (opening message, then the follow-ups). */
const GROUP_THREAD_DAYS = [
  [20, 13],
  [6, 3, 1],
] as const
const ANNOUNCEMENT_DAYS_BEFORE = 25

/** The wall time of a group's message: 18:00 for group 1, ten minutes later for each next group. */
function messageTime(group: PilotPlanGroup, offsetMinutes: number): string {
  const minutes = 18 * 60 + (group.index - 1) * 10 + offsetMinutes
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** The two threads of a group: the start of the season and the upcoming match. */
export function groupThreads(group: PilotPlanGroup, opponentName: string, anchor: CalendarDate): PilotPlanThread[] {
  const texts = [
    {
      subject: `${group.name}: organizacja treningów`,
      bodies: [
        'Dzień dobry! Treningi odbywają się zgodnie z kalendarzem w aplikacji. Jeśli dziecko nie może przyjść, ' +
          'prosimy zgłosić nieobecność przed treningiem – to bardzo pomaga w planowaniu zajęć.',
        'Przypominam o bidonie z wodą i stroju dopasowanym do pogody. Przy niskiej temperaturze prosimy o czapkę i ' +
          'rękawiczki.',
      ],
    },
    {
      subject: `${group.name}: mecz z ${opponentName}`,
      bodies: [
        `Za niecałe dwa tygodnie gramy mecz z drużyną ${opponentName}. Prosimy potwierdzić obecność dziecka w ` +
          'aplikacji najpóźniej dwa dni przed meczem.',
        'Zbiórka 45 minut przed meczem przy szatni. Stroje meczowe wydajemy na miejscu.',
        'Dziękuję za dotychczasowe potwierdzenia! Pozostałych rodziców prosimy o odpowiedź w aplikacji.',
      ],
    },
  ]
  return texts.map((text, offset) => ({
    key: `thread:${String(group.index)}:${String(offset + 1)}`,
    groupKey: group.key,
    subject: text.subject,
    messages: text.bodies.map((body, position) => ({
      body,
      date: addCalendarDays(anchor, -GROUP_THREAD_DAYS[offset][position]),
      time: messageTime(group, position * 30),
    })),
  }))
}

/** The club-wide announcement of the test coach: fees and absences. */
export function announcement(clubName: string, anchor: CalendarDate): PilotPlanThread {
  return {
    key: 'announcement:club',
    groupKey: null,
    subject: `${clubName}: ważne informacje dla rodziców`,
    messages: [
      {
        body:
          'Szanowni Państwo, składki członkowskie prosimy wpłacać do 10. dnia każdego miesiąca – przelewem lub ' +
          'gotówką u trenera. Nieobecności na treningach zgłaszamy w aplikacji. Dziękujemy!',
        date: addCalendarDays(anchor, -ANNOUNCEMENT_DAYS_BEFORE),
        time: '12:00',
      },
    ],
  }
}

/** Builds the threads of a pilot club. */
export function buildPilotMessages(input: {
  anchorDate: CalendarDate
  clubName: string
  groups: readonly PilotPlanGroup[]
  opponentName: string
}): PilotPlanMessages {
  return {
    threads: input.groups.flatMap((group) => groupThreads(group, input.opponentName, input.anchorDate)),
    announcement: announcement(input.clubName, input.anchorDate),
  }
}

/** Every natural key of the threads (the ledger keys their writer records). */
export function pilotMessagesKeys(messages: PilotPlanMessages): string[] {
  return [...messages.threads.map((thread) => thread.key), messages.announcement.key]
}

/** Planned thread record counts per kind, for the dry run. */
export function pilotMessagesCounts(messages: PilotPlanMessages): Record<string, number> {
  const all = [...messages.threads, messages.announcement]
  return {
    threads: messages.threads.length,
    announcements: 1,
    threadMessages: all.reduce((sum, thread) => sum + thread.messages.length, 0),
  }
}

/**
 * The texts of the thread a refresh adds to a group (pilot club refresh spec *Proposed Solution* 4.9; #1608), one per
 * anchor day in turn: short, everyday coach messages that stay true on any day of the season.
 */
const REFRESH_THREADS: readonly { subject: (groupName: string) => string; body: string }[] = [
  {
    subject: (groupName) => `${groupName}: plan na ten tydzień`,
    body:
      'Dzień dobry! W tym tygodniu trenujemy zgodnie z kalendarzem w aplikacji. Prosimy o zgłaszanie nieobecności ' +
      'przed treningiem.',
  },
  {
    subject: (groupName) => `${groupName}: strój i woda`,
    body: 'Przypominam o bidonie z wodą i stroju dopasowanym do pogody. Dziękuję!',
  },
  {
    subject: (groupName) => `${groupName}: obecności`,
    body:
      'Dziękuję za zgłaszanie nieobecności w aplikacji – to bardzo pomaga w planowaniu zajęć. Pozostałych rodziców ' +
      'prosimy o to samo.',
  },
  {
    subject: (groupName) => `${groupName}: najbliższy mecz`,
    body: 'Szczegóły najbliższego meczu są w kalendarzu. Prosimy potwierdzić obecność dziecka najpóźniej dwa dni przed meczem.',
  },
]

/** The subject and the body of a refresh thread of `groupName` on `anchor`, rotated by the anchor day. */
export function refreshThreadText(groupName: string, anchor: CalendarDate): { subject: string; body: string } {
  const day = Math.floor(Date.parse(`${anchor}T00:00:00Z`) / 86_400_000)
  const text = REFRESH_THREADS[day % REFRESH_THREADS.length]
  return { subject: text.subject(groupName), body: text.body }
}
