import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { CourseOverview } from '../../../../../components/CourseOverview'

// The treasurer's course overview of one course fee (course fees spec REQ-CF07, #1491).
export default function PaymentsCourseOverviewPage({ params }: { params?: { id?: string } }) {
  const id = params?.id
  if (!id) return null
  return (
    <Page>
      <PageBody>
        <CourseOverview feeId={id} />
      </PageBody>
    </Page>
  )
}
