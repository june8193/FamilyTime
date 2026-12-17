import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { appMetadata } from 'virtual:app-metadata'
import type { OsScheme, ThemePreference } from '../hooks/useThemePreference'
import type { MemberProfile } from '../types/tracker'
import type { AppMetadata } from '../utils/appMetadata'
import { AdminWhitelistPanel } from './AdminWhitelistPanel'
import { ThemeToggle } from './ThemeToggle'

export type AppSettingsSubTab = 'general' | 'family' | 'about'

const ALL_SUB_TABS: readonly { id: AppSettingsSubTab; label: string; adminOnly?: boolean }[] = [
  { id: 'general', label: '화면 · 계정' },
  { id: 'family', label: '가족 계정', adminOnly: true },
  { id: 'about', label: '앱 정보' },
]

const CHANGELOG_BADGE_CLASS: Record<string, string> = {
  Added: 'border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)]',
  Changed: 'border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] text-[var(--ft-warn-text)]',
  Fixed: 'border-[var(--ft-accent)]/30 bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]',
}

function getVisibleAppSettingsSubTabs(isSystemAdmin: boolean) {
  return ALL_SUB_TABS.filter((tab) => !tab.adminOnly || isSystemAdmin)
}

function resolveAppSettingsSubTab(
  requested: AppSettingsSubTab | undefined,
  isSystemAdmin: boolean,
): AppSettingsSubTab {
  const visible = getVisibleAppSettingsSubTabs(isSystemAdmin)
  if (requested && visible.some((tab) => tab.id === requested)) {
    return requested
  }
  return 'general'
}

export interface AppSettingsViewProps {
  member: MemberProfile
  initialSubTab?: AppSettingsSubTab
  themePreference: ThemePreference
  osScheme: OsScheme
  onChangeTheme: (next: ThemePreference) => void
  largeTextMode: boolean
  onToggleLargeText: () => void
  onLogout: () => Promise<void>
  metadata?: AppMetadata
}

