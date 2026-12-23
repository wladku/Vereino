import { describe, expect, it } from '@jest/globals'
import {
  FORMAT_MIME_TYPES,
  LOGO_FORMATS,
  LOGO_MAX_BYTES,
  MATERIAL_FORMATS,
  MATERIAL_MAX_BYTES,
  PLACE_FILE_KINDS,
  PLACE_PHOTOS_MAX,
  PLACE_PHOTO_MAX_BYTES,
  PLACE_REGULATIONS_MAX_BYTES,
  checkLogo,
  checkMaterial,
  checkContractAttachment,
  CONTRACT_ATTACHMENT_MAX_BYTES,
  checkPlaceFile,
  nextPhotoPosition,
  detectFileFormat,
  effectiveLogo,
  nameInitial,
  sameOriginUrl,
  staffFileUrl,
  staffLogoUrl,
  storedFileName,
} from '../files'

const bytes = (...values: number[]) => Uint8Array.from(values)
const text = (value: string) => Uint8Array.from(Buffer.from(value, 'latin1'))
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00)
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0)
const WEBP = text('RIFF\u0000\u0000\u0000\u0000WEBPVP8 ')
const PDF = text('%PDF-1.7\n')
const SVG = text('<svg xmlns="http://www.w3.org/2000/svg"></svg>')

function sized(head: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size)
  out.set(head)
  return out
}

describe('file formats by magic bytes', () => {
  it('detects PNG, JPEG, WebP and PDF and nothing else', () => {
    expect(detectFileFormat(PNG)).toBe('png')
    expect(detectFileFormat(JPEG)).toBe('jpeg')
    expect(detectFileFormat(WEBP)).toBe('webp')
    expect(detectFileFormat(PDF)).toBe('pdf')
    expect(detectFileFormat(SVG)).toBeNull()
    expect(detectFileFormat(text('RIFF\u0000\u0000\u0000\u0000WAVE'))).toBeNull()
    expect(detectFileFormat(bytes(0x89, 0x50))).toBeNull()
    expect(detectFileFormat(bytes())).toBeNull()
  })

  it('declares the accepted formats, limits and MIME types', () => {
    expect(LOGO_FORMATS).toEqual(['png', 'jpeg', 'webp'])
    expect(MATERIAL_FORMATS).toEqual(['pdf', 'png', 'jpeg', 'webp'])
    expect(LOGO_MAX_BYTES).toBe(2 * 1024 * 1024)
    expect(MATERIAL_MAX_BYTES).toBe(10 * 1024 * 1024)
    expect(FORMAT_MIME_TYPES).toEqual({
      pdf: 'application/pdf',
      png: 'image/png',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
    })
  })
})

