// ACL features of `club_documents` (participation declarations spec *Users, Permissions, and Scope*, Q-PD15; #1697).
// Phase 1 declares `confirm` (the `member` role: a guardian for the wards, an adult for themself) and `manage` (the club
// administrator); phase 2 adds `status` (coach) and `remind` (coordinator). Who may act on a record is decided by
// grants (guardianship, self, club_admin), never a role name (`@vereino/core` `roleCatalogue`).
export const features = [
  {
    id: 'club_documents.confirm',
    title: 'Read and confirm the club documents for oneself and one’s wards',
    module: 'club_documents',
  },
  {
    id: 'club_documents.manage',
    title: 'Write, publish and archive club documents; see who has not confirmed',
    module: 'club_documents',
  },
]

export default features
