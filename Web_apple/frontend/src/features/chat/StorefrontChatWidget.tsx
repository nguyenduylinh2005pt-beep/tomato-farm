import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Bot, Headphones, MessageCircle, Store } from 'lucide-react'
import { Badge, Button, Input } from '@/components/ui'
import { ChatCardRenderer } from '@/features/chat/ChatCards'
import { ChatInput } from '@/features/chat/ChatInput'
import { ChatWindow } from '@/features/chat/ChatWindow'
import { MessageBubble } from '@/features/chat/MessageBubble'
import {
  clearSupportConversation,
  getOrCreateChatSessionId,
  loadAiMessages,
  loadSupportConversation,
  normalizeVnPhone,
  saveAiMessages,
  saveSupportConversation,
  type StoredAiMessage,
  type StoredSupportConversation,
} from '@/features/chat/session'
import { TypingIndicator } from '@/features/chat/TypingIndicator'
import { useCart } from '@/features/storefront/cart.context'
import { api, ApiError, type MessageRecord, type MessageStatus } from '@/lib/api'
import { cn } from '@/lib/utils'

type ChatTab = 'ai' | 'support'

interface FailedSupportMessage {
  localId: string
  body: string
  createdAt: string
}

const AI_CHIPS = ['Giá cà chua hôm nay', 'Còn hàng không?', 'Tra đơn của tôi']

const SUPPORT_STATUS_LABEL: Record<MessageStatus, string> = {
  sent: 'Đã gửi',
  read: 'Đã xem',
  replied: 'Đã trả lời',
}

