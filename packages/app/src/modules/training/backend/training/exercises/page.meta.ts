// `/backend/training/exercises` (exercise library spec *UI architecture*, Q-EX09; #1690): the administrator's list of
// every exercise of the club, own exercises of coaches who left included, an item of the Classes group after Training
// outlines.
export const metadata = {
  requireAuth: true,
  requireFeatures: ['training.manage'],
  pageTitle: 'Exercises',
  pageTitleKey: 'training.exercises.title',
  pageGroup: 'Classes',
  pageGroupKey: 'groups.nav.group',
  pageOrder: 36,
  icon: 'dumbbell',
  breadcrumb: [{ label: 'Exercises', labelKey: 'training.exercises.title' }],
}