export function AppSettingsView({
  member,
  initialSubTab,
  themePreference,
  osScheme,
  onChangeTheme,
  largeTextMode,
  onToggleLargeText,
  onLogout,
  metadata = appMetadata,
}: AppSettingsViewProps) {
  const titleId = useId()
  const tabRefs = useRef<Partial<Record<AppSettingsSubTab, HTMLButtonElement | null>>>({})
  const visibleTabs = getVisibleAppSettingsSubTabs(member.is_system_admin)
  const [selectedSubTab, setSelectedSubTab] = useState<AppSettingsSubTab>(() =>
    resolveAppSettingsSubTab(initialSubTab, member.is_system_admin),
  )
  const [expandedVersions, setExpandedVersions] = useState<Record<string, boolean>>(() => {
    const firstVersion = metadata.changelog[0]?.version
    return firstVersion ? { [firstVersion]: true } : {}
  })
  const activeSubTab = resolveAppSettingsSubTab(selectedSubTab, member.is_system_admin)

  const toggleChangelogVersion = (version: string) => {
    setExpandedVersions((prev) => ({
      ...prev,
      [version]: !prev[version],
    }))
  }

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % visibleTabs.length
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + visibleTabs.length) % visibleTabs.length
    } else if (e.key === 'Home') {
      nextIndex = 0
    } else if (e.key === 'End') {
      nextIndex = visibleTabs.length - 1
    }
    if (nextIndex === null) return
    e.preventDefault()
    const nextTab = visibleTabs[nextIndex]
    setSelectedSubTab(nextTab.id)
    tabRefs.current[nextTab.id]?.focus()
  }

  return (
    <section
      data-testid="app-settings-view"
      aria-labelledby={titleId}
      data-version={metadata.version}
      className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-sm sm:p-6"
    >
      <div className="border-b border-[var(--ft-border)] pb-3">
        <h2 id={titleId} className="text-lg font-semibold text-[var(--ft-text-primary)]">
          앱 설정
        </h2>
      </div>

      <div
        role="tablist"
        aria-label="앱 설정 영역"
        className="mt-4 flex flex-nowrap gap-1 overflow-x-auto rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-1"
      >
        {visibleTabs.map((tab, idx) => {
          const isSelected = activeSubTab === tab.id
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el
              }}
              id={`${titleId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`${titleId}-panel-${tab.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setSelectedSubTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`relative flex-1 shrink-0 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                isSelected
                  ? "border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] text-[var(--ft-accent-text)] after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-[var(--ft-accent)] after:content-['']"
                  : 'border-transparent text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      <div
        id={`${titleId}-panel-${activeSubTab}`}
        role="tabpanel"
        aria-labelledby={`${titleId}-tab-${activeSubTab}`}
        className="mt-4"
      >
        {activeSubTab === 'general' && (
          <div className="space-y-5">
            <div className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-4">
              <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">화면 표시</h3>
              <ThemeToggle preference={themePreference} osScheme={osScheme} onChange={onChangeTheme} />

              <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--ft-border)] pt-4">
                <div>
                  <p id={`${titleId}-large-text-label`} className="text-sm font-medium text-[var(--ft-text-primary)]">
                    큰 글씨 모드
                  </p>
                  <p className="text-xs text-[var(--ft-text-muted)]">
                    기록 화면과 본문 텍스트를 더 크게 표시합니다.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={largeTextMode}
                  aria-labelledby={`${titleId}-large-text-label`}
                  onClick={onToggleLargeText}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                    largeTextMode
                      ? 'border-[var(--ft-accent)] bg-[var(--ft-accent)]'
                      : 'border-[var(--ft-border-strong)] bg-[var(--ft-bg-muted)]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                      largeTextMode ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-4">
              <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">내 계정</h3>
              <div className="mt-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--ft-text-primary)]">
                    {member.display_name}
                  </p>
                  <p className="truncate text-xs text-[var(--ft-text-muted)]">{member.email}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2.5 py-0.5 ft-text-xs font-medium ${
                    member.is_system_admin
                      ? 'border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] text-[var(--ft-warn-text)]'
                      : 'border-[var(--ft-border)] bg-[var(--ft-bg-surface)] text-[var(--ft-text-secondary)]'
                  }`}
                >
                  {member.is_system_admin ? '시스템 관리자' : '가족 구성원'}
                </span>
              </div>
              <div className="mt-4 border-t border-[var(--ft-border)] pt-3">
                <button
                  type="button"
                  onClick={() => void onLogout()}
                  className="w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs font-medium text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-muted)]"
                >
                  로그아웃
                </button>
              </div>
            </div>
          </div>
        )}

        {activeSubTab === 'family' && member.is_system_admin && <AdminWhitelistPanel />}

        {activeSubTab === 'about' && (
          <div className="space-y-5">
            <div className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-4">
              <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">버전 정보</h3>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[var(--ft-text-muted)]">현재 버전</dt>
                  <dd className="mt-0.5 font-semibold tabular-nums text-[var(--ft-text-primary)]">
                    {`v${metadata.version}`}
                  </dd>
                </div>
                {metadata.releaseDate && (
                  <div>
                    <dt className="text-[var(--ft-text-muted)]">릴리즈 날짜</dt>
                    <dd className="mt-0.5 font-semibold tabular-nums text-[var(--ft-text-primary)]">
                      {metadata.releaseDate}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {metadata.changelog.length > 0 && (
              <div className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-4">
                <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">변경 내역 (CHANGELOG)</h3>
                <div className="mt-3 space-y-2">
                  {metadata.changelog.map((release) => {
                    const isExpanded = Boolean(expandedVersions[release.version])
                    const releasePanelId = `${titleId}-changelog-${release.version}`
                    return (
                      <div
                        key={release.version}
                        className="rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)]"
                      >
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          aria-controls={releasePanelId}
                          onClick={() => toggleChangelogVersion(release.version)}
                          className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs font-semibold text-[var(--ft-text-primary)] transition hover:bg-[var(--ft-bg-muted)]"
                        >
                          <span className="tabular-nums">{`v${release.version}`}</span>
                          <span className="flex items-center gap-2 text-[var(--ft-text-muted)]">
                            {release.releaseDate && (
                              <span className="font-normal tabular-nums">{release.releaseDate}</span>
                            )}
                            <span aria-hidden="true">{isExpanded ? '▾' : '▸'}</span>
                          </span>
                        </button>
                        {isExpanded && (
                          <ul
                            id={releasePanelId}
                            className="space-y-2 border-t border-[var(--ft-border)] px-3 py-2.5 text-xs"
                          >
                            {release.items.map((item, itemIdx) => (
                              <li key={`${release.version}-${itemIdx}`} className="flex items-start gap-2">
                                <span
                                  className={`shrink-0 rounded-md border px-1.5 py-0.5 ft-text-2xs font-semibold ${
                                    CHANGELOG_BADGE_CLASS[item.category] ??
                                    'border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] text-[var(--ft-text-secondary)]'
                                  }`}
                                >
                                  {item.category}
                                </span>
                                <span className="leading-relaxed text-[var(--ft-text-secondary)]">
                                  {item.text}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center justify-center gap-4 border-t border-[var(--ft-border)] pt-3 text-xs text-[var(--ft-text-muted)]">
              <a href="/privacy" className="transition hover:text-[var(--ft-text-primary)]">
                개인정보처리방침
              </a>
              <span aria-hidden="true" className="text-[var(--ft-border-strong)]">
                ·
              </span>
              <a href="/terms" className="transition hover:text-[var(--ft-text-primary)]">
                서비스 약관
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
