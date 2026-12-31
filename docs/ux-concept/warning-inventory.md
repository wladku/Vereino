# Warning-use inventory (new app style, phase 1)

Spec `.ai/specs/2026-12-30-vereino-new-app-style.md`, DD-VS05 and Q-VS03 (owner, 2026-12-31): in the new look the warning kind of `StatusTag` and `Alert` is the decision yellow (`--awaiting-*`), so it means only **"waits for your decision or action"**, deadlines and the payer's own payments due included. This inventory classified every warning use of the modules and `@vereino/ui` (#2162). Each one either stays yellow (**keep**: the viewer of that screen must decide or act), or moves:

- **neutral**: states, history, counts, categories, and anything that waits for someone else (others' pending payments, "waiting list", "invited", "needs a coach" on a member screen); `declined` (X) for "absent" and "not attending", `closed` (CalendarX) for a closed stage;
- **late**: the `late` kind of `StatusTag`, neutral with the `Timer` icon;
- **info**: explanations, hints, previews, consequences in a confirm dialog, no-access and "account not linked" notices (`Notice`); an `Alert` has no neutral kind, so a neutral notice is a `Notice` too;
- **error**: a real failure or a refused action that was shown as a warning ("could not be loaded", "the slot was taken", an expired link).

Who looks decides: one component that serves the payer and the treasurer keeps yellow only for the payer (`ChargeStatusBadge` `payerView`), a duty or cover request only for the person it waits for.

**Enforcement.** `ds:check` rule `warning-kind-outside-inventory`: a string literal `warning` in `packages/app/src` or `packages/ui/src` is allowed only as many times per file as `packages/app/.ds-warning-inventory.json` lists, with the signal it shows; an entry above the real count is stale and fails too. Exempt: `StatusTag`, `DecisionCard` and `Notice` (they define the kind) and the `notifications.ts` type lists (a notification's `severity` is stored data the platform panel paints). The rule `awaiting-token-outside-decision` keeps the `--awaiting-*` and `--status-warning-*` tokens in those three components; the club switcher's to-do dot is `StatusDot` beside `StatusTag`.

**Out of scope.** Notification `severity` values; toasts (`flash(…, 'warning')`) follow the same rule and are in the tables; `packages/core` tone types (`CalendarBadgeTone`, `STAFF_STEP_VARIANT`) are not scanned: `STAFF_STEP_VARIANT.pending` (invitation not accepted yet, shown to staff) is a later candidate for neutral.

Paths below are relative to `packages/app/src/modules/` (or `packages/ui/src/` for `ui/…`).

### activities, training, groups, lifts

| File | Where / what it shows | Viewer | Decision | New kind |
|---|---|---|---|---|
| activities/components/ActivityForm.tsx | Series form "No bookable place yet, add a place before planning" | staff | keep: add a place first | warning |
| activities/components/OccurrenceRecord.tsx | "Session cancelled" | staff | info: a past state (`Notice`) | info |
| activities/components/OccurrenceRecord.tsx | "Planned over a conflict, move it" | staff | keep: move the session | warning |
| activities/components/ActivityRecord.tsx | "Has sessions, kept as history" | staff | info: explanation (`Notice`) | info |
| activities/components/club/ClubCalendarPage.tsx | "Some sessions could not be loaded" | member | error: a failure | error |
| activities/components/club/ActivitiesClubFrame.tsx | Account not linked | member | info: waits for the club (`Notice`) | info |
| activities/components/club/MatchSquad.tsx | "Call-up changed by X, the current one is shown" | coach | info (`Notice`) | info |
| activities/components/club/MatchSquad.tsx | "N players without a valid medical" | coach | neutral meaning, others' state; Alert has no neutral (`Notice`) | info |
| activities/components/club/AttendanceGroupsPage.tsx | "Not settled: N" (raw token) | coordinator / coach | neutral: a count | `text-status-neutral-text` |
| activities/components/club/ClubEventFormPage.tsx, ClubEventPartFormPage.tsx | Flash "changed meanwhile, check and save again" | staff | keep: save again | warning ×2 |
| activities/components/club/ClubSessionPage.tsx, ClubEventDetailPage.tsx, ClubAttendancePage.tsx, CoachSessionBlock.tsx | "Needs a coach" on member screens | member / coach | neutral: not this viewer's task | neutral ×4 |
| activities/components/club/ClubDeclarationSharePage.tsx | "Only admins and coordinators see this report" | member | info: access note (`Notice`) | info |
| activities/components/club/ClubDeclarationSharePage.tsx, ClubPzpnPage.tsx | "Choose a period of at most 12 months / a year" | coordinator / coach | error: invalid input | error ×2 |
| activities/components/club/GroupAttendanceStatsPage.tsx | Unsettled block and "Sessions without a closed list: N" (raw tokens) | coach / coordinator | neutral: a count | neutral tokens |
| activities/components/club/GroupAttendanceStatsPage.tsx | Child "Fading, x of y" | coach | neutral: another person's state | neutral |
| activities/components/club/ClubSzspList.tsx | "Added after the SZSP planning deadline" | coach | late | `late` (Timer) |
| activities/components/club/ClubSzspList.tsx | "Changed since marked", "Attendance changed since marked", flashes "tick again", 409 "choose again" | coach | keep: copy into SZSP again | warning ×4 |
| activities/components/club/ClubSzspList.tsx | SZSP rejection hints (raw token) | coach | info: advisory | `text-status-info-text` |
| activities/components/club/GuardianContacts.tsx | "Only a coach of this session sees contacts" | member | info (`Notice`) | info |
| activities/components/club/ClubAttendancePage.tsx | Expectation tags "Absent", "Declined" | coach | neutral: not attending | `declined` ×2 |
| activities/components/club/ClubAttendancePage.tsx | "Not your session" / "does not exist" | member | info (`Notice`) | info |
| activities/components/club/club-client.ts | Calendar badges "Absent", "Not attending" | member / guardian | neutral: the answer is given | neutral ×2 |
| activities/components/club/club-client.ts | Calendar badge "Needs a coach" | member / coach | neutral | neutral |
| activities/components/club/club-client.ts | Note "Deadline passed" (tone only makes the text bold) | member | no colour | unchanged (allow-list) |
| activities/components/club/CoverRequestPage.tsx | Cover ended, taken or gone | coach | info (`Notice`) | info |
| activities/components/club/CoverRequestPage.tsx | Cover tag "Waiting for a colleague" / "Taken, to confirm" | requester / candidate / confirmer | keep only when it waits for this viewer (candidate on an open request, confirmer on an accepted one) | warning / neutral |
| activities/components/club/ClubUnitsPage.tsx | "Units report not available for your account" | coach | info (`Notice`) | info |
| activities/components/club/ClubUnitsPage.tsx | "N unsettled sessions this month" | coach (own) | keep: close the lists | warning |
| activities/components/club/ClubFixturesPage.tsx | Fixture import row "Conflict" | coach / coordinator | keep: resolve before importing | warning |
| activities/components/club/ClubFixturesPage.tsx | "Facility bookings cannot be checked right now" | coach / coordinator | error: a failure | error |
| activities/components/club/absence-notice-client.ts | Absence category "Injury" | coach / guardian | neutral: a category | neutral |
| activities/components/OccurrencesTable.tsx | Panel "Unsettled", "Needs reschedule", "Needs a coach" | staff | keep: staff acts | warning ×3 |
| activities/components/SzspTypeFields.tsx | SZSP rejection hints (raw token) | staff | info | `text-status-info-text` |
| activities/components/useClubEventPictures.tsx | Picture "Waiting for confirmation" | event manager | keep: the manager confirms | warning |
| activities/components/useClubEventPictures.tsx | Picture "Waiting for consent (n)" | event manager | neutral: waits for guardians | neutral |
| activities/components/ClubEventPartsTable.tsx | Panel "Needs a coach" | staff | keep: staff assigns | warning |
| activities/components/PreviewPanel.tsx | "Bookings could not be checked" | staff | error: a failure | error |
| activities/components/CoachUnitsReport.tsx | "No contract", "Incomplete contract", "N unsettled sessions" | staff | keep: complete before payout | warning ×3 |
| activities/widgets/injection/club-today | "Unsettled session, mark attendance and close it" | coach (own) | keep | warning |
| activities/widgets/injection/club-today | "Needs a coach" | coach | neutral | neutral |
| activities/widgets/injection/szsp-dictionary | "Not in the current default" (dialog and row) | staff | info | info ×2 |
| activities/widgets/injection/szsp-dictionary | Flash 409 stale default update | staff | keep: redo it | warning |
| training/components/club/PlanPage.tsx | "x of y outlines" | coach | neutral: a count | neutral |
| training/components/club/TrainingClubFrame.tsx | Account not linked | member | info (`Notice`) | info |
| training/components/club/ExercisesPage.tsx | "Exercise does not exist or you cannot see it" | coach | info (`Notice`) | info |
| training/components/club/InspectionPage.tsx | Inspection pack "No outline" | coach | neutral: a state | neutral |
| training/components/club/ExerciseSharePanel.tsx | "Hidden after reports until the operator decides" | author | neutral: waits for the operator | neutral |
| training/components/club/ReviewStatusTag.tsx | Outline review "Returned" | author | keep: revise it | warning |
| groups/components/SeasonRolloverWizard.tsx | Flash "plan changed, check the new preview" | staff | keep | warning |
| groups/components/MoveChildrenDialog.tsx | "Something changed, check and move again" | staff | keep | warning |
| groups/components/club/GroupsClubFrame.tsx | Account not linked | member | info (`Notice`) | info |
| groups/components/club/ClubGroupPage.tsx, ClubGroupsPage.tsx | "N medicals to renew" | coach | neutral: others' medicals | neutral ×2 |
| lifts/components/SessionTransport.tsx | Passenger "Session moved, not confirmed" | staff | neutral: others' pending | neutral |
| lifts/components/TodayLiftsTile.tsx | "To decide: N" | parent | keep: the viewer's decisions | warning |
| lifts/components/SessionLifts.tsx | My lift "The time changed, confirm" | parent | keep: confirm | warning |
| lifts/widgets/injection/session-row-badge | "Without a lift: N" | staff | neutral: a count | neutral |

### facilities, communication, account_links

| File | Where / what it shows | Viewer | Decision | New kind |
|---|---|---|---|---|
| facilities/components/rental-series-client.ts | Rental series status "cancelled" | staff | neutral: a state | neutral |
| facilities/components/rentals-client.ts | Charge state "open", "partially paid" | staff | neutral: another person's unpaid fee | neutral ×2 |
| facilities/components/rentals-client.ts | Rental "Approved, awaiting payment" (lists, billing list, attendant tab) | staff / attendant | neutral: waits for the renter | neutral |
| facilities/components/RequestDecisionDialogs.tsx | "Collisions with this slot" in the decision dialog | admin | info: background for the decision (`Notice`) | info |
| facilities/components/AvailabilityDialog.tsx | "Check before publishing" counts after saving | admin | info (`Notice`) | info |
| facilities/components/FacilityCalendar.tsx | 403 "This place is outside your facilities" | staff | info: no-access state (`Notice`) | info |
| facilities/components/RequestsQueue.tsx | "Expires {at}" on a request in the approval queue | admin | keep: waits for this admin's decision | warning |
| facilities/components/public/RentalCancelView.tsx | "This link no longer works" | renter | error: refused | error |
| facilities/components/public/RentalCancelView.tsx | Late-cancellation terms before confirming | renter | info: consequence (`Notice`) | info |
| facilities/components/public/PublicRequestDialog.tsx | "The slot was taken" | public | error: refused | error |
| facilities/components/public/RequestVerifyView.tsx | "Not taking requests"; link expired or slot taken | public | error: refused | error ×2 |
| facilities/components/public/public-client.ts | Public calendar "Free, bookable" | public | info: a category | info |
| facilities/components/public/public-client.ts | Raw `*-status-warning-*` tone classes | public | unused after the move | removed |
| facilities/components/BillingListReport.tsx | Unpaid rental on the billing list | staff | neutral: another person's fee | neutral |
| facilities/components/RentalActionDialogs.tsx | "Late cancellation, the charge is forfeited" | staff | info: consequence (`Notice`) | info |
| facilities/components/club-facility/ClubFacilityPage.tsx | Partial save (a photo upload failed) | attendant | error: a failure | error |
| facilities/components/club-facility/ClubFacilityPage.tsx | 409 "The day changed and was reloaded" (two places), 409 on a no-show | attendant | info: already reloaded | info ×3 |
| facilities/components/club-facility/ClubFacilityPage.tsx | "No-show only after the start" | attendant | info: a hint | info |
| facilities/components/club-facility/ClubRentalsTab.tsx | "To be moved" on the attendant's rentals | attendant | keep: the attendant moves it | warning |
| facilities/components/RentalsTable.tsx | "To be moved" in the rentals list | admin | keep: the admin reschedules | warning |
| facilities/components/RentalSeriesRecord.tsx | Flash "Dates cancelled, already paid; refunds in payments" | admin | info: a hint | info |
| facilities/components/RentalSeriesRecord.tsx | "To be moved" on a series date | admin | keep: the admin reschedules | warning |
| facilities/components/IncidentsTable.tsx | Incident saved, part failed (photos) | staff | error: a failure | error |
| facilities/components/club-places/MaintenanceList.tsx | "Due" on the maintainer's own task | maintainer | keep: their own task | warning |
| facilities/components/club-places/MaintenanceList.tsx, ClubPlacesPage.tsx, ClubPlacePage.tsx | 403 "for maintainers" / forbidden | member | info (`Notice`) | info ×3 |
| facilities/components/club-places/FacilitiesClubFrame.tsx | Account not linked | member | info: waits for the club (`Notice`) | info |
| facilities/components/club-places/EntryDetails.tsx | "Needs rescheduling" on the member day page | members / coaches | neutral: someone else's task | neutral |
| facilities/components/day-axis/DayEntries.tsx | "Needs rescheduling" in the day's list (backend calendar and member day page) | mixed | neutral: a calendar state; the rentals lists keep the yellow | neutral |
| facilities/components/day-axis/tags.ts | Entry kind `rental` (axis, legend, tags) | all | neutral: a category | neutral |
| facilities/components/day-axis/tags.ts | Zone `reservable_paid` | all | info: a category | info |
| facilities/components/day-axis/DayAxis.tsx | Raw `TONES.warning` / `SWATCHES.warning` classes | — | unused after the move | removed |
| communication (ClubMessagesPage, ClubThreadPage, ThreadRecord, ThreadsTable) | "Case" badge on a thread | member / staff | neutral: a category | neutral ×4 |
| communication/components/club/MessagesClubFrame.tsx | Account not linked | member | info (`Notice`) | info |
| account_links/components/club/AllClubsPage.tsx | "The data of {club} could not be loaded" + retry | member | error: a failure | error |
| account_links/components/club/AllClubsPage.tsx | Offline banner | member | info (`Notice`) | info |
| account_links/components/club/AllClubsFrame.tsx | Account not linked | member | info (`Notice`) | info |
| account_links/components/club/ClubSwitcher.tsx | Dot "Something to do" in another club (raw `bg-status-warning-icon`) | member | keep: the viewer has a to-do there | warning, drawn by `StatusDot` from `@vereino/ui` |

### payments, club_documents

| File | Where / what it shows | Viewer | Decision | New kind |
|---|---|---|---|---|
| payments/components/ChargeStatusBadge.tsx | Charge `partially_paid` (shared badge) | staff in lists and records; the payer on the payment return page | neutral for staff; keep for the payer (`payerView`) | neutral / warning |
| payments/components/club/ClubPaymentReturnPage.tsx | M-09 the payer's charges (`payerView`) | payer | keep: own part-paid charge | warning |
| payments/components/club/ClubPaymentReturnPage.tsx | "Payment interrupted, the charges are still open" | payer | keep: must pay | warning |
| payments/components/CourseOverview.tsx | Participant `partially_paid` | treasurer | neutral: others' payment | neutral |
| payments/components/CourseOverview.tsx | "Settlement to review" | treasurer | keep: the treasurer confirms | warning |
| payments/components/CourseSettlements.tsx | Settlement `proposed` ("To review") | treasurer | keep: the treasurer decides | warning |
| payments/components/CourseSettlements.tsx | Flash "settlement changed and was reloaded" | treasurer | info | info |
| payments/components/CourseIssuePanel.tsx | "Fewer planned sessions than the course" | treasurer | info: explanation (`Notice`) | info |
| payments/components/PaymentsSettingsForm.tsx | "Connected (test mode)" | admin | info | info |
| payments/components/StripeKeysForm.tsx | Stored keys "test" | admin | info | info |
| payments/components/ChargeCards.tsx, ChargesTable.tsx, ChargeRecord.tsx | "Without payer" (raw `text-status-warning-text`) | treasurer | keep: the treasurer sets a payer | `StatusTag status="warning"` ×3 |
| payments/components/ChargeRecord.tsx | Payment "To refund" | treasurer | keep: the treasurer refunds | warning |
| payments/components/ChargeRecord.tsx | Payment "Reversed" | treasurer | neutral: history | neutral |
| payments/components/bank/BankStatementPage.tsx | Transfer `suggested` | treasurer | keep: the treasurer confirms the match | warning |
| payments/components/bank/BankStatementPage.tsx | "Unallocated {amount}" (raw token) | treasurer | neutral: a fact | `text-status-neutral-text` |
| payments/components/cash-custody/HandoverCards.tsx | Handover `pending` | treasurer | keep: the treasurer confirms | warning |
| payments/components/club/PaymentsClubFrame.tsx | Account not linked | member | info (`Notice`) | info |
| payments/components/club/coach/CashHandoverSection.tsx | Coach's handover "Waiting for confirmation" | coach | neutral: waits for the treasurer | neutral |
| payments/components/club/coach/CashHandoverSection.tsx | Handover "rejected, the payments are with you again" | coach | keep: the coach hands over again | warning |
| payments/components/club/coach/CoachPaymentsPage.tsx | Families' charge `partially_paid` | coach | neutral: others' payment | neutral |
| payments/components/club/coach/CoachPaymentsPage.tsx | "Kit not fully paid, the charge stays open" before handover | coach | info: consequence (`Notice`) | info |
| payments/components/club/coach/CoachPaymentsPage.tsx | Flash after a reminder: some unreachable, call them | coach | keep: the coach calls | warning |
| payments/components/club/ClubPaymentsPage.tsx | M-08 own charge `partially_paid` | payer | keep | warning |
| payments/components/club/orders/ClubOrdersPage.tsx, OrderFormSection.tsx | Child order `to_pay` | payer | keep: own payment | warning ×2 |
| payments/components/orders/orders-client.ts | Campaign stage `closed` | staff / payer | neutral: a stage | `closed` |
| payments/components/orders/orders-client.ts | Campaign stage `ordered` | staff / payer | neutral: a stage | neutral |
| payments/components/orders/OrderCampaignPage.tsx | Order "partly paid, {amount} left" | admin | neutral: others' payment | neutral |
| payments/components/orders/OrderCampaignPage.tsx | "Collection in progress" summary | admin | info (`Notice`) | info |
| payments/components/orders/OrderCampaignForm.tsx | "The form can no longer be edited" | admin | info (`Notice`) | info |
| club_documents/components/member/TodayDocumentsCard.tsx | Today "N documents to confirm" | member / guardian | keep: own confirmation | warning |
| club_documents/components/member/document-parts.tsx | Document state "awaiting" | member / guardian | keep | warning |
| club_documents/components/member/PersonDocumentsSection.tsx | "Awaiting" when the viewer may confirm | confirmer | keep | warning |
| club_documents/components/member/GroupDocumentsStatusPage.tsx | "Nobody who may confirm" | coach / coordinator | neutral: another person's | neutral |
| club_documents/components/panel/panel-client.ts | Status table `missing` | staff | neutral: others' acceptance | neutral |
| club_documents/components/member/ClubDocumentPage.tsx | "Not confirmed for: … no longer applies" | member | info | info |
| club_documents/components/member/ClubDocumentPage.tsx | "New version published, read it before you confirm" | member | keep | warning |
| club_documents/components/member/ClubDocumentPage.tsx | "Does not exist or does not apply to you" | member | info (`Notice`) | info |
| club_documents/components/member/DocumentsClubFrame.tsx | Account not linked | member | info (`Notice`) | info |
| club_documents/components/print/PrintShell.tsx | Print pages "no access" | member / staff | info (`Notice`) | info |

### people, pilot_register, duties, club_core

| File | Where / what it shows | Viewer | Decision | New kind |
|---|---|---|---|---|
| people/components/GuardianshipsPanel.tsx | Guardianship consents: image consent recorded by the club, not valid for photos | staff | neutral: the guardian gives the consent, not staff | neutral |
| people/components/imports/import-client.ts | Import row classification `review` | staff running the import | keep: the row waits for the viewer's decision | warning |
| people/components/imports/import-client.ts | Import membership waiting states (group not found / ambiguous / groups off) | staff | neutral: a row state | neutral |
| people/components/imports/ImportRecord.tsx | Import row "Possible match" | staff | keep: the viewer decides match or new | warning |
| people/components/DuplicateWarning.tsx | Person form "This person may already be in the club" | staff | keep: the viewer decides before saving | warning |
| people/components/MedicalPanel.tsx | Medical certificate "valid until" under a month | staff | neutral: the person renews it, not staff | neutral |
| people/components/club/MedicalSection.tsx | Own or ward certificate expiring (`/club/profile`, ward page) | member / guardian | keep: the viewer renews it before the date | warning |
| people/components/club/ClubFrame.tsx | Account not linked to a person, contact the club | user without a person | info: waits for the club (`Notice`) | info |
| people/components/club/WardConsentsDisclosure.tsx | Ward consents "Needs an answer: n" | guardian | keep: consents the viewer must answer | warning |
| people/components/club/ClubLeavePage.tsx | "The club declined your last request" | member | info: a past decision (`Notice`) | info |
| people/components/club/FamiliesJoinedCard.tsx | Counter "Invited" | coach | neutral: others' pending joins | neutral |
| people/components/club/ClubTodayPage.tsx | Today ward row "consents x of y" | guardian | keep: a missing consent the viewer gives | warning |
| people/components/club/ConsentList.tsx | "Given to an earlier wording" | member / guardian | info: still valid, nothing to do | info |
| people/components/club/ConsentList.tsx | "Recorded by the club, not enough for photos" | guardian | keep: the guardian is asked to give it | warning |
| people/components/LeavingPanel.tsx | "Leaves on {date}" | staff | neutral: a scheduled state | neutral |
| people/components/LeavingPanel.tsx | Toast "The data changed. Check the new preview." | staff | keep: re-check before confirming | warning |
| people/components/LeavingPanel.tsx | Departure preview notes (open charges) | staff | info: consequences in a preview (`Notice`) | info |
| people/components/AccountPanel.tsx | Account state "Invited" | staff | neutral: waits for the person | neutral |
| people/components/AccountPanel.tsx | Toast "Too many invitations sent" | staff | error: the action was refused | error |
| people/components/AccountPanel.tsx | Toast "The invitation e-mail could not be sent" | staff | error: a failure | error |
| people/components/AccountPanel.tsx | Toast "resend failed" | staff | error: a failure | error |
| people/components/AccountPanel.tsx | Toast "Account created, but the invitation e-mail failed" | staff | error: a failure | error |
| people/components/AccountPanel.tsx | "Enter the date of birth before creating an account" | staff | keep: the viewer must act to go on | warning |
| people/components/AccountPanel.tsx | "Below the account age threshold" | staff | neutral: a state | neutral |
| people/components/BulkInvitationsPage.tsx | Tab "shared e-mail" | staff | neutral: a category | neutral |
| people/components/BulkInvitationsPage.tsx | Tab "invited" | staff | neutral: waits for others | neutral |
| people/components/BulkInvitationsPage.tsx | Send result, stopped or some sends failed | staff | error: a failure | error |
| people/components/ErasurePanel.tsx | Toast "The data changed. Check the new preview." (two paths) | staff | keep: re-check | warning ×2 |
| people/widgets/injection/first-administrator-banner | "The club has no administrator yet, choose a user" | staff / operator | keep: the viewer must act | warning |
| people/widgets/dashboard/families-joined | Dashboard "Invited: n" | staff | neutral: a count | neutral |
| pilot_register/components/pilot-client.ts | Pilot status "deciding" | operator | neutral: waits for the club | neutral |
| pilot_register/components/pilot-client.ts | Lapse stage "grace" | operator | neutral: another party's overdue payment | neutral |
| duties/components/club/DutiesClubFrame.tsx | Duties "not linked" notice | user without a person | info (`Notice`) | info |
| duties/components/club/ClubOpenPage.tsx | "To fill": swap requested on a slot | duty manager | keep: the viewer gets the slot filled | warning |
| duties/components/club/ClubOpenPage.tsx | "To fill": n assignments waiting for an answer | duty manager | neutral: waits for the assignee | neutral |
| duties/components/SessionDutiesStaff.tsx | Volunteer asks for a swap | staff | keep: the viewer releases or assigns | warning |
| duties/components/SessionDutiesStaff.tsx | "Waiting for an answer" (proposed) | staff | neutral: waits for the assignee | neutral |
| duties/components/SessionDuties.tsx | Another volunteer's swap request | member | neutral: someone else's | neutral |
| duties/components/SessionDuties.tsx | "Waiting for an answer" | member | keep only on the viewer's own assignment (`volunteer.mine`), others' neutral | warning / neutral |
| duties/widgets/injection/session-row-badge | Calendar badge "Duties: n free places" | duty manager | keep: the viewer fills the duties | warning |
| club_core/lib/start-checklist.ts | Start checklist state `unknown` ("Could not check") | club admin | neutral: a failed check, not a step | neutral |
| club_core/components/SectionCoordinators.tsx | Section "No coordinator" | club admin | keep: the viewer assigns one | warning |
| club_core/components/SectionsTable.tsx | Sections list "No coordinator" | club admin | keep: the viewer assigns one | warning |
| club_core/components/SectionForm.tsx | Toast "Section created without coordinator" | club admin | keep: the viewer retries the assignment | warning |
| club_core/widgets/injection/access-banner | Grace stage: pay before read-only | club admin | keep: pay before the date | warning |
| club_core/widgets/injection/access-banner | Term ending or ended: decide | club admin | keep: decide or renew | warning |
| club_core/widgets/injection/offboarding-banner | Export before the deletion date | club admin | keep: export before the date | warning |

### open_events, enrolment, example, @vereino/ui, @vereino/core

| File | Where / what it shows | Viewer | Decision | New kind |
|---|---|---|---|---|
| open_events/components/club/EntryView.tsx | "Fee paid after close, the treasurer refunds" | organiser | info: a hint | info (Alert information) |
| open_events/components/club/EntryView.tsx | "Changed after you opened it, reload" | organiser | keep: blocks until the viewer reloads | warning |
| open_events/components/club/OpenEventsClubFrame.tsx | Account not linked, ask the club administrator | member / coach | info: waits for the club (`Notice`) | info |
| open_events/components/club/OpenEventsListPage.tsx | Event card, sign-up "none" (not set up) | organiser | neutral: a state | neutral |
| open_events/components/club/StandingsPage.tsx | Standings save conflict, reload | organiser | keep: reload needed | warning |
| open_events/components/club/EntryParts.tsx | Entry state "waiting list" | organiser | neutral: waits for a place | neutral |
| open_events/components/club/EntryParts.tsx | Fee state "To pay" | organiser / check-in | neutral: others' pending payments | neutral |
| open_events/components/club/StartListPrintPage.tsx | "This club event was not found" | organiser | info (`Notice`) | info |
| open_events/components/club/EntryDecisionSheets.tsx | Accept sheet "Full" | organiser | neutral: a state | neutral |
| open_events/components/club/EntryDecisionSheets.tsx | "Accept beyond places only if sure" | organiser | info: consequence of confirming (`Notice`) | info |
| open_events/components/club/EntriesListPage.tsx | "Paid after close, the treasurer refunds" | organiser | info (`Notice`) | info |
| open_events/components/club/OpenEventSetupPage.tsx | "Event cancelled, settings locked" | organiser | info: explains a state (`Notice`) | info |
| open_events/components/public/StatusView.tsx | Own entry "waiting list" | entrant | neutral: waits for the organiser | neutral |
| open_events/components/public/ConfirmView.tsx | "The link has expired" | entrant | info | info |
| open_events/components/public/ConfirmView.tsx | "Not taking sign-ups, confirmation not saved" | entrant | error: the action was refused | error |
| open_events/components/public/ConfirmView.tsx | "Sign-up has closed" | entrant | info | info |
| open_events/components/public/SignupForm.tsx | Category "full, waiting list" | public | neutral | neutral |
| open_events/components/public/SignupForm.tsx | Full-note text (raw `text-status-warning-text`) | public | info | `text-status-info-text` |
| open_events/widgets/injection/club-today | Today tile "Waiting: n" | organiser | neutral: a count | neutral |
| open_events/widgets/injection/event-signup | Public board category "full" | public | neutral | neutral |
| enrolment/components/club/EnrolmentClubFrame.tsx | Account not linked | member / coach | info: waits for the club (`Notice`) | info |
| enrolment/components/club/ApplicationParts.tsx | Flag "Outside the age range" | coordinator | neutral | neutral |
| enrolment/components/club/ApplicationParts.tsx | Flag "Group full" | coordinator | neutral | neutral |
| enrolment/components/club/ApplicationParts.tsx | Flag "Overdue" (answer time passed) | coordinator | keep: the viewer's decision is overdue | warning |
| enrolment/components/club/ApplicationParts.tsx | State "waiting list" | coordinator | neutral | neutral |
| enrolment/components/club/AcceptSheet.tsx | "Full", "Outside the age range" tags | coordinator | neutral | neutral ×2 |
| enrolment/components/club/AcceptSheet.tsx | "Group full, accepting adds a place" | coordinator | info: consequence of confirming | info |
| enrolment/components/club/AcceptSheet.tsx | New or reused guardian confirmation | coordinator | info: consequence of confirming | info |
| enrolment/components/club/DecisionSheets.tsx | "Full", "Outside the age range" tags | coordinator | neutral | neutral ×2 |
| enrolment/components/club/ApplicationView.tsx | Conflict, reload before you decide | coordinator | keep | warning |
| enrolment/components/public/StatusView.tsx | Own application "waiting list" | applicant | neutral: waits for the club | neutral |
| enrolment/components/public/ApplyForm.tsx | Group "outside the age range" tag | applicant | neutral | neutral |
| enrolment/components/public/ApplyForm.tsx | "Outside the range, the coordinator decides" (raw token) | applicant | info | `text-status-info-text` |
| enrolment/components/public/ConfirmView.tsx | "Not taking sign-ups, not saved" | applicant | error: refused | error |
| enrolment/components/public/ConfirmView.tsx | "The link has expired" | applicant | info | info |
| enrolment/widgets/injection/club-today | Today tile "n overdue" | coordinator | keep: the viewer's decisions are overdue | warning |
| example/components/VisitPanel.tsx | Demo optional-modules alert | staff (demo) | info | info |
| example/components/VisitPanel.tsx | Demo availability "unavailable" | staff (demo) | error: a blocking conflict | error |
| example/components/TodoShowcaseForm.tsx | Demo flash, observer warnings | staff (demo) | info | info |
| example/components/ComponentOverrideShowcase.tsx | Demo "props do not match the contract" box (raw tokens) | staff (demo) | error | `*-status-error-*` |
| example/backend/umes-extensions/page.tsx | Demo hint boxes and headings (raw tokens) | staff (demo) | info | `*-status-info-*` |
| example/backend/umes-handlers/page.tsx | Demo phase check "missing" (raw token) | staff (demo) | neutral | `text-status-neutral-text` |
| example/widgets/components.ts | Demo checkout-help frame (raw tokens) | staff (demo) | info | `*-status-info-*` |
| example/widgets/injection/crud-validation | Demo field message "is this intentional?" | staff (demo) | info | info |
| example/backend/umes-integrations/page.tsx | Demo health-state key `warning` (platform health states, drawn with a palette class) | staff (demo) | kept: a data key, not a status kind | unchanged (allow-list) |
| ui/member/medical-status-model.ts | Medical chip orange (expiring soon), mostly on coach screens | coach / guardian | neutral: most viewers do not renew it; the guardian's own certificate section (`MedicalSection`) stays yellow | neutral |
| ui/member/member-not-found.tsx | Not-found sentence on member pages | member | info (`Notice`) | info |
| ui/member/calendar-format.ts | `badgeVariant` passes the caller's tone through | callers | keep: the caller picks the tone | unchanged (allow-list) |
| ui/member/calendar-list.tsx | Calendar note tone `warning` only makes the text bold | member | no colour | unchanged (allow-list) |

