import type { NoticeLevel, TrackerNoticeItem } from '../types/tracker'
import { readErrorDetail } from './api'

export const MAX_NOTICES_PER_TRACKER = 20
export const MAX_NOTICE_CONTENT_LENGTH = 300

export interface NoticeCreatePayload {
  content: string
  level: NoticeLevel
}

export interface NoticeUpdatePayload {
  content?: string
  level?: NoticeLevel
}

async function requestNoticeApi<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
    body?: unknown
    fallbackError: string
    networkError?: string
    parseResponse?: (res: Response) => Promise<T>
  },
): Promise<{ data: T | null; error: string | null }> {
  try {
    const res = await fetch(path, {
      method: options.method ?? 'GET',
      credentials: 'include',
      ...(options.body !== undefined
        ? {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(options.body),
          }
        : {}),
    })
    if (!res.ok) {
      return { data: null, error: await readErrorDetail(res, options.fallbackError) }
    }
    if (!options.parseResponse) {
      return { data: null, error: null }
    }
    return { data: await options.parseResponse(res), error: null }
  } catch {
    return { data: null, error: options.networkError ?? '네트워크 오류가 발생했습니다.' }
  }
}

async function parseNoticeArray(res: Response): Promise<TrackerNoticeItem[]> {
  const data: unknown = await res.json()
  return Array.isArray(data) ? (data as TrackerNoticeItem[]) : []
}

async function parseNoticeItem(res: Response): Promise<TrackerNoticeItem> {
  return (await res.json()) as TrackerNoticeItem
}

export async function fetchNoticesList(trackerId: number): Promise<{
  notices: TrackerNoticeItem[]
  error: string | null
}> {
  const { data, error } = await requestNoticeApi(`/api/trackers/${trackerId}/notices`, {
    fallbackError: '공지 목록을 불러오지 못했습니다.',
    networkError: '공지 목록을 불러오지 못했습니다.',
    parseResponse: parseNoticeArray,
  })
  return { notices: data ?? [], error }
}

export async function createNotice(
  trackerId: number,
  payload: NoticeCreatePayload,
): Promise<{ notice: TrackerNoticeItem | null; error: string | null }> {
  const { data, error } = await requestNoticeApi(`/api/trackers/${trackerId}/notices`, {
    method: 'POST',
    body: payload,
    fallbackError: '공지를 추가하지 못했습니다.',
    parseResponse: parseNoticeItem,
  })
  return { notice: data, error }
}

export async function updateNotice(
  trackerId: number,
  noticeId: number,
  payload: NoticeUpdatePayload,
): Promise<{ notice: TrackerNoticeItem | null; error: string | null }> {
  const { data, error } = await requestNoticeApi(`/api/trackers/${trackerId}/notices/${noticeId}`, {
    method: 'PATCH',
    body: payload,
    fallbackError: '공지를 수정하지 못했습니다.',
    parseResponse: parseNoticeItem,
  })
  return { notice: data, error }
}

export async function deleteNotice(trackerId: number, noticeId: number): Promise<string | null> {
  const { error } = await requestNoticeApi(`/api/trackers/${trackerId}/notices/${noticeId}`, {
    method: 'DELETE',
    fallbackError: '공지를 삭제하지 못했습니다.',
  })
  return error
}

export async function reorderNotices(
  trackerId: number,
  noticeIds: number[],
): Promise<{ notices: TrackerNoticeItem[] | null; error: string | null }> {
  const { data, error } = await requestNoticeApi(`/api/trackers/${trackerId}/notices/reorder`, {
    method: 'PUT',
    body: { notice_ids: noticeIds },
    fallbackError: '공지 순서를 변경하지 못했습니다.',
    parseResponse: parseNoticeArray,
  })
  return { notices: data, error }
}
