import { type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef } from 'react'

export type TrackerViewTab = 'timeline' | 'stats'

interface TrackerViewTabsProps {
  activeTab: TrackerViewTab
  onTabChange: (tab: TrackerViewTab) => void
  timelineContent: ReactNode
  statsContent: ReactNode
}

const TAB_ITEMS: ReadonlyArray<{ key: TrackerViewTab; label: string }> = [
  { key: 'timeline', label: '타임라인' },
  { key: 'stats', label: '통계' },
]

export function TrackerViewTabs({
  activeTab,
  onTabChange,
  timelineContent,
  statsContent,
}: TrackerViewTabsProps) {
  const baseId = useId()
  const tabRefs = useRef<Record<TrackerViewTab, HTMLButtonElement | null>>({
    timeline: null,
    stats: null,
  })
  const panelRefs = useRef<Record<TrackerViewTab, HTMLDivElement | null>>({
    timeline: null,
    stats: null,
  })

  useLayoutEffect(() => {
    for (const { key } of TAB_ITEMS) {
      const panel = panelRefs.current[key]
      if (!panel) continue
      if (activeTab === key) {
        panel.removeAttribute('hidden')
      } else {
        panel.setAttribute('hidden', 'until-found')
      }
    }
  }, [activeTab])

  useEffect(() => {
    const cleanups = TAB_ITEMS.map(({ key }) => {
      const panel = panelRefs.current[key]
      if (!panel) return undefined
      const onBeforeMatch = () => onTabChange(key)
      panel.addEventListener('beforematch', onBeforeMatch)
      return () => panel.removeEventListener('beforematch', onBeforeMatch)
    })
    return () => {
      for (const cleanup of cleanups) cleanup?.()
    }
  }, [onTabChange])

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    let nextTab: TrackerViewTab | null = null
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      nextTab = activeTab === 'timeline' ? 'stats' : 'timeline'
    } else if (event.key === 'Home') {
      nextTab = 'timeline'
    } else if (event.key === 'End') {
      nextTab = 'stats'
    }
    if (!nextTab) return
    event.preventDefault()
    onTabChange(nextTab)
    tabRefs.current[nextTab]?.focus()
  }

  return (
    <>
      <div
        role="tablist"
        aria-label="트래커 보기 전환"
        className="flex gap-1.5 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-1.5 shadow-sm"
      >
        {TAB_ITEMS.map(({ key, label }) => {
          const isSelected = activeTab === key
          return (
            <button
              key={key}
              ref={(el) => {
                tabRefs.current[key] = el
              }}
              id={`${baseId}-${key}-tab`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => onTabChange(key)}
              onKeyDown={handleKeyDown}
              className={`ft-tab flex-1 rounded-xl px-3 py-2 text-xs font-bold transition ${
                isSelected
                  ? 'bg-[var(--ft-accent)] text-white'
                  : 'text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
              }`}
            >
              {label}
            </button>
          )
        })}
      </div>

      <div className="grid">
        {TAB_ITEMS.map(({ key }) => (
          <div
            key={key}
            ref={(el) => {
              panelRefs.current[key] = el
            }}
            role="tabpanel"
            aria-labelledby={`${baseId}-${key}-tab`}
            className="col-start-1 row-start-1 min-w-0"
          >
            <div>{key === 'timeline' ? timelineContent : statsContent}</div>
          </div>
        ))}
      </div>
    </>
  )
}
