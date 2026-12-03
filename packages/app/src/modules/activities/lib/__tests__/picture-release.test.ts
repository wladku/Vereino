// The retry of a picture's bytes release (#1052): which stored picture files the daily job releases again.
import { describe, expect, it } from '@jest/globals'
import { PICTURE_RELEASE_GRACE_MS, pictureIdsOf, unreleasedPictureFiles } from '../picture-release'

const NOW = new Date('2026-12-02T12:00:00Z')
const OLD = new Date(NOW.getTime() - PICTURE_RELEASE_GRACE_MS)
const FRESH = new Date(NOW.getTime() - PICTURE_RELEASE_GRACE_MS + 1)
const GONE_A = '00000000-0000-4000-8000-00000000000a'
const GONE_B = '00000000-0000-4000-8000-00000000000b'
const LIVE = '00000000-0000-4000-8000-0000000000cc'
const UPLOADING = '00000000-0000-4000-8000-0000000000dd'

describe('pictureIdsOf', () => {
  it('lists each uuid owner once and skips the others', () => {
    expect(
      pictureIdsOf([
        { attachmentId: 'a', recordId: GONE_A, createdAt: OLD },
        { attachmentId: 'b', recordId: GONE_A, createdAt: OLD },
        { attachmentId: 'c', recordId: 'not-a-picture', createdAt: OLD },
        { attachmentId: 'd', recordId: LIVE, createdAt: OLD },
      ]),
    ).toEqual([GONE_A, LIVE])
  })
})

describe('unreleasedPictureFiles', () => {
  it('releases the files of gone pictures once the grace period passed, in attachment order', () => {
    const files = unreleasedPictureFiles(
      [
        { attachmentId: 'att-b', recordId: GONE_B, createdAt: OLD },
        { attachmentId: 'att-live', recordId: LIVE, createdAt: OLD },
        { attachmentId: 'att-a', recordId: GONE_A, createdAt: new Date('2026-11-01T00:00:00Z') },
        { attachmentId: 'att-fresh', recordId: UPLOADING, createdAt: FRESH },
        { attachmentId: 'att-odd', recordId: 'not-a-picture', createdAt: OLD },
      ],
      new Set([LIVE]),
      NOW,
    )
    expect(files).toEqual([
      { id: GONE_A, attachmentId: 'att-a' },
      { id: GONE_B, attachmentId: 'att-b' },
    ])
  })

  it('finds nothing when every file still has its picture', () => {
    expect(
      unreleasedPictureFiles([{ attachmentId: 'a', recordId: LIVE, createdAt: OLD }], new Set([LIVE]), NOW),
    ).toEqual([])
    expect(unreleasedPictureFiles([], new Set(), NOW)).toEqual([])
  })
})
