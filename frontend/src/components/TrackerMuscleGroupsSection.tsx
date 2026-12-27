import { useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import type { TrackerLiveStore } from '../stores/trackerLiveStore'
import type { WorkoutMuscleGroup } from '../types/tracker'
import { isActivityColorKey, type ActivityColorKey } from '../utils/activityColor'
import { ColorSwatchPicker } from './ColorSwatchPicker'
import {
  GHOST_ACCENT_BTN_CLASS,
  GHOST_BTN_CLASS,
  GHOST_DANGER_BTN_CLASS,
  PRIMARY_COMPACT_BTN_CLASS,
} from './layoutStyles'
import { SortableList } from './SortableList'

const MUSCLE_GROUP_SECTION_DESCRIPTION =
  '운동 부위를 추가·수정·순서 변경하고 아래 활동 유형에 부위를 지정할 수 있습니다. 부위를 삭제하면 연결된 활동은 미지정으로 전환됩니다.'

interface TrackerMuscleGroupsSectionProps {
  store: TrackerLiveStore
  canEdit: boolean
  onError: (msg: string | null) => void
}

export function TrackerMuscleGroupsSection({
  store,
  canEdit,
  onError,
}: TrackerMuscleGroupsSectionProps) {
  const idPrefix = useId()
  const headingId = `${idPrefix}-heading`
  const panelId = `${idPrefix}-panel`
  const createFormRef = useRef<HTMLFormElement>(null)
  const editFormRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(createFormRef)
  useAccessibleFormValidation(editFormRef)

  const { muscleGroups, loadingTrackerData } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
  )

  const [expanded, setExpanded] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState<ActivityColorKey | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editColor, setEditColor] = useState<ActivityColorKey | null>(null)
  const [busy, setBusy] = useState(false)

  const hasGroups = muscleGroups.length > 0

  const resetCreateForm = () => {
    setNewName('')
    setNewColor(null)
    setCreateOpen(false)
  }

  const startEdit = (group: WorkoutMuscleGroup) => {
    setCreateOpen(false)
    setEditingId(group.id)
    setEditName(group.name)
    setEditColor(isActivityColorKey(group.color) ? group.color : null)
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditName('')
    setEditColor(null)
  }

  const runBusy = async (
    action: () => Promise<string | null>,
    onSuccess?: () => void,
  ) => {
    onError(null)
    setBusy(true)
    try {
      const err = await action()
      if (err) {
        onError(err)
        return
      }
      onSuccess?.()
    } finally {
      setBusy(false)
    }
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    const wasEmpty = muscleGroups.length === 0
    await runBusy(
      () => store.createMuscleGroup({ name: newName.trim(), color: newColor }),
      () => {
        resetCreateForm()
        if (wasEmpty) {
          setExpanded(true)
        }
      },
    )
  }

  const handleSaveEdit = async (e: FormEvent, groupId: number) => {
    e.preventDefault()
    await runBusy(
      () => store.updateMuscleGroup(groupId, { name: editName.trim(), color: editColor }),
      cancelEdit,
    )
  }

  const handleDelete = async (group: WorkoutMuscleGroup) => {
    await runBusy(
      () => store.deleteMuscleGroup(group.id),
      () => {
        if (editingId === group.id) {
          cancelEdit()
        }
      },
    )
  }

  const handleReorder = async (nextGroups: WorkoutMuscleGroup[]) => {
    await runBusy(() => store.reorderMuscleGroups(nextGroups))
  }

  const createFormNode = createOpen && canEdit && (
    <form
      ref={createFormRef}
      onSubmit={(e) => void handleCreate(e)}
      className="space-y-3 rounded-xl bg-[var(--ft-bg-subtle)] p-3"
    >
      <div>
        <label
          htmlFor={`${idPrefix}-new-mg-name`}
          className="block text-xs font-medium text-[var(--ft-text-secondary)]"
        >
          부위 이름
        </label>
        <input
          id={`${idPrefix}-new-mg-name`}
          type="text"
          required
          maxLength={40}
          disabled={busy}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="예: 전완근, 종아리"
          className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs text-[var(--ft-text-primary)]"
        />
      </div>

      <ColorSwatchPicker
        legend="부위 색상"
        resetLabel="자동"
        value={newColor}
        disabled={busy}
        onChange={setNewColor}
      />

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={resetCreateForm}
          className={GHOST_BTN_CLASS}
        >
          취소
        </button>
        <button
          type="submit"
          disabled={busy}
          className={PRIMARY_COMPACT_BTN_CLASS}
        >
          부위 저장
        </button>
      </div>
    </form>
  )

  const addButtonNode = canEdit && (
    <button
      type="button"
      aria-expanded={createOpen}
      disabled={busy}
      onClick={() => {
        cancelEdit()
        setCreateOpen((prev) => !prev)
      }}
      className={`self-start ${PRIMARY_COMPACT_BTN_CLASS}`}
    >
      + 부위 추가
    </button>
  )

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      {hasGroups ? (
        <>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-[var(--ft-bg-subtle)] px-3 py-2.5">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <h3
                id={headingId}
                className="shrink-0 text-xs font-semibold text-[var(--ft-text-primary)]"
              >
                운동 부위 관리
              </h3>
              <span className="shrink-0 ft-text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums">
                {muscleGroups.length}개
              </span>
              <span className="min-w-0 truncate ft-text-xs text-[var(--ft-text-muted)]">
                {muscleGroups.map((g) => g.name).join(' · ')}
              </span>
            </div>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={expanded ? panelId : undefined}
              onClick={() => {
                if (expanded) {
                  cancelEdit()
                  resetCreateForm()
                }
                setExpanded((prev) => !prev)
              }}
              className={GHOST_ACCENT_BTN_CLASS}
            >
              {expanded ? '접기' : '부위 편집'}
            </button>
          </div>

          {expanded && (
            <div id={panelId} className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <p className="min-w-0 ft-text-xs text-[var(--ft-text-muted)] sm:flex-1">
                  {MUSCLE_GROUP_SECTION_DESCRIPTION}
                </p>
                {addButtonNode}
              </div>

              {createFormNode}

              <SortableList
                items={muscleGroups}
                getItemKey={(group) => group.id}
                getItemLabel={(group) => group.name}
                onReorder={(next) => void handleReorder(next)}
                disabled={!canEdit || busy || editingId !== null}
                aria-label="운동 부위 목록"
                renderItem={(group) => {
                  const isEditing = editingId === group.id
                  const colorKey = isActivityColorKey(group.color) ? group.color : 'slate'
                  if (isEditing) {
                    return (
                      <form
                        ref={editFormRef}
                        onSubmit={(e) => void handleSaveEdit(e, group.id)}
                        className="flex-1 space-y-2.5 py-0.5"
                      >
                        <div>
                          <label
                            htmlFor={`${idPrefix}-edit-mg-name-${group.id}`}
                            className="block text-xs font-medium text-[var(--ft-text-secondary)]"
                          >
                            부위 이름
                          </label>
                          <input
                            id={`${idPrefix}-edit-mg-name-${group.id}`}
                            type="text"
                            required
                            maxLength={40}
                            disabled={busy}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)]"
                          />
                        </div>
                        <ColorSwatchPicker
                          legend="부위 색상"
                          resetLabel="자동"
                          value={editColor}
                          disabled={busy}
                          onChange={setEditColor}
                        />
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={cancelEdit}
                            className={GHOST_BTN_CLASS}
                          >
                            취소
                          </button>
                          <button
                            type="submit"
                            disabled={busy}
                            className={PRIMARY_COMPACT_BTN_CLASS}
                          >
                            저장
                          </button>
                        </div>
                      </form>
                    )
                  }

                  return (
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          aria-hidden="true"
                          data-activity-color={colorKey}
                          className="inline-block h-3 w-3 shrink-0 rounded-full border border-[var(--ft-at-border)] bg-[var(--ft-at-bar)]"
                        />
                        <span className="truncate text-xs font-semibold text-[var(--ft-text-primary)]">
                          {group.name}
                        </span>
                      </div>
                      {canEdit && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => startEdit(group)}
                            className={GHOST_BTN_CLASS}
                          >
                            수정
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDelete(group)}
                            className={GHOST_DANGER_BTN_CLASS}
                          >
                            삭제
                          </button>
                        </div>
                      )}
                    </div>
                  )
                }}
              />
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 sm:flex-1">
              <h3 id={headingId} className="text-sm font-semibold text-[var(--ft-text-primary)]">
                운동 부위 관리
              </h3>
              <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">
                {MUSCLE_GROUP_SECTION_DESCRIPTION}
              </p>
            </div>
            {addButtonNode}
          </div>

          {createFormNode}

          {!loadingTrackerData && (
            <p className="rounded-xl bg-[var(--ft-bg-subtle)] px-4 py-4 text-center text-xs text-[var(--ft-text-muted)]">
              등록된 운동 부위가 없습니다.
            </p>
          )}
        </>
      )}
    </section>
  )
}
