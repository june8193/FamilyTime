import type { ReactNode } from 'react'
import { TRACKER_CATEGORY_LABEL, type TrackerCategory } from '../types/tracker'

const CATEGORY_BADGE_CLASS: Record<TrackerCategory, string> = {
  babycare: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  workout: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  diet: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  general: 'border-[var(--ft-border-strong)] bg-[var(--ft-bg-muted)] text-[var(--ft-text-secondary)]',
}

const CATEGORY_ICON_PATH: Record<TrackerCategory, ReactNode> = {
  babycare: (
    <>
      <circle cx="12" cy="12" r="7" />
      <path d="M9.5 11h.01" />
      <path d="M14.5 11h.01" />
      <path d="M9.5 14.5a3.5 3.5 0 0 0 5 0" />
    </>
  ),
  workout: (
    <>
      <path d="M6 7v10" />
      <path d="M18 7v10" />
      <path d="M3 9v6" />
      <path d="M21 9v6" />
      <path d="M6 12h12" />
    </>
  ),
  diet: (
    <>
      <path d="M4 12h16a8 8 0 0 1-16 0Z" />
      <path d="M8 20h8" />
      <path d="M7 7v2" />
      <path d="M12 6v3" />
      <path d="M17 7v2" />
    </>
  ),
  general: (
    <>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <path d="M8 10h8" />
      <path d="M8 14h5" />
    </>
  ),
}

interface TrackerCategoryBadgeProps {
  category: TrackerCategory
  className?: string
}

/**
 * Compact category icon + label badge for a Tracker (`육아`, `운동`, `식단/수면`, `일반`).
 */
export function TrackerCategoryBadge({ category, className = '' }: TrackerCategoryBadgeProps) {
  const safeCategory: TrackerCategory = category in TRACKER_CATEGORY_LABEL ? category : 'general'
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 ft-text-2xs font-semibold ${CATEGORY_BADGE_CLASS[safeCategory]} ${className}`.trim()}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-3 w-3 shrink-0"
        aria-hidden="true"
      >
        {CATEGORY_ICON_PATH[safeCategory]}
      </svg>
      <span>{TRACKER_CATEGORY_LABEL[safeCategory]}</span>
    </span>
  )
}
