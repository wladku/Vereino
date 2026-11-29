// ACL features of `lifts` (parent lifts spec *Users, Permissions, and Scope*; #922). The record-level checks are the
// caller's `self` grant (the person they are) and the session's circle, never a role name. `lifts.use` is granted to
// every member (`@vereino/core` `roleCatalogue`: `member`, implied by the coach and every staff role);
// `lifts.transport.view` to `coach` and `coordinator` (#923).
export const features = [
  {
    id: 'lifts.use',
    title: 'Offer and ask for lifts to sessions',
    module: 'lifts',
  },
  // REQ-LF14, REQ-LF15 (#923): the session's coach and assistants and the section coordinator see the Transport tab
  // and the "Without a lift" counts; granted to the `coach` and `coordinator` roles, narrowed by their grants.
  {
    id: 'lifts.transport.view',
    title: 'See the transport of sessions (cars, passengers, children without a lift)',
    module: 'lifts',
  },
]

export default features
