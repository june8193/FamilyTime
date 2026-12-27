import { useState } from 'react'
import {
  formatUpdateAvailableMessage,
  type AppUpdateSnapshot,
} from '../controllers/appUpdateController'
import type { AppMetadata } from '../utils/appMetadata'
import { SETTINGS_DIVIDER_STACK_CLASS, SETTINGS_SECTION_CARD_CLASS } from './subtabStyles'

const CHANGELOG_BADGE_CLASS: Record<string, string> = {
  Added: 'border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)]',
  Changed: 'border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] text-[var(--ft-warn-text)]',
  Fixed: 'border-[var(--ft-accent)]/30 bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]',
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
      badgeClassName:
        'border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] text-[var(--ft-text-secondary)]',
      message: '새 버전이 있는지 확인하고 있습니다...',
    }
  }

  if (status === 'error') {
    return {
      badgeLabel: '확인 실패',
      badgeClassName:
        'border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] text-[var(--ft-danger-text)]',
      message: '업데이트 확인에 실패했습니다. 네트워크 상태를 확인한 뒤 다시 시도해 주세요.',
    }
  }

  if (status === 'update-available' || snapshot?.updateAvailable) {
    const manifest = snapshot?.availableManifest
    const isNewVersion = Boolean(manifest && manifest.version !== currentVersion)
    return {
      badgeLabel: isNewVersion ? `v${manifest!.version} 가능` : '최신 빌드 있음',
      badgeClassName:
        'border-[var(--ft-accent)]/30 bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]',
      message: manifest
        ? formatUpdateAvailableMessage(currentVersion, manifest)
        : (snapshot?.bannerMessage ?? '최신 빌드가 준비되었습니다.'),
    }
  }

  return {
    badgeLabel: '최신 버전',
    badgeClassName:
      'border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)]',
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
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 ft-text-xs font-semibold tabular-nums ${statusDisplay.badgeClassName}`}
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
            className="rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-text-primary)] transition hover:bg-[var(--ft-bg-muted)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            업데이트 확인
          </button>
          {updateAvailable && (
            <button
              type="button"
              onClick={() => onApplyUpdate?.()}
              className="rounded-xl bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-bold text-white transition hover:opacity-90"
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

      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 border-t border-[var(--ft-border)] pt-3 text-xs text-[var(--ft-text-muted)]">
        <a href="/guide" className="transition hover:text-[var(--ft-text-primary)]">
          사용법 안내
        </a>
        <span aria-hidden="true" className="text-[var(--ft-border-strong)]">
          ·
        </span>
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
  )
}
