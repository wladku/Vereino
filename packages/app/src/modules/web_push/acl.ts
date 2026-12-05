// ACL feature of `web_push` (web push spec *Users, Permissions, and Scope*; #1123). Every route acts only on the
// session user's own rows, so one feature covers them all; granted to every member (`@vereino/core` `roleCatalogue`:
// `member`, implied by the coach and every staff role).
export const features = [
  {
    id: 'web_push.use',
    title: 'Turn push notifications on for own devices and choose what they bring',
    module: 'web_push',
  },
]

export default features
