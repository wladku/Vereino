// The tables `club_documents` holds for a club (many clubs spec phase 4, REQ-M06, DD-M09; participation declarations
// spec *Data Models*; #1697): `club_core export-club` exports and `club_core delete-club` deletes every row of the
// club's tenant in them, through the contributor `di.ts` registers. A new table with a `tenant_id` column is added
// here, or both commands refuse to run.
export const CLUB_DOCUMENTS_CLUB_TABLES: readonly string[] = [
  'club_documents_documents',
  'club_documents_versions',
  'club_documents_confirmations',
  'club_documents_signup_answers',
]