describe('logo and material checks', () => {
  it('accepts a logo image up to 2 MB', () => {
    expect(checkLogo(PNG)).toEqual({ ok: true, file: { format: 'png', mimeType: 'image/png', size: PNG.length } })
    expect(checkLogo(sized(WEBP, LOGO_MAX_BYTES))).toMatchObject({ ok: true, file: { format: 'webp' } })
  })

  it('refuses an SVG, a PDF logo, a file over 2 MB and an empty file', () => {
    expect(checkLogo(SVG)).toEqual({ ok: false, problem: 'format_unsupported' })
    expect(checkLogo(PDF)).toEqual({ ok: false, problem: 'format_unsupported' })
    expect(checkLogo(sized(PNG, LOGO_MAX_BYTES + 1))).toEqual({ ok: false, problem: 'too_large' })
    expect(checkLogo(bytes())).toEqual({ ok: false, problem: 'empty' })
  })

  it('accepts a PDF or image material up to 10 MB and refuses the rest', () => {
    expect(checkMaterial(PDF)).toEqual({
      ok: true,
      file: { format: 'pdf', mimeType: 'application/pdf', size: PDF.length },
    })
    expect(checkMaterial(JPEG)).toMatchObject({ ok: true, file: { format: 'jpeg' } })
    expect(checkMaterial(SVG)).toEqual({ ok: false, problem: 'format_unsupported' })
    expect(checkMaterial(sized(PDF, MATERIAL_MAX_BYTES + 1))).toEqual({ ok: false, problem: 'too_large' })
  })

  it('accepts one contract PDF up to 10 MB and refuses an image, a renamed SVG and a larger file (#312)', () => {
    expect(checkContractAttachment(PDF)).toMatchObject({
      ok: true,
      file: { format: 'pdf', mimeType: 'application/pdf' },
    })
    expect(checkContractAttachment(sized(PDF, CONTRACT_ATTACHMENT_MAX_BYTES))).toMatchObject({ ok: true })
    expect(checkContractAttachment(PNG)).toEqual({ ok: false, problem: 'format_unsupported' })
    expect(checkContractAttachment(SVG)).toEqual({ ok: false, problem: 'format_unsupported' })
    expect(checkContractAttachment(sized(PDF, CONTRACT_ATTACHMENT_MAX_BYTES + 1))).toEqual({
      ok: false,
      problem: 'too_large',
    })
  })

  it('accepts a place photo (PNG, JPEG, WebP up to 5 MB) and refuses an SVG, a PDF and a larger file', () => {
    expect(PLACE_FILE_KINDS).toEqual(['photo', 'regulations'])
    expect(PLACE_PHOTO_MAX_BYTES).toBe(5 * 1024 * 1024)
    expect(PLACE_PHOTOS_MAX).toBe(10)
    expect(checkPlaceFile(PNG, 'photo')).toMatchObject({ ok: true, file: { format: 'png' } })
    expect(checkPlaceFile(sized(JPEG, PLACE_PHOTO_MAX_BYTES), 'photo')).toMatchObject({ ok: true })
    expect(checkPlaceFile(WEBP, 'photo')).toMatchObject({ ok: true, file: { mimeType: 'image/webp' } })
    expect(checkPlaceFile(SVG, 'photo')).toEqual({ ok: false, problem: 'format_unsupported' })
    expect(checkPlaceFile(PDF, 'photo')).toEqual({ ok: false, problem: 'format_unsupported' })
    expect(checkPlaceFile(sized(PNG, PLACE_PHOTO_MAX_BYTES + 1), 'photo')).toEqual({
      ok: false,
      problem: 'too_large',
    })
    expect(checkPlaceFile(bytes(), 'photo')).toEqual({ ok: false, problem: 'empty' })
  })

  it('accepts only a PDF up to 10 MB as place regulations', () => {
    expect(PLACE_REGULATIONS_MAX_BYTES).toBe(10 * 1024 * 1024)
    expect(checkPlaceFile(PDF, 'regulations')).toEqual({
      ok: true,
      file: { format: 'pdf', mimeType: 'application/pdf', size: PDF.length },
    })
    expect(checkPlaceFile(PNG, 'regulations')).toEqual({ ok: false, problem: 'format_unsupported' })
    expect(checkPlaceFile(sized(PDF, PLACE_REGULATIONS_MAX_BYTES + 1), 'regulations')).toEqual({
      ok: false,
      problem: 'too_large',
    })
  })

  it('puts the next photo after the highest live position', () => {
    expect(nextPhotoPosition([])).toBe(0)
    expect(nextPhotoPosition([0, 1, 2])).toBe(3)
    expect(nextPhotoPosition([4, 0])).toBe(5)
  })

  it('stores a file name without its path or control characters and with the format extension', () => {
    expect(storedFileName('C:\\fakepath\\Herb klubu.PNG', 'png', 'logo')).toBe('Herb klubu.png')
    expect(storedFileName('../../etc/regulamin.pdf', 'pdf', 'material')).toBe('regulamin.pdf')
    expect(storedFileName('photo\u0000\u0007.jpeg', 'jpeg', 'logo')).toBe('photo.jpg')
    expect(storedFileName('evil.svg', 'webp', 'logo')).toBe('evil.webp')
    expect(storedFileName('', 'png', 'logo')).toBe('logo.png')
    expect(storedFileName(null, 'pdf', 'material')).toBe('material.pdf')
    expect(storedFileName('x'.repeat(200) + '.pdf', 'pdf', 'material')).toBe('x'.repeat(120) + '.pdf')
  })
})

