import { Minus, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

interface QuantityStepperProps {
  value: number
  onChange: (next: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  label?: string
  className?: string
}

export function QuantityStepper({
  value,
  onChange,
  min = 0.5,
  max = 10000,
  step = 0.5,
  disabled = false,
  label = 'Số lượng (kg)',
  className,
}: QuantityStepperProps) {
  const clamp = (raw: number) => {
    const rounded = Math.round(raw / step) * step
    return Math.min(max, Math.max(min, rounded))
  }

  return (
    <div
      className={cn(
        'inline-flex items-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)]',
        disabled && 'opacity-50',
        className,
      )}
    >
      <button
        type="button"
        aria-label={`Giảm ${label}`}
        disabled={disabled || value <= min}
        onClick={() => onChange(clamp(value - step))}
        className="flex h-9 w-9 items-center justify-center rounded-l-[var(--radius-md)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-40 cursor-pointer"
      >
        <Minus className="h-4 w-4" />
      </button>
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value}
        onChange={(e) => {
          const parsed = Number.parseFloat(e.target.value)
          if (Number.isFinite(parsed)) {
            onChange(clamp(parsed))
          }
        }}
        className="h-9 w-16 border-x border-[var(--border-default)] bg-transparent text-center text-sm font-semibold text-[var(--text-primary)] focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button
        type="button"
        aria-label={`Tăng ${label}`}
        disabled={disabled || value >= max}
        onClick={() => onChange(clamp(value + step))}
        className="flex h-9 w-9 items-center justify-center rounded-r-[var(--radius-md)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] disabled:pointer-events-none disabled:opacity-40 cursor-pointer"
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  )
}
