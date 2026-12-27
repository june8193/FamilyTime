import {
  createContext,
  useCallback,
  useContext,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import { useEntryDraft } from '../hooks/useEntryDraft'
import type { EntryItem, EntryPrefillHints } from '../types/tracker'
import {
  serializeEntryDraftPayload,
  type ActivityTypeDescriptor,
  type EntryDraft,
  type EntryTimeOverrides,
  type NightSleepWindow,
  type SerializedEntryDraftPayload,
} from '../utils/activityCatalog'
import type { FieldPresetsController } from '../utils/presets'
import { ActivityIcon } from './ActivityIcon'
import { EntryFieldsSection } from './EntryFieldsSection'
import { BottomSheetDialog } from './NativeDialog'

export type CoreFieldOptionsUpdater = (fieldKey: string, options: string[]) => Promise<string | null>

/**
 * Shared tracker-shell configuration supplied to nested entry/timer sheets so shells
 * assemble night-sleep window, preset controller, and core-field option updater once.
 */
export interface EntryEditorShellConfig {
  nightSleepWindow?: NightSleepWindow
  resolveFieldPresets?: (activityTypeId: number) => FieldPresetsController | undefined
  resolveUpdateCoreFieldOptions?: (activityTypeId: number) => CoreFieldOptionsUpdater | undefined
}

const EntryEditorShellContext = createContext<EntryEditorShellConfig | null>(null)

export function EntryEditorShellProvider({
  value,
  children,
}: {
  value: EntryEditorShellConfig
  children: ReactNode
}) {
  return <EntryEditorShellContext value={value}>{children}</EntryEditorShellContext>
}

export interface EntryEditorSheetBodyContext {
  draft: EntryDraft
  effectiveTimes: EntryTimeOverrides
  readOnly: boolean
  patchDraft: (patch: Partial<EntryDraft>) => void
  onStartedAtChange: (val: string) => void
}

export interface EntryEditorSheetRunActionOptions {
  validateForm?: boolean
  confirmRestricted?: boolean
}

export interface EntryEditorSheetActionContext {
  submitting: boolean
  readOnly: boolean
  close: () => void
  runAction: (
    action: (payload: SerializedEntryDraftPayload) => Promise<string | null>,
    options?: EntryEditorSheetRunActionOptions,
  ) => Promise<void>
}

export interface EntryEditorSheetProps {
  title: string
  iconCode: string
  activityType: ActivityTypeDescriptor
  entry?: Pick<EntryItem, 'started_at' | 'ended_at' | 'memo' | 'details'> | null
  supportsTimer?: boolean
  isActiveTimer?: boolean
  includeActivityTypeId?: boolean
  prefill?: EntryPrefillHints
  fieldPresets?: FieldPresetsController
  nightSleepWindow?: NightSleepWindow
  readOnly?: boolean
  hadSavedEndedAt?: boolean
  allowClearEndedAt?: boolean
  allowCoreFieldOptionUpdates?: boolean
  defaultEndedAtToStartedAt?: boolean
  onClose: () => void
  onSubmit: (payload: SerializedEntryDraftPayload) => Promise<string | null>
  onUpdateCoreFieldOptions?: CoreFieldOptionsUpdater
  confirmRestrictedAction?: (details: Record<string, unknown>) => Promise<boolean>
  buildDetails?: (draft: EntryDraft) => Record<string, unknown>
  dismissLabel?: string
  submitLabel?: string
  beforeForm?: ReactNode
  renderBody?: (ctx: EntryEditorSheetBodyContext) => ReactNode
  renderFooter?: (ctx: EntryEditorSheetActionContext) => ReactNode
  afterForm?: ReactNode
  extraDialogs?: (ctx: { submitting: boolean }) => ReactNode
}

interface BuildEffectivePayloadOptions {
  activityType: ActivityTypeDescriptor
  draft: EntryDraft
  effectiveTimes: EntryTimeOverrides
  defaultEndedAtToStartedAt: boolean
  includeActivityTypeId: boolean
  buildDetails?: (draft: EntryDraft) => Record<string, unknown>
}

function buildEffectivePayload({
  activityType,
  draft,
  effectiveTimes,
  defaultEndedAtToStartedAt,
  includeActivityTypeId,
  buildDetails,
}: BuildEffectivePayloadOptions): SerializedEntryDraftPayload {
  const timeOverrides: EntryTimeOverrides = {
    startedAt: effectiveTimes.startedAt,
    endedAt:
      defaultEndedAtToStartedAt && activityType.supports_timer !== false
        ? (effectiveTimes.endedAt ?? effectiveTimes.startedAt)
        : effectiveTimes.endedAt,
  }
  const payload = serializeEntryDraftPayload(
    activityType,
    draft,
    includeActivityTypeId ? activityType.id : undefined,
    timeOverrides,
  )
  return buildDetails ? { ...payload, details: buildDetails(draft) } : payload
}

export interface BottomSheetActionHeaderProps {
  titleId: string
  title: string
  iconCode?: string
  dismissLabel: string
  onClose: () => void
  formId?: string
  submitLabel?: string
  submitting?: boolean
}

/**
 * Shared pinned bottom-sheet header with `[dismiss | title | submit]` layout.
 * Links the submit button to an external `<form id={formId}>` via the HTML5 `form` attribute.
 */
export function BottomSheetActionHeader({
  titleId,
  title,
  iconCode,
  dismissLabel,
  onClose,
  formId,
  submitLabel,
  submitting = false,
}: BottomSheetActionHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onClose}
        className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)]"
      >
        {dismissLabel}
      </button>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 text-[var(--ft-text-primary)]">
        {iconCode ? <ActivityIcon code={iconCode} className="h-4 w-4 shrink-0" /> : null}
        <h2 id={titleId} className="truncate text-base font-bold text-[var(--ft-text-primary)]">
          {title}
        </h2>
      </div>
      {formId && submitLabel ? (
        <button
          type="submit"
          form={formId}
          disabled={submitting}
          className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-bold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
        >
          {submitLabel}
        </button>
      ) : (
        <span aria-hidden="true" className="w-10 shrink-0" />
      )}
    </div>
  )
}

