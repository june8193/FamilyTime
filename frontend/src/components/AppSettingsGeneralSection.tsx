import type { OsScheme, ThemePreference } from '../hooks/useThemePreference'
import type { MemberProfile } from '../types/tracker'
import {
  STATUS_BADGE_BASE_CLASS,
  STATUS_BADGE_TONE_CLASSES,
  TONAL_BTN_CLASS,
} from './layoutStyles'
import { MemberApiKeysSection } from './MemberApiKeysSection'
import { MemberOAuthConnectionsSection } from './MemberOAuthConnectionsSection'
import { SETTINGS_DIVIDER_STACK_CLASS, SETTINGS_SECTION_CARD_CLASS } from './subtabStyles'
import { ThemeToggle } from './ThemeToggle'

interface AppSettingsGeneralSectionProps {
  member: MemberProfile
  themePreference: ThemePreference
  osScheme: OsScheme
  onChangeTheme: (next: ThemePreference) => void
  onLogout: () => Promise<void>
}

export function AppSettingsGeneralSection({
  member,
  themePreference,
  osScheme,
  onChangeTheme,
  onLogout,
}: AppSettingsGeneralSectionProps) {
  return (
    <div className={SETTINGS_DIVIDER_STACK_CLASS}>
      <div className={SETTINGS_SECTION_CARD_CLASS}>
        <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">화면 표시</h3>
        <ThemeToggle preference={themePreference} osScheme={osScheme} onChange={onChangeTheme} />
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
            className={`${STATUS_BADGE_BASE_CLASS} ${
              member.is_system_admin
                ? STATUS_BADGE_TONE_CLASSES.warn
                : STATUS_BADGE_TONE_CLASSES.neutral
            }`}
          >
            {member.is_system_admin ? '시스템 관리자' : '가족 구성원'}
          </span>
        </div>
        <div className="mt-4 border-t border-[var(--ft-border)] pt-3">
          <button
            type="button"
            onClick={() => void onLogout()}
            className={`w-full ${TONAL_BTN_CLASS}`}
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
