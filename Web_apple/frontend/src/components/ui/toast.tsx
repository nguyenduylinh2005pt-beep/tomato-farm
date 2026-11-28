import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export type ToastVariant = 'default' | 'success' | 'error' | 'info'

export interface ToastInput {
  title: string
  description?: string
  variant?: ToastVariant
  durationMs?: number
}

interface ToastItem extends ToastInput {
  id: string
}

interface ToastContextValue {
  toast: (input: ToastInput) => void
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])

  const dismiss = useCallback((id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const toast = useCallback(
    ({ durationMs = 4000, variant = 'default', ...rest }: ToastInput) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      setItems((prev) => [...prev, { id, variant, durationMs, ...rest }])
      window.setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== id))
      }, durationMs)
    },
    [],
  )

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      >
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onDismiss={() => dismiss(item.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const icon =
    item.variant === 'success' ? (
      <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--status-confirmed-text)]" />
    ) : item.variant === 'error' ? (
      <AlertCircle className="h-5 w-5 shrink-0 text-[var(--status-cancelled-text)]" />
    ) : (
      <Info className="h-5 w-5 shrink-0 text-[var(--color-primary)]" />
    )

  return (
    <div
      role="status"
      className={cn(
        'pointer-events-auto flex items-start gap-3 rounded-[var(--radius-md)] border bg-[var(--bg-surface)] p-3.5 text-[var(--text-primary)] shadow-[var(--shadow-lg)]',
        item.variant === 'success' && 'border-[var(--status-confirmed-border)]',
        item.variant === 'error' && 'border-[var(--status-cancelled-border)]',
        item.variant === 'info' && 'border-[var(--color-info-border)]',
        (!item.variant || item.variant === 'default') && 'border-[var(--border-default)]',
      )}
    >
      {icon}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-[var(--text-primary)]">{item.title}</p>
        {item.description && (
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{item.description}</p>
        )}
      </div>
      <button
        type="button"
        aria-label="Đóng thông báo"
        onClick={onDismiss}
        className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider')
  }
  return ctx
}