/**
 * Renders the footer slot.
 * Passing `runAction` across a JSX component boundary satisfies React Compiler's
 * `react(refs)` check without remounting footer buttons on each render.
 */
function EntryEditorFooter({
  renderFooter,
  submitting,
  readOnly,
  close,
  runAction,
}: EntryEditorSheetActionContext & {
  renderFooter: (ctx: EntryEditorSheetActionContext) => ReactNode
}) {
  const content = renderFooter({ submitting, readOnly, close, runAction })
  if (content == null || content === false) return null
  return <div className="border-t border-[var(--ft-border)] pt-3">{content}</div>
}

/**
 * Shared deep sheet module unifying draft lifecycle, `effectiveTimes` second-preserving
 * serialization, accessible form validation, submit/error handling, and header/footer
 * slots for Entry create/edit and Active Timer correction sheets.
 */
export function EntryEditorSheet({
  title,
  iconCode,
  activityType: activityTypeProp,
  entry,
  supportsTimer: supportsTimerProp,
  isActiveTimer = false,
  includeActivityTypeId = false,
  prefill,
  fieldPresets,
  nightSleepWindow,
  readOnly = false,
  hadSavedEndedAt = false,
  allowClearEndedAt = true,
  allowCoreFieldOptionUpdates = true,
  defaultEndedAtToStartedAt = false,
  onClose,
  onSubmit,
  onUpdateCoreFieldOptions,
  confirmRestrictedAction,
  buildDetails,
  dismissLabel,
  submitLabel,
  beforeForm,
  renderBody,
  renderFooter,
  afterForm,
  extraDialogs,
}: EntryEditorSheetProps) {
  const titleId = useId()
  const formId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const scrollBodyRef = useRef<HTMLDivElement | null>(null)
  const submittingRef = useRef(false)
  const shellConfig = useContext(EntryEditorShellContext)
  useAccessibleFormValidation(formRef)

  const supportsTimer = supportsTimerProp ?? activityTypeProp.supports_timer !== false
  const activityType = useMemo<ActivityTypeDescriptor>(
    () => ({
      ...activityTypeProp,
      supports_timer: supportsTimer,
    }),
    [activityTypeProp, supportsTimer],
  )
  const resolvedNightSleepWindow = nightSleepWindow ?? shellConfig?.nightSleepWindow
  const resolvedFieldPresets = readOnly
    ? undefined
    : (fieldPresets ??
      (activityType.id !== undefined
        ? shellConfig?.resolveFieldPresets?.(activityType.id)
        : undefined))
  const resolvedOnUpdateCoreFieldOptions =
    readOnly || !allowCoreFieldOptionUpdates
      ? undefined
      : (onUpdateCoreFieldOptions ??
        (activityType.id !== undefined
          ? shellConfig?.resolveUpdateCoreFieldOptions?.(activityType.id)
          : undefined))

  const { draft, patchDraft, handleStartedAtChange, effectiveTimes } = useEntryDraft({
    activityType,
    entry,
    isActiveTimer,
    prefill,
    nightSleepWindow: resolvedNightSleepWindow,
  })
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const runAction = useCallback(
    async (
      action: (payload: SerializedEntryDraftPayload) => Promise<string | null>,
      options?: EntryEditorSheetRunActionOptions,
    ) => {
      if (readOnly || submittingRef.current) return
      if (options?.validateForm && formRef.current && !formRef.current.reportValidity()) {
        return
      }
      const payload = buildEffectivePayload({
        activityType,
        draft,
        effectiveTimes,
        defaultEndedAtToStartedAt,
        includeActivityTypeId,
        buildDetails,
      })
      if (options?.confirmRestricted && confirmRestrictedAction) {
        const confirmed = await confirmRestrictedAction(payload.details)
        if (!confirmed || submittingRef.current) return
      }
      setError(null)
      submittingRef.current = true
      setSubmitting(true)
      try {
        const err = await action(payload)
        if (err) {
          setError(err)
          if (scrollBodyRef.current) {
            scrollBodyRef.current.scrollTop = 0
          }
          return
        }
        onClose()
      } finally {
        submittingRef.current = false
        setSubmitting(false)
      }
    },
    [
      readOnly,
      activityType,
      draft,
      effectiveTimes,
      defaultEndedAtToStartedAt,
      includeActivityTypeId,
      buildDetails,
      confirmRestrictedAction,
      onClose,
    ],
  )

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    await runAction(onSubmit, { confirmRestricted: true })
  }

  const resolvedDismissLabel = dismissLabel ?? (readOnly ? '닫기' : '취소')

  return (
    <BottomSheetDialog
      open={true}
      onClose={onClose}
      labelledBy={titleId}
      scrollBodyRef={scrollBodyRef}
      header={
        <BottomSheetActionHeader
          titleId={titleId}
          title={title}
          iconCode={iconCode}
          dismissLabel={resolvedDismissLabel}
          onClose={onClose}
          formId={!readOnly && submitLabel ? formId : undefined}
          submitLabel={!readOnly ? submitLabel : undefined}
          submitting={submitting}
        />
      }
    >
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--ft-danger-text)]"
        >
          {error}
        </p>
      )}

      {beforeForm}

      <form
        id={formId}
        ref={formRef}
        onSubmit={(e) => void handleSubmit(e)}
        className={beforeForm ? 'mt-4 space-y-4' : 'space-y-4'}
      >
        {renderBody ? (
          renderBody({
            draft,
            effectiveTimes,
            readOnly,
            patchDraft,
            onStartedAtChange: handleStartedAtChange,
          })
        ) : (
          <EntryFieldsSection
            activityType={activityType}
            supportsTimer={supportsTimer}
            draft={draft}
            durationTimes={effectiveTimes}
            prefill={prefill}
            nightSleepWindow={resolvedNightSleepWindow}
            readOnly={readOnly}
            hadSavedEndedAt={hadSavedEndedAt}
            allowClearEndedAt={allowClearEndedAt}
            presets={resolvedFieldPresets}
            onUpdateCoreFieldOptions={resolvedOnUpdateCoreFieldOptions}
            onChange={patchDraft}
            onStartedAtChange={handleStartedAtChange}
          />
        )}

        {renderFooter && (
          <EntryEditorFooter
            renderFooter={renderFooter}
            submitting={submitting}
            readOnly={readOnly}
            close={onClose}
            runAction={runAction}
          />
        )}
      </form>

      {afterForm}
      {extraDialogs?.({ submitting })}
    </BottomSheetDialog>
  )
}
