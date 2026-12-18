import { useId } from 'react'
import type { TrackerNoticeItem } from '../types/tracker'
import { BottomSheetDialog } from './NativeDialog'
import { TrackerNoticesManager } from './TrackerNoticesManager'

interface NoticeManagementModalProps {
  open: boolean
  trackerId: number
  notices: readonly TrackerNoticeItem[]
  onClose: () => void
  onNoticesChanged: () => void | Promise<void>
}

export function NoticeManagementModal({
  open,
  trackerId,
  notices,
  onClose,
  onNoticesChanged,
}: NoticeManagementModalProps) {
  const titleId = useId()

  return (
    <BottomSheetDialog open={open} onClose={onClose} labelledBy={titleId}>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--ft-border)] pb-3">
        <h1 id={titleId} className="min-w-0 text-base font-bold text-[var(--ft-text-primary)]">
          공지 관리
        </h1>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
        >
          닫기
        </button>
      </div>
      <div className="mt-4">
        <TrackerNoticesManager
          trackerId={trackerId}
          notices={notices}
          onNoticesChanged={onNoticesChanged}
          showHeading={false}
        />
      </div>
    </BottomSheetDialog>
  )
}
