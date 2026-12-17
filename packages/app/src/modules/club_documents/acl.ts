// ACL features of `club_documents` (participation declarations spec *Users, Permissions, and Scope*, Q-PD15; #1697).
// Phase 1 declares `confirm` (the `member` role: a guardian for the wards, an adult for themself) and `manage` (the club
// administrator); phase 2 (#1698) adds `status` (coach and coordinator: who is missing, on the phone) and `remind`
// (coordinator: "Remind" and paper confirmations). Who may act on a record is decided by grants (guardianship, self,
// club_admin, coordinator, coach), never a role name (`@vereino/core` `roleCatalogue`).
export const features = [
  {
    id: 'club_documents.confirm',
    title: 'Read and confirm the club documents for oneself and one’s wards',
    module: 'club_documents',
  },
  {
    id: 'club_documents.status',
    title: 'See who has not confirmed the club documents in the groups one coaches or coordinates',
    module: 'club_documents',
  },
  {
    id: 'club_documents.remind',
    title: 'Remind about the club documents and record paper confirmations in one’s sections',
    module: 'club_documents',
  },
  {
    id: 'club_documents.manage',
    title: 'Write, publish and archive club documents; see who has not confirmed',
    module: 'club_documents',
  },
]

export default features
