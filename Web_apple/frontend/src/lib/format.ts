const VN_TIMEZONE = 'Asia/Ho_Chi_Minh'

const vndFormatter = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 0,
})

const kgFormatter = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
})

const dateTimeFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN_TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const dateFormatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: VN_TIMEZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

export function formatVnd(amount: number | null | undefined): string {
  const value = Number.isFinite(amount) ? Number(amount) : 0
  return `${vndFormatter.format(Math.round(value))}đ`
}

export function formatVndPerKg(amount: number | null | undefined): string {
  return `${formatVnd(amount)}/kg`
}

export function formatKg(weightKg: number | null | undefined): string {
  const value = Number.isFinite(weightKg) ? Number(weightKg) : 0
  return `${kgFormatter.format(value)} kg`
}

export function formatDateTime(iso: string | Date | null | undefined): string {
  if (!iso) return '—'
  const date = iso instanceof Date ? iso : new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return dateTimeFormatter.format(date)
}

export function formatDate(iso: string | Date | null | undefined): string {
  if (!iso) return '—'
  const date = iso instanceof Date ? iso : new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return dateFormatter.format(date)
}

export function formatGradeLabel(grade: string): string {
  return grade.replace(/_/g, ' ')
}