export function StorefrontChatWidget() {
  const { isOpen: isCartOpen } = useCart()
  const [open, setOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<ChatTab>('ai')
  const [sessionId] = useState<string>(() => getOrCreateChatSessionId())
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden,
  )

  // AI Tab State
  const [aiMessages, setAiMessages] = useState<StoredAiMessage[]>(() => loadAiMessages())
  const [aiInput, setAiInput] = useState('')
  const [aiPending, setAiPending] = useState(false)

  // Support Tab State
  const [supportConv, setSupportConv] = useState<StoredSupportConversation | null>(() =>
    loadSupportConversation(),
  )
  const [phoneInput, setPhoneInput] = useState('')
  const [phoneError, setPhoneError] = useState<string | undefined>()
  const [creatingConv, setCreatingConv] = useState(false)
  const [supportMessages, setSupportMessages] = useState<MessageRecord[]>([])
  const [failedSupportMessages, setFailedSupportMessages] = useState<FailedSupportMessage[]>([])
  const [supportInput, setSupportInput] = useState('')
  const [supportSending, setSupportSending] = useState(false)
  const [supportResolved, setSupportResolved] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)

  const fabRef = useRef<HTMLButtonElement | null>(null)
  const aiInputRef = useRef<HTMLTextAreaElement | null>(null)
  const supportInputRef = useRef<HTMLTextAreaElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    saveAiMessages(aiMessages)
  }, [aiMessages])

  useEffect(() => {
    const onVisibilityChange = () => {
      setIsTabVisible(!document.hidden)
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [])

  // Focus management on open/close
  useEffect(() => {
    if (open) {
      wasOpenRef.current = true
      window.setTimeout(() => {
        if (activeTab === 'ai') {
          aiInputRef.current?.focus()
        } else if (supportConv) {
          supportInputRef.current?.focus()
        }
      }, 60)
    } else if (wasOpenRef.current) {
      wasOpenRef.current = false
      fabRef.current?.focus()
    }
  }, [open, activeTab, supportConv])

  const scrollToBottomIfNear = useCallback((force = false) => {
    const el = bodyRef.current
    if (!el) return
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    if (force || distanceFromBottom < 80) {
      window.requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight
      })
    }
  }, [])

  useEffect(() => {
    if (open) scrollToBottomIfNear(false)
  }, [aiMessages, supportMessages, failedSupportMessages, aiPending, open, activeTab, scrollToBottomIfNear])

  // Fetch support messages when open on Tab 2
  const fetchSupportMessages = useCallback(async () => {
    if (!supportConv) return
    try {
      const res = await api.getCustomerMessages(supportConv.id, sessionId)
      setSupportMessages(res.messages)
      setUnreadCount(0)
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        clearSupportConversation()
        setSupportConv(null)
        setSupportMessages([])
      }
    }
  }, [supportConv, sessionId])

  // Poll messages every 6s when open on support tab & browser tab visible
  useEffect(() => {
    if (!open || activeTab !== 'support' || !supportConv || !isTabVisible) return
    void fetchSupportMessages()
    const timer = window.setInterval(() => {
      void fetchSupportMessages()
    }, 6_000)
    return () => window.clearInterval(timer)
  }, [open, activeTab, supportConv, isTabVisible, fetchSupportMessages])

  // Poll unread count every 15s when closed or on AI tab & browser tab visible
  useEffect(() => {
    if (!supportConv || !isTabVisible) return
    if (open && activeTab === 'support') return

    const checkUnread = async () => {
      try {
        const res = await api.getCustomerUnreadCount(supportConv.id, sessionId)
        setUnreadCount(res.unread_count)
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) {
          clearSupportConversation()
          setSupportConv(null)
        }
      }
    }
    void checkUnread()
    const timer = window.setInterval(() => {
      void checkUnread()
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [open, activeTab, supportConv, sessionId, isTabVisible])

  const sendAiPrompt = async (promptText: string) => {
    const trimmed = promptText.trim()
    if (!trimmed || aiPending) return

    const userMsg: StoredAiMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
      createdAt: new Date().toISOString(),
    }
    setAiMessages((prev) => [...prev, userMsg])
    setAiInput('')
    setAiPending(true)
    scrollToBottomIfNear(true)

    try {
      const res = await api.chatCustomer({ session_id: sessionId, message: trimmed })
      const botText = res.text || res.answer || 'Mình chưa có câu trả lời phù hợp.'
      const botMsg: StoredAiMessage = {
        id: `a-${Date.now()}`,
        sender: 'assistant',
        text: botText,
        createdAt: new Date().toISOString(),
        cards: Array.isArray(res.cards) ? (res.cards as Array<Record<string, unknown>>) : [],
      }
      setAiMessages((prev) => [...prev, botMsg])
    } catch {
      const errMsg: StoredAiMessage = {
        id: `e-${Date.now()}`,
        sender: 'assistant',
        text: 'Không kết nối được trợ lý AI lúc này. Bạn vui lòng thử lại sau giây lát.',
        createdAt: new Date().toISOString(),
        isError: true,
        retryPrompt: trimmed,
      }
      setAiMessages((prev) => [...prev, errMsg])
    } finally {
      setAiPending(false)
    }
  }

  const handleHandoffToStaff = () => {
    const recent = aiMessages
      .filter((m) => !m.isError)
      .slice(-3)
      .map((m) => `${m.sender === 'user' ? 'Khách' : 'AI'}: ${m.text}`)
      .join(' | ')
    const summaryPrefix = recent
      ? `Chào cửa hàng, mình cần hỗ trợ thêm (tóm tắt trao đổi với AI: ${recent.slice(0, 240)}). `
      : 'Chào cửa hàng, mình cần nhân viên tư vấn thêm. '
    setSupportInput((prev) => prev || summaryPrefix)
    setActiveTab('support')
  }

  const handleStartConversation = async (e: FormEvent) => {
    e.preventDefault()
    if (creatingConv) return
    const normalized = normalizeVnPhone(phoneInput)
    if (!normalized) {
      setPhoneError('Vui lòng nhập số điện thoại 10 số hợp lệ tại Việt Nam.')
      return
    }
    setPhoneError(undefined)
    setCreatingConv(true)
    try {
      const created = await api.createCustomerConversation({
        session_id: sessionId,
        customer_phone: normalized,
      })
      const stored: StoredSupportConversation = {
        id: created.id,
        customerPhone: created.customer_phone,
      }
      saveSupportConversation(stored)
      setSupportConv(stored)
      setSupportResolved(false)
      setSupportMessages([])
    } catch (err) {
      setPhoneError(
        err instanceof ApiError ? err.detail : 'Không thể mở cuộc hội thoại lúc này.',
      )
    } finally {
      setCreatingConv(false)
    }
  }

  const sendSupportBody = async (bodyText: string, retryLocalId?: string) => {
    if (!supportConv || supportSending) return
    const trimmed = bodyText.trim()
    if (!trimmed) return

    setSupportSending(true)
    if (!retryLocalId) {
      setSupportInput('')
    }

    try {
      const sent = await api.sendCustomerMessage(supportConv.id, {
        session_id: sessionId,
        body: trimmed,
      })
      if (retryLocalId) {
        setFailedSupportMessages((prev) => prev.filter((item) => item.localId !== retryLocalId))
      }
      setSupportMessages((prev) => [...prev, sent])
      scrollToBottomIfNear(true)
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setSupportResolved(true)
        if (!retryLocalId) setSupportInput(trimmed)
      } else if (!retryLocalId) {
        setFailedSupportMessages((prev) => [
          ...prev,
          { localId: `fail-${Date.now()}`, body: trimmed, createdAt: new Date().toISOString() },
        ])
      }
    } finally {
      setSupportSending(false)
    }
  }

  const handleStartNewSupportConversation = () => {
    clearSupportConversation()
    setSupportConv(null)
    setSupportMessages([])
    setFailedSupportMessages([])
    setSupportResolved(false)
    setUnreadCount(0)
  }

  const showAiChips =
    !aiPending &&
    (aiMessages.length === 0 || aiMessages[aiMessages.length - 1]?.sender === 'assistant')

  return (
    <>
      {/* Hide FAB when Cart Drawer is open so it never covers Checkout button */}
      {!(isCartOpen && !open) && (
        <button
          ref={fabRef}
          type="button"
          aria-label={open ? 'Đóng cửa sổ chat' : `Mở trò chuyện (${unreadCount} tin chưa đọc)`}
          onClick={() => setOpen((v) => !v)}
          className="fixed bottom-4 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-primary)] text-[var(--color-primary-fg)] shadow-[var(--shadow-lg)] transition-transform duration-150 hover:scale-105 hover:bg-[var(--color-primary-hover)] focus-visible:outline-none focus-visible:shadow-[var(--ring-focus)] cursor-pointer"
        >
          <MessageCircle className="h-6 w-6" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--color-accent)] px-1 text-[11px] font-bold text-[var(--color-accent-fg)]">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>
      )}

      <ChatWindow
        open={open}
        onClose={() => setOpen(false)}
        bodyRef={bodyRef}
        ariaLabel="Trò chuyện với Tomato Farm"
        title={activeTab === 'ai' ? 'Trợ lý Tomato Farm' : 'Cửa hàng Tomato Farm'}
        subtitle={
          activeTab === 'ai'
            ? 'Trợ lý AI tự động'
            : 'Cửa hàng sẽ trả lời trong giờ làm việc'
        }
        avatar={
          activeTab === 'ai' ? (
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
              <Bot className="h-5 w-5" />
            </span>
          ) : (
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
              <Store className="h-5 w-5" />
            </span>
          )
        }
        tabs={
          <div role="tablist" className="grid grid-cols-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'ai'}
              onClick={() => setActiveTab('ai')}
              className={cn(
                'py-2.5 text-xs font-semibold transition-colors cursor-pointer border-b-2',
                activeTab === 'ai'
                  ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              )}
            >
              Trợ lý AI
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'support'}
              onClick={() => setActiveTab('support')}
              className={cn(
                'relative py-2.5 text-xs font-semibold transition-colors cursor-pointer border-b-2 inline-flex items-center justify-center gap-1.5',
                activeTab === 'support'
                  ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              )}
            >
              <span>Nhắn cho cửa hàng</span>
              {unreadCount > 0 && (
                <span
                  aria-label={`${unreadCount} tin chưa đọc`}
                  className="h-2 w-2 rounded-full bg-[var(--color-accent)]"
                />
              )}
            </button>
          </div>
        }
        footer={
          activeTab === 'ai' ? (
            <div className="space-y-2">
              <ChatInput
                ref={aiInputRef}
                value={aiInput}
                onChange={setAiInput}
                onSend={() => void sendAiPrompt(aiInput)}
                sending={aiPending}
                placeholder="Hỏi giá, tồn kho, đặt đơn…"
              />
              <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                <span>Trợ lý AI có thể sai, hãy kiểm tra lại với cửa hàng.</span>
                <button
                  type="button"
                  onClick={handleHandoffToStaff}
                  className="shrink-0 font-semibold text-[var(--color-primary)] hover:underline cursor-pointer"
                >
                  <Headphones className="mr-1 inline h-3 w-3" />
                  Gặp nhân viên
                </button>
              </div>
            </div>
          ) : supportConv && !supportResolved ? (
            <ChatInput
              ref={supportInputRef}
              value={supportInput}
              onChange={setSupportInput}
              onSend={() => void sendSupportBody(supportInput)}
              sending={supportSending}
              placeholder="Nhắn tin cho nhân viên…"
            />
          ) : null
        }
      >
        {activeTab === 'ai' ? (
          <div className="space-y-3" aria-live="polite">
            {aiMessages.length === 0 && (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-secondary)]">
                Xin chào! Mình là trợ lý AI của Tomato Farm. Bạn có thể hỏi giá cà chua, tồn kho hoặc
                nhờ tra cứu/đặt đơn nháp.
              </div>
            )}

            {aiMessages.map((msg) => (
              <MessageBubble
                key={msg.id}
                sender={msg.sender === 'user' ? 'customer' : 'assistant'}
                body={msg.text}
                createdAt={msg.createdAt}
                isError={msg.isError}
                onRetry={
                  msg.isError && msg.retryPrompt
                    ? () => void sendAiPrompt(msg.retryPrompt!)
                    : undefined
                }
              >
                {msg.cards?.map((card, idx) => (
                  <ChatCardRenderer key={`${msg.id}-card-${idx}`} card={card} />
                ))}
              </MessageBubble>
            ))}

            {aiPending && <TypingIndicator />}

            {showAiChips && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {AI_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void sendAiPrompt(chip)}
                    className="rounded-[var(--radius-full)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-primary)] hover:bg-[var(--color-primary-soft)] cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : !supportConv ? (
          <form onSubmit={handleStartConversation} className="space-y-4 py-2">
            <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Nhập số điện thoại để mở cuộc trò chuyện trực tiếp với nhân viên Tomato Farm. Cửa hàng
              sẽ trả lời trong giờ làm việc.
            </div>
            <Input
              label="Số điện thoại của bạn"
              placeholder="0901 234 567"
              required
              value={phoneInput}
              onChange={(e) => {
                setPhoneInput(e.target.value)
                if (phoneError) setPhoneError(undefined)
              }}
              error={phoneError}
            />
            <Button type="submit" className="w-full" loading={creatingConv}>
              Bắt đầu trò chuyện
            </Button>
          </form>
        ) : (
          <div className="space-y-3" aria-live="polite">
            <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-secondary)]">
              <span>Hội thoại #{supportConv.id} · {supportConv.customerPhone}</span>
              <Badge variant={supportResolved ? 'default' : 'confirmed'} className="text-[10px]">
                {supportResolved ? 'Đã đóng' : 'Đang mở'}
              </Badge>
            </div>

            {supportMessages.length === 0 && failedSupportMessages.length === 0 && (
              <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                Hãy gửi tin nhắn đầu tiên cho cửa hàng.
              </p>
            )}

            {supportMessages.map((msg) => (
              <MessageBubble
                key={msg.id}
                sender={msg.sender === 'customer' ? 'customer' : 'manager'}
                body={msg.body}
                createdAt={msg.created_at}
                statusText={
                  msg.sender === 'customer' ? SUPPORT_STATUS_LABEL[msg.status] : undefined
                }
              />
            ))}

            {failedSupportMessages.map((fail) => (
              <MessageBubble
                key={fail.localId}
                sender="customer"
                body={fail.body}
                createdAt={fail.createdAt}
                isError
                statusText="Gửi thất bại"
                retryLabel="Gửi lại"
                onRetry={() => void sendSupportBody(fail.body, fail.localId)}
              />
            ))}

            {supportResolved && (
              <div className="rounded-[var(--radius-md)] border border-[var(--status-draft-border)] bg-[var(--status-draft-bg)] p-3 text-xs text-[var(--status-draft-text)] space-y-2">
                <p>Cuộc hội thoại này đã được cửa hàng đóng (resolved).</p>
                <Button size="sm" variant="outline" onClick={handleStartNewSupportConversation}>
                  Mở cuộc hội thoại mới
                </Button>
              </div>
            )}
          </div>
        )}
      </ChatWindow>
    </>
  )
}
