// ACL features of `duties` (volunteer duty spec *Users, Permissions, and Scope*; #1126). The record-level checks are the
// caller's grants (coach, coordinator, club administrator), the slot's eligibility and the ownership of a sign-up, never
// a role name. `duties.use` goes to `member` (implied by every staff role), `duties.manage` to `coach` and
// `coordinator`, `duties.coordinate` to `coordinator`; the club administrator holds all four (`@vereino/core`
// `roleCatalogue`).
export const features = [
  { id: 'duties.use', title: 'See duty slots and sign up for them', module: 'duties' },
  { id: 'duties.manage', title: 'Put duty slots on sessions', module: 'duties' },
  {
    id: 'duties.coordinate',
    title: "Coordinate the section's duties (release volunteers, see their phones)",
    module: 'duties',
  },
  { id: 'duties.settings.manage', title: 'Switch duties on and set the withdrawal cut-off', module: 'duties' },
]

export default features
