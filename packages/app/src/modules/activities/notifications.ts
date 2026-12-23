import type { NotificationTypeDefinition } from '@open-mercato/shared/modules/notifications/types'

/**
 * Notification types of `activities` (club spec *Events, Jobs, Notifications*, stable ids; foundation II DD-G12). Phase 2
 * sends the cancellation and the two declaration notices in the app only; the e-mail joins with `communication`
 * (phase 3); the coach-needed and substitution notices (E06-S13 #95) are in the app only too.
 */
export const notificationTypes: NotificationTypeDefinition[] = [
  {
    type: 'activities.occurrence_cancelled',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.occurrenceCancelled.title',
    bodyKey: 'activities.notifications.occurrenceCancelled.body',
    icon: 'calendar-x',
    severity: 'warning',
    category: 'activities',
    actions: [],
  },
  // #32: a minor declared for themself under `immediate` — the guardians are told (club spec *Events* row).
  {
    type: 'activities.ward_declared',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.wardDeclared.title',
    bodyKey: 'activities.notifications.wardDeclared.body',
    icon: 'calendar-check',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // #32: a minor declared under `guardian_confirm` — the guardians decide on `/club/occurrences/[id]`.
  {
    type: 'activities.guardian_confirmation_needed',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.guardianConfirmationNeeded.title',
    bodyKey: 'activities.notifications.guardianConfirmationNeeded.body',
    icon: 'calendar-clock',
    severity: 'warning',
    category: 'activities',
    actions: [],
  },
  // REQ-017: the in-app type of the `activities.declaration_link` e-mail template (P-31, DD-M07). The link goes by
  // e-mail only — a dispatch of it has no in-app deliveries.
  {
    type: 'activities.declaration_link',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.declarationLink.title',
    bodyKey: 'activities.notifications.declarationLink.body',
    icon: 'link',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // E06-S13 #95: the assigned coach reported an absence — the coordinators of the session's section (the club
  // administrators when the section has none) open it on B-15 to assign a substitute.
  {
    type: 'activities.coach_needed',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.coachNeeded.title',
    bodyKey: 'activities.notifications.coachNeeded.body',
    icon: 'user-x',
    severity: 'warning',
    category: 'activities',
    actions: [],
  },
  // E06-S13 #95 (club spec *Events* row `activities.occurrence.coach_changed`): the coach assigned to a session.
  {
    type: 'activities.substitution_assigned',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.substitutionAssigned.title',
    bodyKey: 'activities.notifications.substitutionAssigned.body',
    icon: 'user-check',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // REQ-A09 (#271): a session moved, was restored, or a series' future sessions moved — the cancellation's audience is
  // told in the app; `communication` posts in the thread and sends the e-mail. The title and body keys vary per case.
  {
    type: 'activities.occurrence_moved',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.occurrenceMoved.title',
    bodyKey: 'activities.notifications.occurrenceMoved.body',
    icon: 'calendar-clock',
    severity: 'warning',
    category: 'activities',
    actions: [],
  },
  // REQ-A14 (#272): two hours before a planned session without a coach, the section's coordinators and the group's
  // coaches and assistants are warned once (job `activities:warn-unassigned-sessions`).
  {
    type: 'activities.session_without_coach',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.sessionWithoutCoach.title',
    bodyKey: 'activities.notifications.sessionWithoutCoach.body',
    icon: 'user-x',
    severity: 'warning',
    category: 'activities',
    actions: [],
  },
  // Event photos spec REQ-I09 (#872): a consent withdrawal held back published pictures of a club event — its
  // managers get the event and the count, never the person or why (DD-I10).
  {
    type: 'activities.club_event.pictures_held_back',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.picturesHeldBack.title',
    bodyKey: 'activities.notifications.picturesHeldBack.body',
    icon: 'image-off',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // Coach substitutions spec REQ-CS08, DD-CS10 (#1583): the monthly coach summary — counts only, linking to the
  // backend report (administrators and coordinators) or to `/club/coach/units` (each coach); names stay in the report.
  {
    type: 'activities.coach_summary_month',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.coachSummaryMonth.title',
    bodyKey: 'activities.notifications.coachSummaryMonth.body',
    icon: 'clipboard-list',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  {
    type: 'activities.coach_summary_own',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.coachSummaryOwn.title',
    bodyKey: 'activities.notifications.coachSummaryOwn.body',
    icon: 'clipboard-list',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // SZSP copy view spec REQ-SZ04 (#1020): the in-app twin of the planning digest — sessions of the next week (green)
  // or month (higher levels) not yet marked as planned in PZPN's SZSP; the link opens the "Do SZSP" list.
  {
    type: 'activities.szsp_planning_due',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.szspPlanningDue.title',
    bodyKey: 'activities.notifications.szspPlanningDue.body',
    icon: 'clipboard-list',
    severity: 'warning',
    category: 'activities',
    linkHref: '/club/reports/pzpn',
    actions: [],
  },
  // SZSP copy view spec REQ-SZ09 (#1022): the in-app twin of the lock digest — sessions whose attendance SZSP locks
  // within 24 h and that are not marked as copied; the link opens the "Do SZSP" list.
  {
    type: 'activities.szsp_attendance_lock_due',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.szspLockDue.title',
    bodyKey: 'activities.notifications.szspLockDue.body',
    icon: 'clipboard-list',
    severity: 'warning',
    category: 'activities',
    linkHref: '/club/reports/pzpn',
    actions: [],
  },
  // SZSP copy view spec REQ-SZ10 (#1023): the in-app twin of the outline digest — planned school sessions at bronze and
  // up with no outline 27 h to 3 h before their start; the link opens the first session's page.
  {
    type: 'activities.szsp_outline_due',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.szspOutlineDue.title',
    bodyKey: 'activities.notifications.szspOutlineDue.body',
    icon: 'clipboard-list',
    severity: 'warning',
    category: 'activities',
    linkHref: '/club/reports/pzpn',
    actions: [],
  },
  // Absence notices spec REQ-AN09 (#1421; DD-AN08, DD-AN09, Q-AN07): the coach of a session a notice covers within the
  // next 24 hours, once per notice and day; in the app and by push (`attendance`: first name and session time only,
  // never the surname or the category), never by e-mail. The link opens the session's attendance list.
  {
    type: 'activities.absence_notice_reported',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.absenceNoticeReported.title',
    bodyKey: 'activities.notifications.absenceNoticeReported.body',
    icon: 'user-minus',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // Match call-up spec REQ-SQ05, Q-SQ03 (#1928): the guardians of a child the coach added to a sent squad, and the
  // player with an account, are told once per child and send; in the app and by push (`attendance`), never by e-mail.
  // The link opens the session.
  {
    type: 'activities.called_up',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.calledUp.title',
    bodyKey: 'activities.notifications.calledUp.body',
    icon: 'user-check',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // REQ-SQ05 (#1928): the same people when the child is taken out of a squad already sent.
  {
    type: 'activities.call_up_withdrawn',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.callUpWithdrawn.title',
    bodyKey: 'activities.notifications.callUpWithdrawn.body',
    icon: 'user-minus',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // J-AN05, DD-AN10 (#1421): a coach (or the ward themself) reported the absence — the person's guardians are told, so
  // a wrong notice is noticed. In the app only; the category is not named.
  {
    type: 'activities.absence_notice_by_other',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.absenceNoticeByOther.title',
    bodyKey: 'activities.notifications.absenceNoticeByOther.body',
    icon: 'user-minus',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // REQ-AN10, J-AN04 (#1421): on the expected return date of a notice until further notice, then weekly, the reporter is
  // asked whether the person is back; the link opens the notice ("Back from today" / "Still away").
  {
    type: 'activities.absence_notice_return_check',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.absenceNoticeReturnCheck.title',
    bodyKey: 'activities.notifications.absenceNoticeReturnCheck.body',
    icon: 'calendar-check',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // Coach substitutions spec phase 1 (#1581): the free coach candidates of an opened request (push, `session_changes`); the link opens the offer.
  {
    type: 'activities.cover_offered',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.coverOffered.title',
    bodyKey: 'activities.notifications.coverOffered.body',
    icon: 'user-plus',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // Coach substitutions spec phase 1 (#1581): a colleague accepted: the coordinators confirm (under `coordinator`), the requester is told (push).
  {
    type: 'activities.cover_accepted',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.coverAccepted.title',
    bodyKey: 'activities.notifications.coverAccepted.body',
    icon: 'user-check',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // Coach substitutions spec phase 1 (#1581): the requester: a colleague covers the session (push).
  {
    type: 'activities.cover_confirmed',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.coverConfirmed.title',
    bodyKey: 'activities.notifications.coverConfirmed.body',
    icon: 'user-check',
    severity: 'info',
    category: 'activities',
    actions: [],
  },
  // Coach substitutions spec phase 1 (#1581): a coordinator declined: the requester and the acceptor.
  {
    type: 'activities.cover_declined',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.coverDeclined.title',
    bodyKey: 'activities.notifications.coverDeclined.body',
    icon: 'user-x',
    severity: 'warning',
    category: 'activities',
    actions: [],
  },
  // #1605: the requester withdrew a request a colleague had accepted: the acceptor, once (push).
  {
    type: 'activities.cover_withdrawn',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.coverWithdrawn.title',
    bodyKey: 'activities.notifications.coverWithdrawn.body',
    icon: 'user-x',
    severity: 'warning',
    category: 'activities',
    actions: [],
  },
  // Coach substitutions spec phase 1 (#1581): 24 hours before the start a request is still open: the coordinators, once (job `activities:cover-requests`).
  {
    type: 'activities.cover_still_open',
    module: 'activities',
    channels: ['in_app'],
    titleKey: 'activities.notifications.coverStillOpen.title',
    bodyKey: 'activities.notifications.coverStillOpen.body',
    icon: 'user-x',
    severity: 'warning',
    category: 'activities',
    actions: [],
  },
]

export default notificationTypes
