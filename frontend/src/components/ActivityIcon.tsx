import type { ReactNode } from 'react'

interface ActivityIconProps {
  code: string
  className?: string
}

const ICON_PATHS: Record<string, ReactNode> = {
  sleep: (
    <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
  ),
  breastfeeding: (
    <path d="M12 20.5s-7.5-4.7-7.5-10A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 7.5 3.1c0 5.3-7.5 10-7.5 10Z" />
  ),
  formula: (
    <>
      <path d="M10 3.5h4" />
      <path d="M10.5 3.5v2.2L9 7.5v11.5a1.5 1.5 0 0 0 1.5 1.5h3a1.5 1.5 0 0 0 1.5-1.5V7.5l-1.5-1.8V3.5" />
      <path d="M9 11.5h3" />
      <path d="M9 15h2.5" />
    </>
  ),
  baby_food: (
    <>
      <path d="M4.5 12.5h15a7.5 7.5 0 0 1-15 0Z" />
      <path d="M9 20h6" />
      <path d="m14.5 4.5 3.5 3.5" />
      <path d="M15.5 8.5 12 12" />
    </>
  ),
  diaper: (
    <>
      <path d="M4.5 6.5A1.5 1.5 0 0 1 6 5h12a1.5 1.5 0 0 1 1.5 1.5v3c0 .6-.35 1.1-.9 1.3-1.7.6-2.6 2.2-2.6 4.2 0 1.7-1.3 4-4 4s-4-2.3-4-4c0-2-.9-3.6-2.6-4.2-.55-.2-.9-.7-.9-1.3v-3Z" />
      <path d="M4.5 8h3" />
      <path d="M16.5 8h3" />
      <path d="M9 8.5h6" />
    </>
  ),
  medication: (
    <>
      <path d="m14.5 5.5 4 4a4.24 4.24 0 0 1-6 6l-7-7a4.24 4.24 0 0 1 6-6l3 3Z" />
      <path d="m8.5 11.5 4-4" />
    </>
  ),
  hospital: (
    <>
      <path d="M14 4a2 2 0 0 0-4 0v9.17a3.5 3.5 0 1 0 4 0V4Z" />
      <path d="M12 15.5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" />
      <path d="M12 11v4.5" />
      <path d="M14 7h2" />
      <path d="M14 10h2" />
    </>
  ),
  bath: (
    <>
      <path d="M4 12h16v2.5a4.5 4.5 0 0 1-4.5 4.5h-7A4.5 4.5 0 0 1 4 14.5V12Z" />
      <path d="M6 12V6.5a2 2 0 0 1 4 0V7" />
      <path d="M7 19v2" />
      <path d="M17 19v2" />
    </>
  ),
  memo: (
    <>
      <path d="M14.5 4.5 19.5 9.5 9 20H4v-5L14.5 4.5Z" />
      <path d="m12.5 6.5 5 5" />
    </>
  ),
  strength: (
    <>
      <path d="M6.5 7v10" />
      <path d="M17.5 7v10" />
      <path d="M4 9.5v5" />
      <path d="M20 9.5v5" />
      <path d="M6.5 12h11" />
    </>
  ),
  cardio: (
    <>
      <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />
    </>
  ),
  mobility: (
    <>
      <circle cx="12" cy="5.5" r="2" />
      <path d="M6 12.5 12 9.5l6 3" />
      <path d="M12 9.5v6.5l-3.5 4" />
      <path d="m12 16 3.5 4" />
    </>
  ),
  benchmark: (
    <>
      <path d="M7 4.5h10v5a5 5 0 0 1-10 0v-5Z" />
      <path d="M7 6.5H4.5a1.5 1.5 0 0 0-1.5 1.5v1a3 3 0 0 0 3 3h1" />
      <path d="M17 6.5h2.5a1.5 1.5 0 0 1 1.5 1.5v1a3 3 0 0 1-3 3h-1" />
      <path d="M12 14.5v5" />
      <path d="M8.5 19.5h7" />
    </>
  ),
  meal: (
    <>
      <path d="M4 12.5h16a8 8 0 0 1-16 0Z" />
      <path d="M8 20h8" />
      <path d="M7 6.5v3" />
      <path d="M12 5.5v4" />
      <path d="M17 6.5v3" />
    </>
  ),
  snack: (
    <>
      <path d="M12 3.5c-2.5 0-4.5 2-4.5 4.5v1.5h9V8c0-2.5-2-4.5-4.5-4.5Z" />
      <path d="M6 9.5h12l-1.5 9.5h-9L6 9.5Z" />
      <path d="M9.5 13.5h5" />
    </>
  ),
  water: (
    <>
      <path d="M12 3.5s6 6.7 6 11a6 6 0 0 1-12 0c0-4.3 6-11 6-11Z" />
      <path d="M9.5 15.5a2.5 2.5 0 0 0 2.5 2.5" />
    </>
  ),
  alcohol: (
    <>
      <path d="M8 3.5h8l-1 6.5a3 3 0 0 1-6 0L8 3.5Z" />
      <path d="M12 13v7" />
      <path d="M8.5 20h7" />
    </>
  ),
}

const FALLBACK_ICON_PATH = (
  <>
    <path d="M12 4.5 14.1 9.4l5.4.5-4.1 3.5 1.3 5.2L12 15.8l-4.7 2.8 1.3-5.2-4.1-3.5 5.4-.5L12 4.5Z" />
  </>
)

export function ActivityIcon({ code, className = 'h-5 w-5' }: ActivityIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {ICON_PATHS[code] ?? FALLBACK_ICON_PATH}
    </svg>
  )
}
