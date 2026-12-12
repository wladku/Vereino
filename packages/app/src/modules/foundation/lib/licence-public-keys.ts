// Trusted public keys of Vereino Enterprise licence keys, by `kid` (enterprise package spec DD-E04; #649). Server-only:
// `lib/licence-verify.ts` reads it. Each value is an Ed25519 public key in SPKI PEM. The private halves never enter any
// repository, CI or server: the owner signs keys offline.
//
// `2026-1`: the first production signing pair, created by the owner on 2026-12-12 (spec phase 2, #853); its private
// half stays offline with the owner only. SHA-256 fingerprint of the DER SPKI (first 16 hex): `edf53837e141c6e9`.
// Rotation: a new `kid` is added here in a release before keys signed with it are issued; an old `kid` stays until its
// last key expires. A `test-` kid never belongs here (`trustedLicenceKeys` refuses to start with one).
export const LICENCE_PUBLIC_KEYS: Readonly<Record<string, string>> = {
  '2026-1': [
    '-----BEGIN PUBLIC KEY-----',
    'MCowBQYDK2VwAyEAP4ipzZU2T59oGZWfK9hG8glmX13QN7ik2n566/QMnDU=',
    '-----END PUBLIC KEY-----',
    '',
  ].join('\n'),
}

/** Every kid of the committed test key pair starts with this; such a kid is trusted only in CI (DD-E11). */
export const TEST_LICENCE_KID_PREFIX = 'test-'
