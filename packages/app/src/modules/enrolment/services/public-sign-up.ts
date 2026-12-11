// `enrolment.publicSignUp` (#1447): the contribution `club_core` asks for the "Sign up a child" action of the public
// club page P-01. Of the public sections `club_core` passes (their own switch already takes applications), it keeps
// those whose form `publicForm` would open today: at least one offered group (public, active, accepting) on the
// reference date the form counts ages on. Runs in the club's scope from the slug lookup; reads no personal data.
import type { AwilixContainer } from 'awilix'
import type {
  PublicClubBlockContext,
  PublicSignUpProvider,
  PublicSignUpSection,
} from '../../club_core/services/public-blocks'
import { ageReferenceDate } from '../lib/age'
import { applyPath } from '../lib/paths'
import { applicationTargets, clubDay, enrolmentSettings, isOfferedGroup, type EnrolmentScope } from './directory'

export const ENROLMENT_PUBLIC_SIGN_UP = 'enrolment.publicSignUp' as const

export function createPublicSignUp(
  container: AwilixContainer,
  now: () => Date = () => new Date(),
): PublicSignUpProvider {
  return {
    async signUpSections(ctx: PublicClubBlockContext): Promise<PublicSignUpSection[]> {
      if (ctx.sections.length === 0) return []
      const scope: EnrolmentScope = { tenantId: ctx.tenantId, organizationId: ctx.organizationId }
      const settings = await enrolmentSettings(container, scope)
      const referenceDate = ageReferenceDate(clubDay(settings, now()), settings.referenceDay)
      const offered = await Promise.all(
        ctx.sections.map(async (section) => {
          const targets = await applicationTargets(container, scope, { sectionId: section.id, date: referenceDate })
          return targets.some(isOfferedGroup)
        }),
      )
      return ctx.sections
        .filter((_section, index) => offered[index])
        .map((section) => ({ sectionSlug: section.slug, path: applyPath(ctx.clubSlug, section.slug) }))
    },
  }
}
