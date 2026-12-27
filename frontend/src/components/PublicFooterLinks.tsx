const PUBLIC_FOOTER_LINKS = [
  { href: '/guide', label: '사용법 안내' },
  { href: '/privacy', label: '개인정보처리방침' },
  { href: '/terms', label: '서비스 약관' },
] as const

interface PublicFooterLinksProps {
  className?: string
}

export function PublicFooterLinks({ className = '' }: PublicFooterLinksProps) {
  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 ${className}`.trim()}
    >
      {PUBLIC_FOOTER_LINKS.map((link, index) => (
        <span key={link.href} className="inline-flex items-center gap-x-3">
          {index > 0 && (
            <span aria-hidden="true" className="text-[var(--ft-border-strong)]">
              ·
            </span>
          )}
          <a href={link.href} className="transition hover:text-[var(--ft-text-primary)]">
            {link.label}
          </a>
        </span>
      ))}
    </div>
  )
}
