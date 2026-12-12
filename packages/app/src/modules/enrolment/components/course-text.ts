// The course wording of the sign-up form and the accept sheet (course fees spec REQ-CF05, J-CF03 step 3; #1490): the
// amount, "15 sessions" in the locale's plural form and the term "15 Feb – 15 Jun 2027", read the same way as the
// public section page (`club_core` `publicFeeText`).

type Translate = (key: string, params?: Record<string, string | number>) => string

/** Grosz as an amount in the club's currency, in the reader's locale. */
export function courseAmountText(grosz: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(grosz / 100)
}

/** "15 sessions" / "15 terminów": the catalogs hold the plural forms of the locale (`one`, `few`, `many`, `other`). */
export function courseSessionsText(t: Translate, count: number, locale: string): string {
  const form = new Intl.PluralRules(locale).select(count)
  const known = form === 'one' || form === 'few' || form === 'many' ? form : 'other'
  return t(`enrolment.courseSessions.${known}`, { count })
}

/** A course term (`2027-02-15`–`2027-06-15` → "15 Feb – 15 Jun 2027"), in the reader's locale. */
export function courseTermText(startsOn: string, endsOn: string, locale: string): string {
  const start = new Date(`${startsOn}T00:00:00Z`)
  const end = new Date(`${endsOn}T00:00:00Z`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return `${startsOn} – ${endsOn}`
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(start, end)
}

/** The course line of a group on the sign-up form: "{price} for {N} sessions, {term}". */
export function publicCourseText(
  t: Translate,
  course: { amount: number; currency: string; sessionCount: number; startsOn: string; endsOn: string },
  locale: string,
): string {
  return t('enrolment.public.group.course', {
    amount: courseAmountText(course.amount, course.currency, locale),
    sessions: courseSessionsText(t, course.sessionCount, locale),
    term: courseTermText(course.startsOn, course.endsOn, locale),
  })
}
