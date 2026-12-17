export function formatSubjectAgeLabel(birthDate: string | null): string | null {
  if (!birthDate) return null

  if (typeof Temporal !== 'undefined') {
    try {
      const birth = Temporal.PlainDate.from(birthDate)
      const today = Temporal.Now.plainDateISO()
      const monthsDiff = birth.until(today, { largestUnit: 'month' })
      const totalMonths = monthsDiff.years * 12 + monthsDiff.months
      if (totalMonths >= 1) {
        return `생후 ${totalMonths}개월`
      }
      const daysDiff = birth.until(today, { largestUnit: 'day' })
      return `생후 ${Math.max(0, daysDiff.days)}일`
    } catch {
      return null
    }
  }

  const parsed = new Date(`${birthDate}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return null

  const today = new Date()
  const months =
    (today.getFullYear() - parsed.getFullYear()) * 12 + (today.getMonth() - parsed.getMonth())
  const adjustedMonths = today.getDate() < parsed.getDate() ? months - 1 : months
  if (adjustedMonths >= 1) {
    return `생후 ${adjustedMonths}개월`
  }

  const diffDays = Math.max(
    0,
    Math.floor((today.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24)),
  )
  return `생후 ${diffDays}일`
}
