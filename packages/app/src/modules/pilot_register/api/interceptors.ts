// API interceptors of `pilot_register` (UMES; `.ai/guides/extensions.md` → API Interceptors).
//
// `pilot_register.operator-landing` (#999): after a successful `POST /api/auth/login` whose answer is the platform
// default `/backend`, an account of the operator tenant and organization holding `pilot_register.view` lands on
// Operator › Pilots (`/backend/operator/pilots`): the operator has no club, so the club dashboard and the "not linked
// to a person" notice of `people.member-landing` do not apply. It runs before that interceptor (priority 5 over its
// default 0), which keeps any redirect other than `/backend`. It only rewrites the `redirect` key and never blocks a
// sign-in: any failure keeps the answer as it is.
import type { ApiInterceptor } from '@open-mercato/shared/lib/crud/api-interceptor'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { operatorLandingRedirect } from '../services/operator-landing'

const logger = createLogger('pilot_register').child({ component: 'operator-landing' })

const operatorLandingInterceptor: ApiInterceptor = {
  id: 'pilot_register.operator-landing',
  targetRoute: 'auth/login',
  methods: ['POST'],
  priority: 5,
  timeoutMs: 5_000,
  async after(_request, response, context) {
    if (response.statusCode !== 200) return {}
    try {
      const redirect = await operatorLandingRedirect(context.container, response.body)
      return redirect ? { merge: { redirect } } : {}
    } catch (error: unknown) {
      logger.warn('Operator landing skipped; the sign-in keeps its redirect', { err: error })
      return {}
    }
  },
}

export const interceptors: ApiInterceptor[] = [operatorLandingInterceptor]

export default interceptors
