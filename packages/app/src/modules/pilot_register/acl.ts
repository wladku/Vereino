// ACL features of `pilot_register` (pilot register spec *Users, Permissions, and Scope*, DD-PR10, Q-PR03; #993). They
// are granted only to the `operator` role of the operator tenant, by `pilot_register init-operator-scope`: the module
// declares no `defaultRoleFeatures`, so no club role gets them, and every operator route also refuses (403) a session
// of any other tenant — a platform superadmin included.
export const features = [
  { id: 'pilot_register.view', title: 'See the pilot register of the clubs', module: 'pilot_register' },
  { id: 'pilot_register.manage', title: 'Change pilot dates and decisions', module: 'pilot_register' },
]

export default features
