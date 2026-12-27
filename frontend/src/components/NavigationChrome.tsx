import { useId, useState, type ReactNode } from 'react'
import { appMetadata } from 'virtual:app-metadata'
import {
  TRACKER_ROLE_LABEL,
  type MemberProfile,
  type TrackerDetail,
  type TrackerRole,
  type TrackerSummary,
} from '../types/tracker'
import { BottomSheetDialog } from './NativeDialog'
import { PrimaryNavIcon, type PrimaryView } from './PrimaryNavIcon'
import { TrackerCategoryBadge } from './TrackerCategoryBadge'
import { UnreadErrorBadge } from './UnreadErrorBadge'
import { UpdateNotificationDot } from './UpdateNotificationDot'
import {
  CONTROL_FOCUS_RING_CLASS,
  GHOST_BTN_CLASS,
  STATUS_BADGE_BASE_CLASS,
  STATUS_BADGE_TONE_CLASSES,
} from './layoutStyles'

export interface PrimaryNavItem {
  view: PrimaryView
  label: string
}

const ROLE_BADGE_CLASS: Record<TrackerRole, string> = {
  Owner: 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)] border-[var(--ft-accent)]/30',
  Editor: 'bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)] border-[var(--ft-timer-border)]',
  Viewer: 'bg-[var(--ft-bg-muted)] text-[var(--ft-text-secondary)] border-[var(--ft-border)]',
}

function SystemAdminBadge() {
  return (
    <span className="shrink-0 rounded-full border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-2 py-0.5 ft-text-xs font-medium text-[var(--ft-warn-text)]">
      시스템 관리자
    </span>
  )
}

interface MemberIdentityProps {
  member: MemberProfile
  showAdminBadge?: boolean
}

function MemberIdentity({ member, showAdminBadge = false }: MemberIdentityProps) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-[var(--ft-text-primary)]">
          {member.display_name}
        </p>
        <p className="truncate text-xs text-[var(--ft-text-muted)]">{member.email}</p>
      </div>
      {showAdminBadge && member.is_system_admin && <SystemAdminBadge />}
    </div>
  )
}

interface LogoutButtonProps {
  onLogout: () => void
}

function LogoutButton({ onLogout }: LogoutButtonProps) {
  return (
    <button
      type="button"
      onClick={onLogout}
      className="w-full rounded-xl border border-[var(--ft-border-strong)] px-3 py-2 text-xs font-medium text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-subtle)]"
    >
      로그아웃
    </button>
  )
}

interface TrackerListNavProps {
  trackers: TrackerSummary[]
  loadingTrackers: boolean
  selectedTrackerId: number | null
  onSelectTracker: (trackerId: number) => void
}

