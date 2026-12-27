import type { ReactNode } from 'react'

export function BrandMark() {
  return (
    <svg viewBox="0 0 36 36" className="ft-brand-icon" aria-hidden="true">
      <rect width="36" height="36" rx="10" fill="var(--ft-accent)" />
      <circle cx="18" cy="18" r="9.5" stroke="#FAF8F5" strokeWidth="2.4" fill="none" />
      <path
        d="M18 12.2v5.8l4 2.8"
        stroke="#FAF8F5"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}

interface InstallStepIllustrationProps {
  ariaLabel: string
  stepOneLabel: string
  stepOneIcon: ReactNode
  stepTwoLabel: string
  stepTwoIcon: ReactNode
}

function InstallStepIllustration({
  ariaLabel,
  stepOneLabel,
  stepOneIcon,
  stepTwoLabel,
  stepTwoIcon,
}: InstallStepIllustrationProps) {
  return (
    <svg viewBox="0 0 280 124" className="ft-os-svg" role="img" aria-label={ariaLabel}>
      <rect
        x="6"
        y="16"
        width="76"
        height="84"
        rx="12"
        fill="var(--ft-bg-surface)"
        stroke="var(--ft-border)"
        strokeWidth="1.2"
      />
      {stepOneIcon}
      <text x="44" y="84" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--ft-text-primary)">
        {stepOneLabel}
      </text>

      <path
        d="M88 58h10M94 54l4 4-4 4"
        stroke="var(--ft-text-muted)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

      <rect
        x="102"
        y="16"
        width="76"
        height="84"
        rx="12"
        fill="var(--ft-bg-surface)"
        stroke="var(--ft-border)"
        strokeWidth="1.2"
      />
      {stepTwoIcon}
      <text x="140" y="84" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--ft-text-primary)">
        {stepTwoLabel}
      </text>

      <path
        d="M184 58h10M190 54l4 4-4 4"
        stroke="var(--ft-text-muted)"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />

      <rect
        x="198"
        y="16"
        width="76"
        height="84"
        rx="12"
        fill="var(--ft-bg-surface)"
        stroke="var(--ft-border)"
        strokeWidth="1.2"
      />
      <rect x="220" y="30" width="32" height="32" rx="9" fill="var(--ft-accent)" />
      <circle cx="236" cy="46" r="8" stroke="#FAF8F5" strokeWidth="2" fill="none" />
      <path
        d="M236 41v5l3 2"
        stroke="#FAF8F5"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <text x="236" y="84" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--ft-text-primary)">
        ③ 완료!
      </text>
    </svg>
  )
}

export function IosInstallIllustration() {
  return (
    <InstallStepIllustration
      ariaLabel="iPhone Safari 홈 화면에 추가 순서 그림"
      stepOneLabel="① 공유"
      stepOneIcon={
        <>
          <rect
            x="30"
            y="38"
            width="28"
            height="24"
            rx="4"
            fill="none"
            stroke="var(--ft-accent)"
            strokeWidth="2.2"
          />
          <path
            d="M44 48V28M44 28l-6 6M44 28l6 6"
            stroke="var(--ft-accent)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </>
      }
      stepTwoLabel="② 홈 추가"
      stepTwoIcon={
        <>
          <rect x="126" y="32" width="28" height="28" rx="6" fill="var(--ft-accent-soft)" />
          <path d="M140 40v12M134 46h12" stroke="var(--ft-accent)" strokeWidth="2.4" strokeLinecap="round" />
        </>
      }
    />
  )
}

export function AndroidInstallIllustration() {
  return (
    <InstallStepIllustration
      ariaLabel="Android Chrome 앱 설치 순서 그림"
      stepOneLabel="① 메뉴 ⋮"
      stepOneIcon={
        <>
          <circle cx="44" cy="34" r="3" fill="var(--ft-accent)" />
          <circle cx="44" cy="46" r="3" fill="var(--ft-accent)" />
          <circle cx="44" cy="58" r="3" fill="var(--ft-accent)" />
        </>
      }
      stepTwoLabel="② 앱 설치"
      stepTwoIcon={
        <path
          d="M140 31v20M133 44l7 7 7-7M127 57h26"
          stroke="var(--ft-accent)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      }
    />
  )
}
