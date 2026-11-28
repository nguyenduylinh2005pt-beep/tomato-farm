import type { ReactNode } from 'react'
import { Bot, RotateCcw, Store, User } from 'lucide-react'
import { Button } from '@/components/ui'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

interface MessageBubbleProps {
  sender: 'customer' | 'assistant' | 'manager'
  body: string
  createdAt?: string
  statusText?: string
  isError?: boolean
  onRetry?: () => void
  retryLabel?: string
  children?: ReactNode
}

export function MessageBubble({
  sender,
  body,
  createdAt,
  statusText,
  isError = false,
  onRetry,
  retryLabel = 'Thử lại',
  children,
}: MessageBubbleProps) {
  const isCustomer = sender === 'customer'

  const avatar = isCustomer ? (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] text-[var(--color-primary-fg)]">
      <User className="h-3.5 w-3.5" />
    </span>
  ) : sender === 'assistant' ? (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
      <Bot className="h-3.5 w-3.5" />
    </span>
  ) : (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
      <Store className="h-3.5 w-3.5" />
    </span>
  )

  return (
    <div className={cn('flex items-end gap-2', isCustomer ? 'flex-row-reverse' : 'flex-row')}>
      {avatar}
      <div className={cn('flex max-w-[82%] flex-col gap-1.5', isCustomer ? 'items-end' : 'items-start')}>
        <div
          className={cn(
            'px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words shadow-[var(--shadow-sm)]',
            isCustomer
              ? 'rounded-[var(--radius-md)] rounded-br-xs bg-[var(--color-primary)] text-[var(--color-primary-fg)]'
              : isError
                ? 'rounded-[var(--radius-md)] rounded-bl-xs border border-[var(--status-cancelled-border)] bg-[var(--status-cancelled-bg)] text-[var(--status-cancelled-text)]'
                : 'rounded-[var(--radius-md)] rounded-bl-xs border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]',
          )}
        >
          {body}
        </div>

        {children}

        <div className="flex items-center gap-2 px-1 text-[11px] text-[var(--text-muted)]">
          {createdAt && <span>{formatDateTime(createdAt)}</span>}
          {statusText && <span>· {statusText}</span>}
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry} className="h-6 px-2 text-[11px]">
              <RotateCcw className="h-3 w-3" />
              {retryLabel}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
