import { STATUS_BADGE_BASE_CLASS, STATUS_BADGE_TONE_CLASSES } from './layoutStyles'

interface ApiKeyStatusBadgeProps {
  revokedAt: string | null
}

export function ApiKeyStatusBadge({ revokedAt }: ApiKeyStatusBadgeProps) {
  const isRevoked = Boolean(revokedAt)
  return (
    <span
      className={`${STATUS_BADGE_BASE_CLASS} ${
        isRevoked ? STATUS_BADGE_TONE_CLASSES.danger : STATUS_BADGE_TONE_CLASSES.timer
      }`}
    >
      {isRevoked ? '폐기됨' : '활성'}
    </span>
  )
}
