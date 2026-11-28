export function TypingIndicator({ label = 'Đang trả lời…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 px-1 py-1 text-xs text-[var(--text-muted)]" aria-label={label}>
      <span className="flex items-center gap-1 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--text-muted)] [animation-delay:-0.3s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--text-muted)] [animation-delay:-0.15s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--text-muted)]" />
      </span>
    </div>
  )
}
