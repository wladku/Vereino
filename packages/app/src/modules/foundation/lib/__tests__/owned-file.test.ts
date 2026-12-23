import { describe, expect, it, jest } from '@jest/globals'
import { OwnedFileReadUnavailableError, readOwnedFile } from '../owned-file'

const scope = { tenantId: 't-1', organizationId: 'o-1' }
const ref = {
  attachmentId: 'a-1',
  expectedOwner: { entityId: 'people:person', recordId: 'p-1' },
  expectedAssignment: { type: 'people:person', id: 'p-1' },
  expectedPartitionCode: 'people_photos',
}

describe('readOwnedFile', () => {
  it('reads through readScopedForOwner, pinned to the owning record scope', async () => {
    const readScopedForOwner = jest
      .fn<(input: unknown) => Promise<{ buffer: Buffer }>>()
      .mockResolvedValue({ buffer: Buffer.from('x') })
    await expect(readOwnedFile({ readScopedForOwner }, scope, ref)).resolves.toEqual({ buffer: Buffer.from('x') })
    expect(readScopedForOwner).toHaveBeenCalledWith({ ...ref, tenantId: 't-1', organizationId: 'o-1' })
  })

  it('refuses when the installed service has no owner-scoped read', async () => {
    await expect(readOwnedFile({}, scope, ref)).rejects.toBeInstanceOf(OwnedFileReadUnavailableError)
    await expect(readOwnedFile({}, scope, ref)).rejects.toThrow('readScopedForOwner is not available')
  })
})
