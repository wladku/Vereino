// Public API of @vereino/core: framework-free domain logic shared by Vereino modules.
export * from '#src/account-policy'
export * from '#src/age-fit'
export * from '#src/audience'
export * from '#src/bank-account'
export {
  BANK_FORMATS,
  MAX_STATEMENT_BYTES,
  MAX_STATEMENT_ENTRIES,
  REQUIRED_STATEMENT_COLUMNS,
  STATEMENT_COLUMNS,
  decodeStatement,
  detectStatementFormat,
  foldText,
  parseStatement,
  transferHash,
  type BankFormat,
  type ColumnProfile,
  type StatementColumn,
  type StatementEntry,
  type StatementProblem,
  type StatementResult,
} from '#src/bank-statement'
export * from '#src/birth-date'
export * from '#src/club-accent'
export * from '#src/club-help'
export * from '#src/club-milestones'
export * from '#src/club-start-steps'
export * from '#src/calendar'
export * from '#src/calendar-date'
export * from '#src/club-url'
export * from '#src/consent'
export * from '#src/content-security-policy'
export * from '#src/cross-site-request'
export * from '#src/disciplines'
export * from '#src/error-codes'
export * from '#src/exercise-tags'
export * from '#src/file-format'
export * from '#src/frame-policy'
export * from '#src/image-metadata'
export * from '#src/import-sheet/file'
export * from '#src/install-offer'
export * from '#src/interval'
export * from '#src/licence/feature-state'
export * from '#src/licence/parse-licence-key'
export * from '#src/module-schedule'
export * from '#src/person-marker'
export * from '#src/recurrence'
export * from '#src/roles'
export * from '#src/row-edits'
export * from '#src/scope'
export * from '#src/staff-session'
export * from '#src/staff-setup'
export * from '#src/style-refresh'
export * from '#src/style-refresh-tokens'
export * from '#src/tax-id'
export * from '#src/team-name'
export * from '#src/theme-default'
export * from '#src/transitions'
export * from '#src/usage-metrics'
export * from '#src/validity'
export * from '#src/vocabulary'
export * from '#src/weekly-hours'
