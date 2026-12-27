// ACL features of `training` (training outlines spec *Users, Permissions, and Scope*, *API, Command, and Error
// Contracts*; E24-S03, #683). `dependsOn` is reported by the platform's ACL editor only. The scope comes from the
// grants: a coach writes their own outlines and those of their groups' sessions, a coordinator those of their sections,
// the club administrator every outline of the club (`@vereino/core` `roleCatalogue`: `training.*`). Phase 4 (E24-S05,
// #685) adds the shared library: browsing, copying, rating and reporting (`training.library.use`) and publishing the
// outlines the caller may edit, up to the club's widest level (`training.library.publish`).
export const features = [
  {
    id: 'training.outlines.write',
    title: 'Write training outlines and attach them to sessions and recurring activities',
    module: 'training',
  },
  {
    id: 'training.manage',
    title: 'Manage every training outline of the club',
    module: 'training',
    dependsOn: ['training.outlines.write'],
  },
  {
    id: 'training.library.use',
    title: 'Browse, copy, rate and report outlines in the shared library',
    module: 'training',
    dependsOn: ['training.outlines.write'],
  },
  {
    id: 'training.library.publish',
    title: 'Share training outlines in the library, up to the club level',
    module: 'training',
    dependsOn: ['training.library.use'],
  },
  {
    // Season plan and inspection pack spec, phase 1 (AF-3; #2026): the pack of the groups the caller coaches or
    // coordinates (every group for the club administrator), read-only.
    id: 'training.inspection.view',
    title: 'View the inspection pack of a group and month (sessions and their outlines)',
    module: 'training',
    dependsOn: ['training.outlines.write'],
  },
  {
    // Season plan and inspection pack spec, phase 2 (AF-3; #2027): the season plan of the team groups the caller
    // coaches or coordinates (every group for the club administrator), and the coordinator overview.
    id: 'training.plan.view',
    title: 'View the season plan of a group and the coordinator overview',
    module: 'training',
    dependsOn: ['training.outlines.write'],
  },
  {
    // Writing needs the grant the club setting `trainingPlanAuthor` names too (coach or coordinator; the administrator
    // always).
    id: 'training.plan.write',
    title: 'Write the season plan of a group (as the club setting allows)',
    module: 'training',
    dependsOn: ['training.plan.view'],
  },
  {
    // Season plan and inspection pack spec, phase 3 (AF-3; #2028): approve or return the submitted outlines of the
    // sections the caller coordinates (every outline for the club administrator). Informational only.
    id: 'training.outlines.review',
    title: 'Review training outlines: approve them or return them with a note',
    module: 'training',
    dependsOn: ['training.outlines.write'],
  },
]

export default features
