import { Page, PageBody } from '@open-mercato/ui/backend/Page'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { ClubSettingsForm } from '../../../components/ClubSettingsForm'

/** Read-only sections other modules add under the form (the pilot dates of `pilot_register`, #995). */
const CLUB_SETTINGS_AFTER_FORM_SPOT = 'club_core:settings:after-form'

export default function ClubSettingsPage() {
  return (
    <Page>
      <PageBody>
        <ClubSettingsForm />
        <InjectionSpot spotId={CLUB_SETTINGS_AFTER_FORM_SPOT} context={{}} />
      </PageBody>
    </Page>
  )
}
