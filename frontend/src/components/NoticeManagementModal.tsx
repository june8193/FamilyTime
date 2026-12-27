import { useId } from 'react'
import type { TrackerLiveStore } from '../stores/trackerLiveStore'
import { BottomSheetActionHeader } from './BottomSheetActionHeader'
import { BottomSheetDialog } from './NativeDialog'
import { TrackerNoticesManager } from './TrackerNoticesManager'

interface NoticeManagementModalProps {
  open: boolean
  store: TrackerLiveStore
  onClose: () => void
}

export function NoticeManagementModal({
  open,
  store,
  onClose,
}: NoticeManagementModalProps) {
  const titleId = useId()

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      header={
        <BottomSheetActionHeader
          titleId={titleId}
          title="공지 관리"
          dismissLabel="닫기"
          onClose={onClose}
        />
      }
    >
      <TrackerNoticesManager store={store} showHeading={false} />
    </BottomSheetDialog>
  )
}
