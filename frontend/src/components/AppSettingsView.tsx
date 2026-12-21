import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import {
  getSubtabPillClass,
  SETTINGS_VIEW_HEADING_WRAPPER_CLASS,
  SETTINGS_VIEW_SHELL_CLASS,
  SUBTAB_LIST_CLASS,
  SUBTAB_LIST_WRAPPER_CLASS,
} from './subtabStyles'
import { appMetadata } from 'virtual:app-metadata'
import type { AppUpdateSnapshot } from '../controllers/appUpdateController'
import {
  scrollElementIntoViewNearest,
  useHorizontalScrollFade,
} from '../hooks/useHorizontalScrollFade'
import type { OsScheme, ThemePreference } from '../hooks/useThemePreference'
import type { MemberProfile } from '../types/tracker'
import type { AppMetadata } from '../utils/appMetadata'
import { AdminApiKeysSection } from './AdminApiKeysSection'
import { AdminOAuthClientsSection } from './AdminOAuthClientsSection'
import { AdminOAuthConnectionsSection } from './AdminOAuthConnectionsSection'
import { AdminSystemLogsPanel } from './AdminSystemLogsPanel'
import { AdminWhitelistPanel } from './AdminWhitelistPanel'
import { AppSettingsAboutSection } from './AppSettingsAboutSection'
import { AppSettingsGeneralSection } from './AppSettingsGeneralSection'
import { UnreadErrorBadge } from './UnreadErrorBadge'
import { UpdateNotificationDot } from './UpdateNotificationDot'

export type AppSettingsSubTab = 'general' | 'family' | 'logs' | 'about'

const ALL_SUB_TABS: readonly { id: AppSettingsSubTab; label: string; adminOnly?: boolean }[] = [
  { id: 'general', label: '화면 · 계정' },
  { id: 'family', label: '가족 계정', adminOnly: true },
  { id: 'logs', label: '시스템 로그', adminOnly: true },
  { id: 'about', label: '앱 정보' },
]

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
  unacknowledgedErrorCount?: number
  onLogsAcknowledged?: () => void
  updateSnapshot?: AppUpdateSnapshot
  onCheckUpdate?: () => void | Promise<void>
  onApplyUpdate?: () => void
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
  unacknowledgedErrorCount = 0,
  onLogsAcknowledged,
  updateSnapshot,
  onCheckUpdate,
  onApplyUpdate,
}: AppSettingsViewProps) {
  const titleId = useId()
  const tabRefs = useRef<Partial<Record<AppSettingsSubTab, HTMLButtonElement | null>>>({})
  const visibleTabs = getVisibleAppSettingsSubTabs(member.is_system_admin)
  const [selectedSubTab, setSelectedSubTab] = useState<AppSettingsSubTab>(() =>
    resolveAppSettingsSubTab(initialSubTab, member.is_system_admin),
  )
  const activeSubTab = resolveAppSettingsSubTab(selectedSubTab, member.is_system_admin)
  const tablistRef = useHorizontalScrollFade(visibleTabs.length)

  useEffect(() => {
    scrollElementIntoViewNearest(tabRefs.current[activeSubTab])
  }, [activeSubTab])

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
      className={SETTINGS_VIEW_SHELL_CLASS}
    >
      <div className={SETTINGS_VIEW_HEADING_WRAPPER_CLASS}>
        <h2 id={titleId} className="text-lg font-semibold text-[var(--ft-text-primary)]">
          앱 설정
        </h2>
      </div>

      <div className={SUBTAB_LIST_WRAPPER_CLASS}>
        <div
          ref={tablistRef}
          role="tablist"
          aria-label="앱 설정 영역"
          className={`${SUBTAB_LIST_CLASS} mt-0 lg:mt-4`}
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
              className={getSubtabPillClass(isSelected)}
            >
              <span className="inline-flex items-center justify-center gap-1.5">
                <span>{tab.label}</span>
                {tab.id === 'logs' && member.is_system_admin && (
                  <UnreadErrorBadge count={unacknowledgedErrorCount} />
                )}
                {tab.id === 'about' && updateSnapshot?.updateAvailable && (
                  <UpdateNotificationDot />
                )}
              </span>
            </button>
          )
        })}
        </div>
      </div>

      <div
        id={`${titleId}-panel-${activeSubTab}`}
        role="tabpanel"
        aria-labelledby={`${titleId}-tab-${activeSubTab}`}
        className={`lg:mt-4 ${activeSubTab === 'family' || activeSubTab === 'logs' ? 'px-4 py-4 lg:p-0' : ''}`.trim()}
      >
        {activeSubTab === 'general' && (
          <AppSettingsGeneralSection
            idPrefix={titleId}
            member={member}
            themePreference={themePreference}
            osScheme={osScheme}
            onChangeTheme={onChangeTheme}
            largeTextMode={largeTextMode}
            onToggleLargeText={onToggleLargeText}
            onLogout={onLogout}
          />
        )}

        {activeSubTab === 'family' && member.is_system_admin && (
          <>
            <AdminWhitelistPanel />
            <AdminApiKeysSection />
            <AdminOAuthClientsSection />
            <AdminOAuthConnectionsSection />
          </>
        )}

        {activeSubTab === 'logs' && member.is_system_admin && (
          <AdminSystemLogsPanel onLogsAcknowledged={onLogsAcknowledged} />
        )}

        {activeSubTab === 'about' && (
          <AppSettingsAboutSection
            idPrefix={titleId}
            metadata={metadata}
            updateSnapshot={updateSnapshot}
            onCheckUpdate={onCheckUpdate}
            onApplyUpdate={onApplyUpdate}
          />
        )}
      </div>
    </section>
  )
}