function TrackerListNav({
  trackers,
  loadingTrackers,
  selectedTrackerId,
  onSelectTracker,
}: TrackerListNavProps) {
  return (
    <nav aria-label="트래커 목록" className="mt-2">
      {trackers.length === 0 && !loadingTrackers && (
        <p className="px-2 py-3 text-xs text-[var(--ft-text-muted)]">
          접근 가능한 트래커가 없습니다.
        </p>
      )}
      {trackers.length > 0 && (
        <ul className="space-y-1">
          {trackers.map((tracker) => {
            const isActive = tracker.id === selectedTrackerId
            return (
              <li key={tracker.id}>
                <button
                  type="button"
                  aria-current={isActive ? 'true' : undefined}
                  onClick={() => onSelectTracker(tracker.id)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border-l-4 px-2.5 py-2 text-left text-xs font-semibold transition ${
                    isActive
                      ? 'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                      : 'border-transparent text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {isActive && (
                      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                    )}
                    <TrackerCategoryBadge category={tracker.category} />
                    <span className="truncate">{tracker.name}</span>
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 ft-text-2xs font-semibold ${ROLE_BADGE_CLASS[tracker.my_role]}`}
                  >
                    {TRACKER_ROLE_LABEL[tracker.my_role]}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </nav>
  )
}

interface NavigationShellProps {
  member: MemberProfile
  trackers: TrackerSummary[]
  loadingTrackers: boolean
  selectedTrackerId: number | null
  activeTracker: TrackerDetail | null
  effectiveView: PrimaryView
  trackerNavItems: ReadonlyArray<PrimaryNavItem>
  mobileNavItems: ReadonlyArray<PrimaryNavItem>
  onSelectTracker: (trackerId: number) => void
  onSelectView: (view: PrimaryView) => void
  onOpenCreateTracker: () => void
  onLogout: () => Promise<void>
  unacknowledgedErrorCount?: number
  hasAppUpdate?: boolean
  ageLabel?: string | null
  showAddNoticeAction?: boolean
  onOpenNotices?: () => void
  children: ReactNode
}

function ChevronDownIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-3.5 w-3.5 shrink-0 text-[var(--ft-text-muted)]"
    >
      <path d="M4.5 6.5L8 10l3.5-3.5" />
    </svg>
  )
}

function HelpCircleIcon({ className = 'h-4 w-4 shrink-0' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.25a2.5 2.5 0 0 1 4.86.83c0 1.67-2.36 2.17-2.36 3.67" />
      <path d="M12 17h.01" />
    </svg>
  )
}

/**
 * Responsive navigation chrome: desktop left sidebar + mobile top header
 * (Tracker switcher bottom sheet) + mobile bottom tab bar.
 */
export function NavigationShell({
  member,
  trackers,
  loadingTrackers,
  selectedTrackerId,
  activeTracker,
  effectiveView,
  trackerNavItems,
  mobileNavItems,
  onSelectTracker,
  onSelectView,
  onOpenCreateTracker,
  onLogout,
  unacknowledgedErrorCount = 0,
  hasAppUpdate = false,
  ageLabel = null,
  showAddNoticeAction = false,
  onOpenNotices,
  children,
}: NavigationShellProps) {
  const mobileTrackerSheetId = useId()
  const mobileTrackerSheetTitleId = useId()
  const [mobileTrackerSheetOpen, setMobileTrackerSheetOpen] = useState(false)

  const handleSelectTrackerFromChrome = (trackerId: number) => {
    setMobileTrackerSheetOpen(false)
    onSelectTracker(trackerId)
  }

  const openMobileTrackerSheet = () => {
    setMobileTrackerSheetOpen(true)
  }

  const renderMobileTrackerTrigger = (size: 'compact' | 'default') => {
    const sizeClass =
      size === 'compact'
        ? 'px-1.5 py-1 text-xs font-semibold'
        : 'px-1 py-1 text-base font-bold'
    return (
      <button
        type="button"
        data-testid="mobile-tracker-trigger"
        onClick={openMobileTrackerSheet}
        aria-controls={mobileTrackerSheetId}
        aria-expanded={mobileTrackerSheetOpen}
        className={`ft-touch-target inline-flex min-w-0 items-center gap-1.5 rounded-lg text-left text-[var(--ft-text-primary)] transition hover:bg-[var(--ft-bg-subtle)] ${CONTROL_FOCUS_RING_CLASS} ${sizeClass}`}
      >
        <span className="truncate">
          {activeTracker ? activeTracker.name : '트래커 선택'}
        </span>
        {activeTracker && size === 'default' && (
          <TrackerCategoryBadge category={activeTracker.category} />
        )}
        <ChevronDownIcon />
      </button>
    )
  }

  return (
    <>
      <a href="#main-content" className="visually-hidden skip-link">
        본문으로 건너뛰기
      </a>
      <header
        data-testid="mobile-header"
        className="ft-mobile-top-header sticky top-0 z-30 border-b border-[var(--ft-border)] bg-[var(--ft-bg-surface)]/95 backdrop-blur lg:hidden"
      >
        <div className="flex min-h-12 items-center justify-between gap-2 px-4 py-1.5">
          {effectiveView === 'app-settings' ? (
            <span className="truncate text-base font-bold text-[var(--ft-text-primary)]">
              앱 설정
            </span>
          ) : effectiveView === 'settings' ? (
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-base font-bold text-[var(--ft-text-primary)]">
                트래커 설정
              </span>
              {renderMobileTrackerTrigger('compact')}
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-2">
              {renderMobileTrackerTrigger('default')}
              {activeTracker && ageLabel && (
                <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[var(--ft-text-muted)]">
                  {ageLabel}
                </span>
              )}
            </div>
          )}

          {effectiveView === 'app-settings' && (
            <a href="/guide" className={GHOST_BTN_CLASS}>
              <HelpCircleIcon />
              <span>사용법</span>
            </a>
          )}

          {effectiveView === 'log' && activeTracker && (
            <div className="flex shrink-0 items-center gap-1.5">
              {activeTracker.my_role === 'Viewer' ? (
                <span className={`${STATUS_BADGE_BASE_CLASS} ${STATUS_BADGE_TONE_CLASSES.neutral}`}>
                  읽기 전용
                </span>
              ) : (
                showAddNoticeAction &&
                onOpenNotices && (
                  <button
                    type="button"
                    onClick={onOpenNotices}
                    className={GHOST_BTN_CLASS}
                  >
                    + 공지
                  </button>
                )
              )}
            </div>
          )}
        </div>
      </header>

      <BottomSheetDialog
        id={mobileTrackerSheetId}
        open={mobileTrackerSheetOpen}
        onClose={() => setMobileTrackerSheetOpen(false)}
        labelledBy={mobileTrackerSheetTitleId}
        lightDismiss
      >
        <div data-testid="mobile-tracker-sheet">
          <div className="flex items-center justify-between border-b border-[var(--ft-border)] pb-3">
            <h1 id={mobileTrackerSheetTitleId} className="text-base font-bold text-[var(--ft-text-primary)]">
              트래커 선택
            </h1>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileTrackerSheetOpen(false)
                  onOpenCreateTracker()
                }}
                className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent-soft)] px-2.5 py-1.5 ft-text-xs font-semibold text-[var(--ft-accent-text)] hover:opacity-90"
              >
                + 새 트래커
              </button>
              <button
                type="button"
                onClick={() => setMobileTrackerSheetOpen(false)}
                className="shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)]"
              >
                닫기
              </button>
            </div>
          </div>
          <div className="max-h-[60dvh] overflow-y-auto pt-2">
            <TrackerListNav
              trackers={trackers}
              loadingTrackers={loadingTrackers}
              selectedTrackerId={selectedTrackerId}
              onSelectTracker={handleSelectTrackerFromChrome}
            />
          </div>
        </div>
      </BottomSheetDialog>

      <div className="mx-auto max-w-[1160px] px-0 py-0 lg:grid lg:grid-cols-[240px_minmax(0,1fr)] lg:items-start lg:gap-6 lg:px-4 lg:py-6">
        <aside
          data-testid="desktop-sidebar"
          className="hidden rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-4 shadow-sm lg:sticky lg:top-6 lg:block"
        >
          <div className="flex items-center justify-between border-b border-[var(--ft-border)] pb-3">
            <span className="text-lg font-bold tracking-tight text-[var(--ft-text-primary)]">FamilyTime</span>
            {member.is_system_admin && <SystemAdminBadge />}
          </div>

          <div className="mt-3 rounded-xl bg-[var(--ft-bg-subtle)] px-3 py-2.5">
            <MemberIdentity member={member} />
          </div>

          <div className="mt-4 flex items-center justify-between px-1">
            <span className="ft-text-xs font-bold text-[var(--ft-text-muted)]">
              트래커
            </span>
            <button
              type="button"
              onClick={onOpenCreateTracker}
              className="rounded-lg bg-[var(--ft-accent-soft)] px-2 py-1 ft-text-xs font-semibold text-[var(--ft-accent-text)] hover:opacity-90"
            >
              + 새 트래커
            </button>
          </div>

          <TrackerListNav
            trackers={trackers}
            loadingTrackers={loadingTrackers}
            selectedTrackerId={selectedTrackerId}
            onSelectTracker={handleSelectTrackerFromChrome}
          />

          {trackerNavItems.length > 0 && (
            <nav aria-label="주 메뉴" className="mt-4 border-t border-[var(--ft-border)] pt-3">
              <p className="px-1 ft-text-xs font-bold text-[var(--ft-text-muted)]">
                주 메뉴
              </p>
              <ul className="mt-1.5 space-y-1">
                {trackerNavItems.map(({ view, label }) => {
                  const isActive = effectiveView === view
                  return (
                    <li key={view}>
                      <button
                        type="button"
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => onSelectView(view)}
                        className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition ${
                          isActive
                            ? 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                            : 'text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
                        }`}
                      >
                        <PrimaryNavIcon view={view} />
                        <span>{label}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </nav>
          )}

          <div className="mt-4 space-y-3 border-t border-[var(--ft-border)] pt-3">
            <div>
              <p className="px-1 ft-text-xs font-bold text-[var(--ft-text-muted)]">
                앱
              </p>
              <button
                type="button"
                aria-current={effectiveView === 'app-settings' ? 'page' : undefined}
                onClick={() => onSelectView('app-settings')}
                className={`mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold transition ${
                  effectiveView === 'app-settings'
                    ? 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                    : 'text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <PrimaryNavIcon view="app-settings" />
                  <span>앱 설정</span>
                  {hasAppUpdate && <UpdateNotificationDot />}
                  {member.is_system_admin && (
                    <UnreadErrorBadge count={unacknowledgedErrorCount} />
                  )}
                </span>
                <span className="ft-text-2xs tabular-nums text-[var(--ft-text-muted)]">
                  v{appMetadata.version}
                </span>
              </button>
              <a
                href="/guide"
                className={`mt-1 flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs font-semibold text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-muted)] ${CONTROL_FOCUS_RING_CLASS}`}
              >
                <HelpCircleIcon />
                <span>사용법 안내</span>
              </a>
            </div>

            <LogoutButton onLogout={() => void onLogout()} />
          </div>
        </aside>

        <main
          id="main-content"
          tabIndex={-1}
          data-testid="main-column"
          className="min-w-0 max-w-3xl space-y-4"
        >
          <div data-testid="tracker-content">
            {children}
          </div>
        </main>
      </div>

      {mobileNavItems.length > 0 && (
        <nav
          data-testid="mobile-bottom-nav"
          aria-label="모바일 주 메뉴"
          className="ft-mobile-bottom-nav fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[var(--ft-border)] bg-[var(--ft-bg-surface)]/95 px-1 pt-1.5 backdrop-blur lg:hidden"
        >
          {mobileNavItems.map(({ view, label }) => {
            const isActive = effectiveView === view
            const showUpdateDot = view === 'app-settings' && hasAppUpdate
            const showUnreadBadge = view === 'app-settings' && member.is_system_admin
            return (
              <button
                key={view}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectView(view)}
                className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center transition ${
                  isActive
                    ? 'text-[var(--ft-accent-text)]'
                    : 'text-[var(--ft-text-muted)] hover:text-[var(--ft-text-primary)]'
                }`}
              >
                <span
                  data-testid={isActive ? 'mobile-nav-active-pill' : undefined}
                  className={`relative inline-flex items-center justify-center rounded-full px-3 py-1 transition ${
                    isActive ? 'bg-[var(--ft-accent-soft)]' : ''
                  }`}
                >
                  <PrimaryNavIcon view={view} className="h-5 w-5" />
                  {showUpdateDot && (
                    <UpdateNotificationDot className="absolute right-1.5 top-0.5" />
                  )}
                  {showUnreadBadge && (
                    <UnreadErrorBadge
                      count={unacknowledgedErrorCount}
                      className="absolute -right-0.5 -top-0.5"
                    />
                  )}
                </span>
                <span className="max-w-full truncate ft-text-2xs font-semibold">{label}</span>
              </button>
            )
          })}
        </nav>
      )}
    </>
  )
}
