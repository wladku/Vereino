import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

export const metadata: ModuleInfo = {
  name: 'foundation',
  title: 'Vereino foundation',
  version: '0.1.0',
  description:
    'Shared Vereino primitives: scoped command authorization, scope contract, role sync, accounts, encrypted fields, module schedules, localized rendering, error codes, recurrence parsing, status transitions, the occupancy contract, the audience, dispatch and e-mail template primitives, the token-link service, and social sign-in.',
  author: 'Vereino',
  license: 'FSL-1.1-ALv2',
}

// Public entry (foundation spec REQ-F16): other Vereino modules import these helpers from `@/modules/foundation`,
// never the foundation's internal files (the boundaries lint enforces it). The foundation owns the dispatch outbox
// tables (foundation III P-30); no business module reads them directly.
export { foundationErrors } from './api/errors'
export {
  calendarDateSchema,
  codedIssueErrorCode,
  refineValidity,
  validityShape,
  type CodedIssueParams,
} from './lib/validity-schema'
export {
  accountEmail,
  accountIdsCreatedBetween,
  accountStates,
  accountView,
  activeAccountSignIns,
  activeAccountUserIds,
  assertLinkRequestOrigin,
  closeAccount,
  createAccount,
  endPasswordSetupLinks,
  invitedPasswordSetupScope,
  passwordSetupLink,
  memberInvitationPreview,
  sendAccountInvitation,
  sendMemberInvitation,
  takenLogins,
  updateAccount,
  usersWithLiveSetupLink,
  type AccountInvitationResult,
  type AccountInvitationVariant,
  type AccountStateView,
  type AccountView,
  type CreateAccountInput,
  type CreateAccountResult,
  type MemberInvitationInput,
  type MemberInvitationPreview,
  type PasswordSetupLink,
  type ResendInvitationResult,
  type UpdateAccountInput,
} from './services/accounts'
export { isUnlinkedScope, scopeDenialCode, type ScopeDenialCode } from './lib/scope-denial'
export { clubLabelOfHost } from './lib/identity'
export { OwnedFileReadUnavailableError, readOwnedFile, type OwnedFileRef, type OwnedFileScope } from './lib/owned-file'
export {
  clubDataContributor,
  clubDeleteBeyondTenantToken,
  clubDeleteContributorToken,
  clubExportContributorToken,
  type ClubDataContributor,
} from './lib/club-data'
export {
  registerClubDataContributor,
  registerClubDeleteBeyondTenant,
  type ClubDeleteBeyondTenant,
} from './services/club-data'
// Generic deny seams for optional packages (#1744): tenant prefix deny (API catch-all and panel pages) and feature deny.
export {
  backendPageGate,
  registerFeatureDeny,
  registerTenantPrefixDeny,
  tenantPrefixDenied,
  type FeatureDenyEntry,
  type TenantPrefixDenyCall,
  type TenantPrefixDenyEntry,
} from './services/tenant-deny'
export { stripDeniedFeaturesInTenant } from './services/feature-deny'
export { mapSyncEnabled, syncTenantEncryptionMaps, type TenantMapSyncResult } from './services/encryption-map-sync'
export {
  PILOT_REFRESH_FACT_MODULES,
  PILOT_REFRESH_OPPONENT_KEY,
  PILOT_REFRESH_STEPS,
  PILOT_SEED_STEPS,
  checkPilotSeedSteps,
  emptyPilotRefreshFacts,
  pilotSeedContributorToken,
  pilotSeedModules,
  type PilotPersonRole,
  type PilotPlan,
  type PilotPlanAbsence,
  type PilotPlanAccount,
  type PilotPlanAttendance,
  type PilotPlanCalendar,
  type PilotPlanCharge,
  type PilotPlanDeclaration,
  type PilotPlanFee,
  type PilotPlanGroup,
  type PilotPlanGuardianship,
  type PilotPlanLiftOffer,
  type PilotPlanLiftRequest,
  type PilotPlanLifts,
  type PilotPlanMatch,
  type PilotPlanMembership,
  type PilotPlanMessage,
  type PilotPlanMessages,
  type PilotPlanMoney,
  type PilotPlanOutline,
  type PilotPlanOutlineExercise,
  type PilotPlanPastSession,
  type PilotPlanPayment,
  type PilotPlanPerson,
  type PilotPlanPersonItem,
  type PilotPlanSeries,
  type PilotPlanSlot,
  type PilotPlanThread,
  type PilotPlanVenue,
  type PilotRefreshAttendance,
  type PilotRefreshClose,
  type PilotRefreshFacts,
  type PilotRefreshGroup,
  type PilotRefreshLiftsDemo,
  type PilotRefreshMember,
  type PilotRefreshMonth,
  type PilotRefreshFees,
  type PilotRefreshPayment,
  type PilotRefreshThread,
  type PilotRefreshThreadReason,
  type PilotRefreshOneOff,
  type PilotRefreshPlan,
  type PilotRefreshSeries,
  type PilotRefreshSession,
  type PilotRefreshStepName,
  type PilotSeedScope,
  type PilotSeedStepName,
  type PilotWeekday,
} from './lib/pilot-seed'
export {
  registerPilotSeedContributor,
  type PilotRefreshContext,
  type PilotRefreshStep,
  type PilotSeedContext,
  type PilotSeedContributor,
  type PilotSeedLedger,
  type PilotSeedStep,
} from './services/pilot-seed'
export {
  assertInScope,
  authorizeScoped,
  jobCommandContext,
  prefetchSessionScope,
  trustedScopeOf,
  type AuthorizeScopedOptions,
  type AuthorizeScopedSpec,
  type AuthorizedCommand,
  type PrefetchedSessionScope,
  type ScopeSource,
  type TargetLock,
  type TokenScopeSubject,
  type TrustedScope,
} from './services/authorize-scoped'
export {
  encryptedField,
  type HashedEncryptedField,
  type HashedEncryptedFieldDeclaration,
  type PlainEncryptedField,
  type PlainEncryptedFieldDeclaration,
} from './services/encrypted-field'
export { errors, type ErrorDetails, type ModuleErrors } from './services/errors'
export {
  enterpriseFeatures,
  type EnterpriseFeatureScope,
  type EnterpriseFeatures,
} from './services/enterprise-features'
export { assertSupportedLocale, localeForPerson, renderLocalized } from './services/localized'
export {
  OCCUPANCY_PROVIDER_TOKEN,
  lockOccupancy,
  occupancyProvider,
  type BlockingInterval,
  type OccupancyContext,
  type OccupancyProvider,
  type OccupancyReason,
} from './services/occupancy'
export { parseRecurrence, type ParseRecurrenceInput } from './services/recurrence'
export {
  registerModuleSchedule,
  stableScheduleUuid,
  type ModuleScheduleRegistration,
  type SchedulerServiceLike,
} from './services/register-module-schedule'
export {
  clubJobWorker,
  declareClubJobs,
  initClub,
  setUpClubJob,
  wake as wakeClubJob,
  type ClubJobRunResult,
} from './services/club-jobs'
export type { ClubJobDeclaration, ClubJobSchedule } from './lib/club-job-due'
export type { ClubJobRoundOutcome } from './lib/club-job-round'
export { parseClubJobClaim } from './lib/club-job-run'
export {
  verifyScheduledJobScope,
  type ScheduledJobRef,
  type ScheduledJobScopeRefusal,
  type ScheduledJobScopeResult,
} from './services/scheduled-job-scope'
export { commandContextForRequest, errorResponse } from './services/route-context'
export {
  loadPublicRoute,
  type PublicRouteAnswer,
  type PublicRouteHandler,
  type PublicRouteLoadInput,
} from './services/public-route-load'
export {
  PASSWORD_RESET_EMAIL_LIMIT,
  SIGN_IN_EMAIL_LIMIT,
  accountEmailLimit,
  emailFromBody,
  emailSubjectLimit,
  linkRequestEmailLimit,
  tokenLimit,
  type FailClosedSessionlessLimit,
  type SessionlessLimit,
  type SessionlessLimitConfig,
} from './lib/sessionless-limits'
export {
  enforceFailClosedLimit,
  enforceSessionlessLimits,
  noteClientAddress,
  sessionlessRateLimiter,
  sessionlessSubjectAllowed,
  withAccountEmailLimit,
} from './services/sessionless-limits'
export {
  PUBLIC_INTAKE_SERVICE,
  assertClubTakesPublicData,
  type PublicIntakeContainer,
  type PublicIntakeGuard,
  type PublicIntakeScope,
} from './lib/public-intake'
export { watchRateLimitStore } from './services/rate-limit-store-watch'
export {
  desiredRoles,
  rolesForAssignments,
  seedRoles,
  syncAuthRoles,
  type DesiredRoleList,
  type RoleSyncContext,
  type RoleSyncResult,
} from './services/roles'
export {
  SCOPE_PROVIDER_TOKEN,
  resolveScope,
  resolveScopeForPerson,
  scopeContract,
  type PersonScopeSubject,
  type ScopeProvider,
  type ScopeReadOptions,
  type ScopeResolutionContext,
  type ScopeSubject,
} from './services/scope-contract'
export { advanceWhere, assertTransition, type AdvanceWhereSpec, type AdvanceableEntity } from './services/transitions'
export { auditedRead, type AuditedReadLogRow, type AuditedReadSpec } from './services/audited-read'
export {
  audienceProvider,
  contactResolver,
  resolveAudience,
  resolveMembers,
  type AudienceContext,
  type AudienceProvider,
  type AudienceProviderContext,
  type ClubFacts,
  type ContactResolver,
  type ResolvedAudience,
} from './services/audience'
export {
  DISPATCH_QUEUE,
  createDispatchService,
  eraseAddressDeliveries,
  eraseRecipientDeliveries,
  type DeliveryCounts,
  type DeliveryView,
  type DispatchJob,
  type DispatchRequest,
  type DispatchService,
  type EnqueueResult,
  type PagedDeliveries,
} from './services/dispatch'
export { bareAddressKey, type BareAddress } from './lib/dispatch-rules'
export { holdClubImportSlot } from './services/club-limits'
export {
  CLUB_REQUEST_LIMIT_DEFAULTS,
  clubRequestLimitKey,
  readClubRequestLimit,
  routeLimitKey,
  type ClubRequestLimit,
} from './lib/club-limits'
export {
  personDeliveriesForExport,
  type PersonDeliveriesExport,
  type PersonDeliveryExportRow,
} from './services/data-export'
export { EMAIL_SENDER_TOKEN, defaultEmailSender, type EmailSender } from './services/email-sender'
export {
  clubText,
  defineEmailTemplate,
  registerEmailTemplate,
  resolveEmailTemplate,
  type EmailRenderContext,
  type EmailTemplate,
} from './services/email-templates'
export { registerAppendOnlyGuard } from './services/append-only-guard'
// Key-store spec #740 (DD-K05, J-K02): `club_core delete-club` step 5 destroys the club's key in the key store.
export {
  destroyClubKey,
  keyStoreModeOf,
  prepareClubKeyDeletion,
  type ClubKeyDeletion,
  type ClubKeyOutcome,
} from './services/key-store'
export { keyFingerprint } from './lib/key-store'
export {
  createTokenLinkService,
  type IssueOptions,
  type IssuedTokenLink,
  type LookupOptions,
  type TokenLinkEntity,
  type TokenLinkScope,
  type TokenLinkService,
  type TokenLinkServiceOptions,
  type TokenLinkSubject,
  type TokenLinkView,
} from './services/token-link'
// The Vereino password check (#779): the reset-confirm route in front of the platform handler uses it.
export { passwordRefusalError, refuseNewPassword } from './services/password-check'
// The session of the device that changed its own password (#876): the app's `PUT /api/auth/profile` renews it.
export { announceOwnPasswordChange, renewOwnSession } from './services/own-password'
export { setSessionCookies } from './services/session-issuer'
// Guardian account spec phase 1 (#1139): the optional strictest-role hook `account_links` registers (DD-GA07), the
// session it issues on a club switch or link (the second-factor gate around it), and the staff-session check of the
// layouts.
export {
  SESSION_POLICY_TOKEN,
  type LinkedSessionRule,
  type SessionPolicy,
  type SessionPolicyScope,
} from './services/session-policy'
export { clearSessionCookies, issueUserSession, type IssuedSession } from './services/session-issuer'
// Google Play spec DD-GP06 (#1192): "Delete account" shows whether the member has a Google/Facebook link.
export { userLinkCount } from './services/identity-links'
// Guardian account spec phase 2 (#1140): the optional social sign-in mapping `account_links` registers. Never re-export
// from `services/identity` here: it imports `next/server`, and command/subscriber registries load this index outside
// Next.js, where that import fails (every probe that loads the registries then exits 1).
export { SOCIAL_SIGN_IN_TOKEN, type SocialSignInMapping } from './services/social-sign-in-mapping'
// Guardian account spec phase 5 (#1143, DD-GA12): the club name in front of a linked person's in-app titles — every
// Vereino notification is created through `createClubNotificationBatch`; `account_links` registers the optional hook.
export {
  CLUB_TITLE_SUFFIX,
  CLUB_TITLE_VARIABLE,
  baseTitleKey,
  clubTitleKey,
  type ClubTitlePrefix,
} from './lib/club-title'
export {
  CLUB_TITLE_TOKEN,
  clubTitlePrefix,
  createClubNotificationBatch,
  type ClubTitleHook,
  type ClubTitleScope,
} from './services/club-title'
// Section vocabulary spec phase 3 (#1683, REQ-SV08, DD-SV06): the words for people of a notification, e-mail or push.
export { notificationVocabulary, withVocabularyKeys, withoutVocabulary } from './lib/notification-vocabulary'
export {
  CLUB_CORE_VOCABULARY_TOKEN,
  catalogueHas,
  messageVocabulary,
  type MessageVocabularyScope,
  type MessageVocabularySubject,
} from './services/vocabulary'
export { withSecondFactorGate } from './services/second-factor/gate-entry'
export { holdsSecondFactorRequirement } from './services/second-factor/requirement'
export { isStaffSessionForAuth } from './services/staff-session'
// Guardian account spec phase 4 (#1142, DD-GA10): the merge of an existing second account proves both e-mail addresses
// with the second factor's six-digit codes (its CSPRNG code, keyed hash, constant-time check, typed-code reading,
// e-mail format and masked hint), sent through the e-mail sender seam.
export {
  codeMatches as emailCodeMatches,
  displayCode as displayEmailCode,
  emailHint,
  hashCode as hashEmailCode,
  newCode as newEmailCode,
  normalizeCode as normalizeEmailCode,
} from './lib/second-factor'
export { emailSender } from './services/email-sender'
