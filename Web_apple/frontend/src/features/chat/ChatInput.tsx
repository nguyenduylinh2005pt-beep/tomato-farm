import { forwardRef, type KeyboardEvent } from 'react'
import { Send } from 'lucide-react'
import { Button } from '@/components/ui'

interface ChatInputProps {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  placeholder?: string
  disabled?: boolean
  sending?: boolean
  ariaLabel?: string
}

export const ChatInput = forwardRef<HTMLTextAreaElement, ChatInputProps>(function ChatInput(
  {
    value,
    onChange,
    onSend,
    placeholder = 'Nhập tin nhắn…',
    disabled = false,
    sending = false,
    ariaLabel = 'Nội dung tin nhắn',
  },
  ref,
) {
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      if (!disabled && !sending && value.trim()) {
        onSend()
      }
    }
  }

  return (
    <div className="flex items-end gap-2">
      <textarea
        ref={ref}
        rows={1}
        aria-label={ariaLabel}
        placeholder={placeholder}
        disabled={disabled}
        value={value}
        maxLength={4000}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        className="max-h-24 min-h-[40px] flex-1 resize-none rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:shadow-[var(--ring-focus)] disabled:opacity-60"
      />
      <Button
        type="button"
        size="icon"
        aria-label="Gửi tin nhắn"
        disabled={disabled || sending || !value.trim()}
        loading={sending}
        onClick={onSend}
      >
        {!sending && <Send className="h-4 w-4" />}
      </Button>
    </div>
  )
})