describe('effective logo', () => {
  it('takes the section logo, else the club logo, else the initial', () => {
    expect(effectiveLogo({ sectionLogoId: 's', clubLogoId: 'c' })).toEqual({ attachmentId: 's', source: 'section' })
    expect(effectiveLogo({ sectionLogoId: null, clubLogoId: 'c' })).toEqual({ attachmentId: 'c', source: 'club' })
    expect(effectiveLogo({ clubLogoId: 'c' })).toEqual({ attachmentId: 'c', source: 'club' })
    expect(effectiveLogo({ sectionLogoId: null, clubLogoId: null })).toEqual({ attachmentId: null, source: 'initial' })
  })

  it('shows the first letter or digit of a name, upper-cased', () => {
    expect(nameInitial('dev Academy')).toBe('D')
    expect(nameInitial('  „Żaki” Warszawa')).toBe('Ż')
    expect(nameInitial('1. FC')).toBe('1')
    expect(nameInitial('')).toBe('?')
    expect(nameInitial(null)).toBe('?')
    expect(nameInitial(undefined)).toBe('?')
  })

  it('builds the authenticated URLs of a file and of a logo image', () => {
    expect(staffFileUrl('a b')).toBe('/api/club_core/files/a%20b')
    expect(staffLogoUrl('abc')).toBe('/api/club_core/files/abc?size=128')
    expect(staffLogoUrl('abc', 64)).toBe('/api/club_core/files/abc?size=64')
    expect(staffLogoUrl(null)).toBeNull()
  })
})

describe('same-origin logo URL for the shell (#1930)', () => {
  const logo = '/api/club_core/files/a?size=128'
  it('uses the forwarded scheme, then APP_URL, then https', () => {
    expect(sameOriginUrl(logo, { host: 'club.vereino.org', forwardedProto: 'https, http' })).toBe(
      'https://club.vereino.org/api/club_core/files/a?size=128',
    )
    expect(sameOriginUrl(logo, { host: '127.0.0.1:5001', forwardedProto: 'HTTP' })).toBe(
      'http://127.0.0.1:5001/api/club_core/files/a?size=128',
    )
    expect(
      sameOriginUrl(logo, { host: '127.0.0.1:5001', forwardedProto: 'gopher', appUrl: 'http://127.0.0.1:5001' }),
    ).toBe('http://127.0.0.1:5001/api/club_core/files/a?size=128')
    expect(sameOriginUrl(logo, { host: 'club.vereino.org', appUrl: 'ftp://x' })).toBe(
      'https://club.vereino.org/api/club_core/files/a?size=128',
    )
    expect(sameOriginUrl(logo, { host: 'club.vereino.org', forwardedProto: null, appUrl: null })).toBe(
      'https://club.vereino.org/api/club_core/files/a?size=128',
    )
  })
  it('leaves other URLs and unusable hosts alone', () => {
    expect(sameOriginUrl('https://cdn.example/x.png', { host: 'club.vereino.org' })).toBe('https://cdn.example/x.png')
    expect(sameOriginUrl('//evil.example/x', { host: 'club.vereino.org' })).toBe('//evil.example/x')
    expect(sameOriginUrl(logo, {})).toBe(logo)
    expect(sameOriginUrl(logo, { host: '  ' })).toBe(logo)
    expect(sameOriginUrl(logo, { host: 'evil.example/x' })).toBe(logo)
    expect(sameOriginUrl(logo, { host: 'user@evil.example' })).toBe(logo)
  })
})
