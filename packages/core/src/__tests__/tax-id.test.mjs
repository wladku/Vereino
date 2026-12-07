import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizePolishTaxId } from '../tax-id.ts'

test('normalizePolishTaxId accepts a valid NIP with spaces, dashes and an optional PL prefix', () => {
  assert.equal(normalizePolishTaxId('1234563218'), '1234563218')
  assert.equal(normalizePolishTaxId('123-456-32-18'), '1234563218')
  assert.equal(normalizePolishTaxId('PL 123 456 32 18'), '1234563218')
  assert.equal(normalizePolishTaxId('pl1234563218'), '1234563218')
})

test('normalizePolishTaxId rejects a wrong checksum, a remainder of 10 and anything that is not ten digits', () => {
  assert.equal(normalizePolishTaxId('1234563217'), null)
  // weighted sum 10 (mod 11): no check digit can match
  assert.equal(normalizePolishTaxId('0005000000'), null)
  assert.equal(normalizePolishTaxId('123456321'), null)
  assert.equal(normalizePolishTaxId('12345632181'), null)
  assert.equal(normalizePolishTaxId('DE1234563218'), null)
  assert.equal(normalizePolishTaxId(''), null)
})
