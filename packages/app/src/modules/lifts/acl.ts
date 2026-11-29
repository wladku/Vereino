// ACL features of `lifts` (parent lifts spec *Users, Permissions, and Scope*; #922). The record-level checks are the
// caller's `self` grant (the person they are) and the session's circle, never a role name. `lifts.use` is granted to
// every member (`@vereino/core` `roleCatalogue`: `member`, implied by the coach and every staff role).
export const features = [
  {
    id: 'lifts.use',
    title: 'Offer and ask for lifts to sessions',
    module: 'lifts',
  },
]

export default features
