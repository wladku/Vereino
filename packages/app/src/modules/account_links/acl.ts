// ACL features of `account_links` (guardian account spec *Users, Permissions, and Scope*; #1139). `account_links.use`
// lets a person link their own club accounts and switch between them; it is seeded on `vereino_member`, which every
// member and staff role implies (Q-GA07), by the role catalogue (`@vereino/core` `roleCatalogue`). No feature lets
// anyone see another person's links.
export const features = [
  {
    id: 'account_links.use',
    title: 'Link your own accounts in other clubs and switch between them',
    module: 'account_links',
  },
]

export default features
