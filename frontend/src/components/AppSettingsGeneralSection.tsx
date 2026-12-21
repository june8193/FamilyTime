import type { OsScheme, ThemePreference } from '../hooks/useThemePreference'
import type { MemberProfile } from '../types/tracker'
import { MemberApiKeysSection } from './MemberApiKeysSection'
import { MemberOAuthConnectionsSection } from './MemberOAuthConnectionsSection'
import { SETTINGS_DIVIDER_STACK_CLASS, SETTINGS_SECTION_CARD_CLASS } from './subtabStyles'
import { ThemeToggle } from './ThemeToggle'

interface AppSettingsGeneralSectionProps {
  idPrefix: string
  member: MemberProfile
  themePreference: ThemePreference
  osScheme: OsScheme
  onChangeTheme: (next: ThemePreference) => void
  largeTextMode: boolean
  onToggleLargeText: () => void
  onLogout: () => Promise<void>
}

export function AppSettingsGeneralSection({
  idPrefix,
  member,
  themePreference,
  osScheme,
  onChangeTheme,
  largeTextMode,
  onToggleLargeText,
  onLogout,
}: AppSettingsGeneralSectionProps) {
  const largeTextLabelId = `${idPrefix}-large-text-label`

  return (
    <div className={SETTINGS_DIVIDER_STACK_CLASS}>
      <div className={SETTINGS_SECTION_CARD_CLASS}>
        <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">화면 표시</h3>
        <ThemeToggle preference={themePreference} osScheme={osScheme} onChange={onChangeTheme} />

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--ft-border)] pt-4">
          <div>
            <p id={largeTextLabelId} className="text-sm font-medium text-[var(--ft-text-primary)]">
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
            aria-labelledby={largeTextLabelId}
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

      <div className={SETTINGS_SECTION_CARD_CLASS}>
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

      <MemberApiKeysSection />
      <MemberOAuthConnectionsSection />
    </div>
  )
}
