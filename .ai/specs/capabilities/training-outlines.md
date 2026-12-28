# Capability: training-outlines

Accepted requirements of the `training` outline capability, archived from the Delta of
`.ai/specs/implemented/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines.md` when its last phase landed
(phase 1 #2026, phase 2 #2027, phase 3 #2028). Earlier outline behaviour stays described in its own specs
(`.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md` and the specs it lists). A later spec that
changes one of these requirements writes a MODIFIED or REMOVED entry in its own Delta and updates this file when it lands.

Implementation notes of phase 3 that refine the Delta (see the spec's changelog file of 2026-12-27): a review note above
1000 characters answers 422 `note_too_long`; a submit or review of an outline outside the caller's scope answers 404
`outline_not_in_scope`; submitting an outline that is already `submitted` or `approved` changes nothing.


## ADDED Requirement: Inspection pack of a group and month *(phase 1)*
The system SHALL show, for one group and one calendar month in the club's time zone, every non-cancelled session of the
group with its outline or the words "no outline", and a count of sessions, sessions with an outline and sessions without.

### Scenario: Month with mixed coverage
- WHEN a coach opens the pack for their group and a month with 8 sessions, 6 of them with an outline
- THEN the page shows 8 rows, "6 of 8 with an outline", and each missing outline marked "no outline"

### Scenario: A series outline covers a session without its own copy
- WHEN a session has no copy but its recurring activity has a series outline
- THEN the row shows the series outline's topic marked "from the series" and counts as covered

### Scenario: Cancelled session
- WHEN a session of the month is cancelled
- THEN it is listed apart as cancelled and counts neither as covered nor as missing

## ADDED Requirement: Printable pack *(phase 1)*
The system SHALL offer one print page for the pack that renders a cover with the club, group, month and counts, then every
outline of the month in the layout of the single-outline print page, in session order.

### Scenario: Print a month
- WHEN a coach opens the print page of the pack and prints it
- THEN the output has a cover, then each outline with its parts and attached images, and no created or edited times

## ADDED Requirement: Pack scope *(phase 1)*
The system SHALL show a coach only the groups they coach, a coordinator only the groups of their sections and the club
administrator every group; it SHALL NOT show the pack to any other role.

### Scenario: Coach opens another coach's group
- WHEN a coach requests the pack of a group they do not coach
- THEN the system answers 404

### Scenario: Role without the feature
- WHEN a user whose role lacks `training.inspection.view` requests the pack
- THEN the system answers 403

## ADDED Requirement: Season plan week *(phase 2)*
The system SHALL let the permitted author keep, per `team` group, one plan row per calendar week (Monday to Sunday, club time
zone) with a theme (3–200 characters), an optional goal (up to 1000), an optional note (up to 1000) and an optional link
to one outline of the club.

### Scenario: Coach writes the plan (default club setting)
- WHEN the club setting is `coach` and a coach adds a week for their group
- THEN the week is saved, and the section coordinator of the group sees it read-only

### Scenario: Coordinator mode
- WHEN the club setting is `coordinator`
- THEN the coordinator of the group's section can add and change weeks and the coach of the group sees them read-only

### Scenario: One row per week
- WHEN a second row for the same group and week is created
- THEN the system answers 409 `plan_week_exists`; changing the existing row is a separate update call

### Scenario: Link to an outline of another group
- WHEN a week is saved with an outline that belongs to neither the group nor one of its activities
- THEN the system answers 422 `outline_not_in_group`

### Scenario: Administrator
- WHEN the club administrator adds a week under either setting
- THEN the week is saved

### Scenario: Group without a season
- WHEN a group has no season and the plan is read without dates
- THEN the system returns the current week and the next 11

### Scenario: Group with a season
- WHEN a group has a season and the plan is read without dates
- THEN the system returns the weeks from the season's first to its last day; a season change of the group keeps existing rows

### Scenario: Plan opens at the current week *(#2035)*
- WHEN a coach opens the plan of a group whose window holds the current week below its first week (club calendar, club time zone, `currentWeekStart` of the read)
- THEN the page shows that week's card, marked "This week", with the earlier weeks above it; a save, a removal or a refetch does not move the page, the focus is not moved, and a window that does not hold the current week opens at the top

Frozen by: `packages/app/.ai/qa/tests/training/ISSUE-2035-season-plan-opens-current-week.spec.ts`

## ADDED Requirement: Plan coverage *(phase 2)*
The system SHALL show, for each plan week, how many of the group's non-cancelled sessions of that week have an outline
(own copy or series outline) and SHALL offer a "New outline for this week" action that opens the outline form with the
group's age category, the week's theme as topic and the goal prefilled.

### Scenario: Week with a partial outline set
- WHEN a week has 3 sessions and 2 of them have an outline
- THEN the week shows "2 of 3 outlines"

## ADDED Requirement: Coordinator overview *(phase 2)*
The system SHALL show a coordinator a list of the groups of their sections with, for the current week and the next four,
the plan status (planned or not) and the outline coverage.

### Scenario: Overview
- WHEN the coordinator opens the overview
- THEN each group shows the five weeks with "planned" or "no plan" and "x of y outlines"

## ADDED Requirement: Outline review *(phase 3)*
The system SHALL let a person allowed to edit a session or recurring-activity outline submit it for review, and a coordinator of the
outline's section or the club administrator approve it or return it with a note (required, up to 1000 characters); the
status SHALL NOT block any session, attendance or lock behaviour.

### Scenario: Return with a note
- WHEN the coordinator returns a submitted outline with the note "Add a cool-down"
- THEN the status is `returned`, the note shows on the outline, and the author gets an in-app notice

### Scenario: Unattached outline
- WHEN an outline is attached to no session and no activity and the author tries to submit it
- THEN the system answers 409 `outline_not_attached`

### Scenario: Outline detached from a removed session *(#2042)*
- WHEN a submitted outline's session is removed and the outline is kept detached (it was changed since it was copied;
  a submit counts as a change)
- THEN its status goes back to `draft`, it leaves the review list, and a review of it answers 409 `outline_not_attached`

Frozen by: `packages/app/.ai/qa/tests/training/ISSUE-2042-outline-review-detached-and-unsaved.spec.ts`

### Scenario: Status never blocks
- WHEN an outline is `returned` and the session starts
- THEN attendance and the session page work as before

## MODIFIED Requirement: Editing a session outline *(phase 3)*
The system SHALL, besides the existing rules (only the session's coach, a coordinator of its section or the club
administrator; read-only 72 hours after the session ends), set the status of an outline back to `draft` when its content
is changed, whatever its earlier status.

### Scenario: Edit after approval
- WHEN an `approved` outline's goal is changed
- THEN its status becomes `draft` and the previous review note stays visible as history until the next review

Frozen by: `packages/app/.ai/qa/tests/training/TEST-O05-outline-on-the-phone.spec.ts`

## MODIFIED Requirement: Outline list *(phase 3)*
The system SHALL show in the outline list, besides the topic, session date and age category, the review status of each
outline, and SHALL let the list be filtered by status; the order by session date (#1270) is unchanged.

### Scenario: Filter by returned
- WHEN a coach filters the list by "Returned"
- THEN only their returned outlines appear, still in session-date order

Frozen by: `packages/app/.ai/qa/tests/training/ISSUE-1270-outline-list-order-and-more.spec.ts`

