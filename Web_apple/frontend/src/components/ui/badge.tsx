import { cva, type VariantProps } from 'class-variance-authority'
import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border px-2.5 py-0.5 text-xs font-semibold leading-5 transition-colors',
  {
    variants: {
      variant: {
        default: 'border-[var(--border-default)] bg-[var(--bg-muted)] text-[var(--text-secondary)]',
        primary: 'border-transparent bg-[var(--color-primary-soft)] text-[var(--color-primary)]',
        accent: 'border-transparent bg-[var(--color-accent-soft)] text-[var(--color-accent)]',
        draft:
          'border-[var(--status-draft-border)] bg-[var(--status-draft-bg)] text-[var(--status-draft-text)]',
        confirmed:
          'border-[var(--status-confirmed-border)] bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-text)]',
        cancelled:
          'border-[var(--status-cancelled-border)] bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled-text)]',
        info: 'border-[var(--color-info-border)] bg-[var(--color-info-bg)] text-[var(--color-info-text)]',
        outline: 'border-[var(--border-strong)] bg-transparent text-[var(--text-primary)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
)

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>['variant']>

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
