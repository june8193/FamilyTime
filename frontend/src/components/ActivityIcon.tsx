interface ActivityIconProps {
  code: string
  className?: string
}

const CODE_EMOJI: Record<string, string> = {
  sleep: '🌙',
  breastfeeding: '🤱',
  formula: '🍼',
  baby_food: '🥣',
  medication: '💊',
  hospital: '🏥',
  bath: '🛁',
  memo: '📝',
}

export function DiaperIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4 6.5C4 5.67 4.67 5 5.5 5H18.5C19.33 5 20 5.67 20 6.5V9.5C20 10.1 19.65 10.6 19.1 10.8C17.4 11.4 16.5 13 16.5 15C16.5 16.7 15.2 19 12 19C8.8 19 7.5 16.7 7.5 15C7.5 13 6.6 11.4 4.9 10.8C4.35 10.6 4 10.1 4 9.5V6.5Z"
        fill="#ffffff"
        stroke="#0d9488"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M4 7.5H7.2M16.8 7.5H20"
        stroke="#0d9488"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M8.5 8.5H15.5"
        stroke="#5eead4"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function ActivityIcon({ code, className }: ActivityIconProps) {
  if (code === 'diaper') {
    return <DiaperIcon className={className ?? 'h-5 w-5'} />
  }
  return (
    <span className="inline-flex items-center justify-center leading-none" aria-hidden="true">
      {CODE_EMOJI[code] ?? '📌'}
    </span>
  )
}
