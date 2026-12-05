// ACL features of `open_events` (open tournaments spec *Users, Permissions, and Scope*; #1111). The event-level rule
// BR-OE5 narrows `open_events.entries.manage`: the club administrators, the coordinators of the club event's section
// (every coordinator for a whole-club event) and the persons named organisers of the event. Seeded on the `vereino_*`
// roles by the role catalogue (`@vereino/core` `roleCatalogue`).
export const features = [
  {
    id: 'open_events.entries.manage',
    title: 'Set up sign-up and manage the entries of the club events you organise',
    module: 'open_events',
  },
  {
    id: 'open_events.manage',
    title: 'Set up sign-up and manage the entries of every club event, and name organisers',
    module: 'open_events',
    dependsOn: ['open_events.entries.manage'],
  },
]

export default features
