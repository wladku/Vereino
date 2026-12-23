// The tables this module holds for a club (many clubs spec phase 4, REQ-M06, DD-M09; #632): `club_core export-club`
// exports and `club_core delete-club` deletes every row of the club's tenant in them, through the contributor the
// module registers in `di.ts`. A new table with a `tenant_id` column is added here, or both commands refuse to run.
export const ACTIVITIES_CLUB_TABLES: readonly string[] = [
  'activities_activities',
  'activities_club_events',
  'activities_club_event_parts',
  'activities_club_event_files',
  'activities_club_event_file_people',
  'activities_occurrences',
  'activities_attendances',
  'activities_attendance_policies',
  'activities_contact_access_log',
  'activities_substitution_entries',
  // Coach substitutions spec phase 1 (#1581).
  'activities_cover_requests',
  'activities_declaration_tokens',
  'activities_szsp_event_types',
  'activities_absence_notices',
  // Any-discipline spec phase 3 (#1503).
  'activities_competition_results',
  // Coach substitutions spec phase 3 (#1583): the monthly coach summary's marker.
  'activities_coach_summary_runs',
  // Calendar subscription feed spec phase 1 (#1827).
  'activities_calendar_feeds',
  // Match call-up spec phase 1 (#1927).
  'activities_squads',
  'activities_squad_members',
]
