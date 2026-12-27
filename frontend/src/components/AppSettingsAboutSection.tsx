import { useState } from 'react'
import {
  formatUpdateAvailableMessage,
  type AppUpdateSnapshot,
} from '../controllers/appUpdateController'
import type { AppMetadata } from '../utils/appMetadata'
import {
  MUTED_BADGE_TONE_CLASS,
  PRIMARY_COMPACT_BTN_CLASS,
  STATUS_BADGE_BASE_CLASS,
  STATUS_BADGE_TONE_CLASSES,
  TONAL_BTN_CLASS,
} from './layoutStyles'
import { PublicFooterLinks } from './PublicFooterLinks'
import { SETTINGS_DIVIDER_STACK_CLASS, SETTINGS_SECTION_CARD_CLASS } from './subtabStyles'

const CHANGELOG_BADGE_CLASS: Record<string, string> = {
  Added: STATUS_BADGE_TONE_CLASSES.timer,
  Changed: STATUS_BADGE_TONE_CLASSES.warn,
  Fixed: STATUS_BADGE_TONE_CLASSES.accent,
}

interface AppSettingsAboutSectionProps {
  idPrefix: string
  metadata: AppMetadata
  updateSnapshot?: AppUpdateSnapshot
  onCheckUpdate?: () => void | Promise<void>
  onApplyUpdate?: () => void
}

interface UpdateStatusDisplay {
  badgeLabel: string
  badgeClassName: string
  message: string | null
}

function getUpdateStatusDisplay(
  snapshot: AppUpdateSnapshot | undefined,
  currentVersion: string,
): UpdateStatusDisplay {
  const status = snapshot?.status ?? 'idle'

  if (status === 'checking') {
    return {
      badgeLabel: '확인 중...',
      badgeClassName: MUTED_BADGE_TONE_CLASS,
      message: '새 버전이 있는지 확인하고 있습니다...',
    }
  }

  if (status === 'error') {
    return {
      badgeLabel: '확인 실패',
      badgeClassName: STATUS_BADGE_TONE_CLASSES.danger,
      message: '업데이트 확인에 실패했습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.',
    }
  }

  if (status === 'update-available' || snapshot?.updateAvailable) {
    const manifest = snapshot?.availableManifest
    const isNewVersion = Boolean(manifest && manifest.version !== currentVersion)
    return {
      badgeLabel: isNewVersion ? `v${manifest!.version} 가능` : '최신 빌드 있음',
      badgeClassName: STATUS_BADGE_TONE_CLASSES.accent,
      message: manifest
        ? formatUpdateAvailableMessage(currentVersion, manifest)
        : (snapshot?.bannerMessage ?? '최신 빌드가 준비되었습니다.'),
    }
  }

  return {
    badgeLabel: '최신 버전',
    badgeClassName: STATUS_BADGE_TONE_CLASSES.timer,
    message: status === 'up-to-date' ? '현재 최신 버전을 사용 중입니다.' : null,
  }
}

export function AppSettingsAboutSection({
  idPrefix,
  metadata,
  updateSnapshot,
  onCheckUpdate,
  onApplyUpdate,
}: AppSettingsAboutSectionProps) {
  const [expandedVersions, setExpandedVersions] = useState<Record<string, boolean>>(() => {
    const firstVersion = metadata.changelog[0]?.version
    return firstVersion ? { [firstVersion]: true } : {}
  })

  const statusDisplay = getUpdateStatusDisplay(updateSnapshot, metadata.version)
  const isChecking = updateSnapshot?.status === 'checking'
  const updateAvailable = Boolean(updateSnapshot?.updateAvailable)

  const toggleChangelogVersion = (version: string) => {
    setExpandedVersions((prev) => ({
      ...prev,
      [version]: !prev[version],
    }))
  }

  return (
    <div className={SETTINGS_DIVIDER_STACK_CLASS}>
      <div className={SETTINGS_SECTION_CARD_CLASS}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">버전 정보</h3>
          <span
            data-testid="app-update-status-badge"
            className={`${STATUS_BADGE_BASE_CLASS} tabular-nums ${statusDisplay.badgeClassName}`}
          >
            {statusDisplay.badgeLabel}
          </span>
        </div>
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
        {statusDisplay.message && (
          <p role="status" className="mt-3 text-xs text-[var(--ft-text-secondary)]">
            {statusDisplay.message}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isChecking}
            onClick={() => void onCheckUpdate?.()}
            className={TONAL_BTN_CLASS}
          >
            업데이트 확인
          </button>
          {updateAvailable && (
            <button
              type="button"
              onClick={() => onApplyUpdate?.()}
              className={PRIMARY_COMPACT_BTN_CLASS}
            >
              지금 업데이트
            </button>
          )}
        </div>
      </div>

      {metadata.changelog.length > 0 && (
        <div className={SETTINGS_SECTION_CARD_CLASS}>
          <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">변경 내역 (CHANGELOG)</h3>
          <div className="mt-3 space-y-2">
            {metadata.changelog.map((release) => {
              const isExpanded = Boolean(expandedVersions[release.version])
              const releasePanelId = `${idPrefix}-changelog-${release.version}`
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
                            className={`${STATUS_BADGE_BASE_CLASS} ${
                              CHANGELOG_BADGE_CLASS[item.category] ??
                              STATUS_BADGE_TONE_CLASSES.neutral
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

      <PublicFooterLinks className="border-t border-[var(--ft-border)] pt-3 text-xs text-[var(--ft-text-muted)]" />
    </div>
  )
}
