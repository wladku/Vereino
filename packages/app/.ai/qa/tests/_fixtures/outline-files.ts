// The files of a training outline (training outline attachments spec; #1732): attach one through the multipart route
// with the outline's lock token, and read the outline's file list.
import { expect, type APIRequestContext } from '@playwright/test'
import { call } from './club'
import type { UploadFile } from './publication'

export const OUTLINE_LOCK_HEADER = 'x-om-ext-optimistic-lock-expected-updated-at'

export type OutlineFileView = {
  attachmentId: string
  kind: 'pdf' | 'photo'
  fileName: string
  size: number
  url: string
}

export async function attachOutlineFile(
  request: APIRequestContext,
  token: string,
  outlineId: string,
  lock: string,
  file: UploadFile,
) {
  const response = await request.fetch(`/api/training/outlines/${outlineId}/files`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, [OUTLINE_LOCK_HEADER]: lock },
    multipart: { file },
    timeout: 60_000,
  })
  const body = (await response.json().catch(() => null)) as {
    file?: OutlineFileView
    updatedAt?: string
    code?: string
  } | null
  return { status: response.status(), body }
}

export type OutlineWithFiles = { id: string; updatedAt: string; files: OutlineFileView[] }

export async function readOutlineFiles(
  request: APIRequestContext,
  token: string,
  outlineId: string,
): Promise<OutlineWithFiles> {
  const read = await call<OutlineWithFiles>(request, 'GET', `/api/training/outlines/${outlineId}`, token)
  expect(read.status, JSON.stringify(read.body)).toBe(200)
  return read.body as OutlineWithFiles
}

/** `POST /api/training/outlines/from-file` (#1733): a file-only outline holding `file`, with the optional fields. */
export async function createOutlineFromFile(
  request: APIRequestContext,
  token: string,
  file: UploadFile,
  fields: Record<string, string> = {},
) {
  const response = await request.fetch('/api/training/outlines/from-file', {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    multipart: { file, ...fields },
    timeout: 60_000,
  })
  const body = (await response.json().catch(() => null)) as {
    id?: string
    updatedAt?: string
    copyIds?: string[]
    file?: OutlineFileView
    code?: string
  } | null
  return { status: response.status(), body }
}
