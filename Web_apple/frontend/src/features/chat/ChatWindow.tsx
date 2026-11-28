import { useEffect, type ReactNode, type RefObject } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

interface ChatWindowProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle: string
  avatar: ReactNode
  tabs?: ReactNode
  children: ReactNode
  footer?: ReactNode
  ariaLabel?: string
  bodyRef?: RefObject<HTMLDivElement | null>
}

export function ChatWindow({
  open,
  onClose,
  title,
  subtitle,
  avatar,
  tabs,
  children,
  footer,
  ariaLabel = 'Cửa sổ trò chuyện',
  bodyRef,
}: ChatWindowProps) {
  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={ariaLabel}
      aria-hidden={!open}
      className={cn(
        'fixed inset-0 z-50 flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)] transition-all duration-200 origin-bottom-right sm:inset-auto sm:bottom-20 sm:right-4 sm:h-[560px] sm:w-[380px] sm:rounded-[var(--radius-lg)] sm:border sm:border-[var(--border-default)] sm:shadow-[var(--shadow-lg)] overflow-hidden',
        open
          ? 'pointer-events-auto scale-100 opacity-100'
          : 'pointer-events-none scale-95 opacity-0',
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {avatar}
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[var(--text-primary)]">{title}</p>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">{subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Đóng cửa sổ chat"
          onClick={onClose}
          className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {tabs}

      {/* Body */}
      <div ref={bodyRef} className="flex-1 overflow-y-auto px-3.5 py-3">
        {children}
      </div>

      {/* Footer */}
      {footer && (
        <div className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5">
          {footer}
        </div>
      )}
    </div>
  )
}
