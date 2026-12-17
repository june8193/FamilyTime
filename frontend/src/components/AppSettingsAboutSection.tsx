import { useState } from 'react'
import type { AppMetadata } from '../utils/appMetadata'

const CHANGELOG_BADGE_CLASS: Record<string, string> = {
  Added: 'border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)]',
  Changed: 'border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] text-[var(--ft-warn-text)]',
  Fixed: 'border-[var(--ft-accent)]/30 bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]',
}

interface AppSettingsAboutSectionProps {
  idPrefix: string
  metadata: AppMetadata
}

export function AppSettingsAboutSection({ idPrefix, metadata }: AppSettingsAboutSectionProps) {
  const [expandedVersions, setExpandedVersions] = useState<Record<string, boolean>>(() => {
    const firstVersion = metadata.changelog[0]?.version
    return firstVersion ? { [firstVersion]: true } : {}
  })

  const toggleChangelogVersion = (version: string) => {
    setExpandedVersions((prev) => ({
      ...prev,
      [version]: !prev[version],
    }))
  }

  return (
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
  )
}
