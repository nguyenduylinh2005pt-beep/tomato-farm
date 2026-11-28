import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bot, Check, ExternalLink, Sparkles, X } from 'lucide-react'
import { Badge, Button, Skeleton, useToast } from '@/components/ui'
import { ChatInput } from '@/features/chat/ChatInput'
import { MessageBubble } from '@/features/chat/MessageBubble'
import { TypingIndicator } from '@/features/chat/TypingIndicator'
import { normalizeProposals } from '@/features/manager/assistant/proposals'
import { OrderDetailDrawer } from '@/features/manager/orders/OrderDetailDrawer'
import { OrderStatusBadge } from '@/features/manager/orders/OrderStatusBadge'
import { getProductMeta } from '@/features/storefront/products.config'
import { api, ApiError, type ActionProposal, type ChatCard } from '@/lib/api'
import { formatKg, formatVnd, formatVndPerKg } from '@/lib/format'
import { cn } from '@/lib/utils'

interface ProposalEntry {
  id: string
  proposal: ActionProposal
  state: 'pending' | 'done' | 'dismissed' | 'error'
  note?: string
}

interface ManagerAiMessage {
  id: string
  sender: 'customer' | 'assistant'
  text: string
  createdAt: string
  cards?: Array<Record<string, unknown>>
  proposals?: ProposalEntry[]
  isError?: boolean
  retryPrompt?: string
}

const MANAGER_SESSION_KEY = 'apple_manager_ai_session_id'
const MANAGER_AI_MSGS_KEY = 'apple_manager_ai_messages_v1'

function getOrCreateManagerSessionId(): string {
  const gen = () =>
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `mgr-${crypto.randomUUID()}`
      : `mgr-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`
  if (typeof window === 'undefined') return gen()
  try {
    const existing = window.localStorage.getItem(MANAGER_SESSION_KEY)
    if (existing && existing.length >= 20) return existing
    const fresh = gen()
    window.localStorage.setItem(MANAGER_SESSION_KEY, fresh)
    return fresh
  } catch {
    return gen()
  }
}

function loadManagerAiMessages(): ManagerAiMessage[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.sessionStorage.getItem(MANAGER_AI_MSGS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as ManagerAiMessage[]) : []
  } catch {
    return []
  }
}

function saveManagerAiMessages(msgs: ManagerAiMessage[]): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(MANAGER_AI_MSGS_KEY, JSON.stringify(msgs.slice(-40)))
  } catch {
    // Ignore storage errors.
  }
}

const QUICK_CHIPS = [
  { label: 'Báo cáo hôm nay', prompt: 'Báo cáo hôm nay', prefillOnly: false },
  { label: 'Đơn chờ xác nhận', prompt: 'Danh sách đơn chờ xác nhận', prefillOnly: false },
  { label: 'Tồn kho thấp', prompt: 'Kiểm tra các loại cà chua tồn kho thấp', prefillOnly: false },
  { label: 'Cập nhật giá...', prompt: 'Cập nhật giá Grade_1 lên ', prefillOnly: true },
]

export function ManagerAssistantDrawer({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const [sessionId] = useState<string>(() => getOrCreateManagerSessionId())
  const [messages, setMessages] = useState<ManagerAiMessage[]>(() => loadManagerAiMessages())
  const [input, setInput] = useState('')
  const [pending, setPending] = useState(false)
  const [inspectOrderId, setInspectOrderId] = useState<number | null>(null)

  const bodyRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLTextAreaElement | null>(null)
  const queryClient = useQueryClient()

  const inventoryQuery = useQuery({
    queryKey: ['inventory'],
    queryFn: api.getInventory,
    enabled: open,
  })
  const validGrades = new Set((inventoryQuery.data ?? []).map((i) => i.grade))

  useEffect(() => {
    saveManagerAiMessages(messages)
  }, [messages])

  useEffect(() => {
    if (!open) return
    window.setTimeout(() => inputRef.current?.focus(), 60)
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && inspectOrderId === null) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose, inspectOrderId])

  useEffect(() => {
    const el = bodyRef.current
    if (!el || !open) return
    window.requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight
    })
  }, [messages, pending, open])

  const sendPrompt = async (text: string) => {
    const trimmed = text.trim()
    if (!trimmed || pending) return

    const userMsg: ManagerAiMessage = {
      id: `mu-${Date.now()}`,
      sender: 'customer',
      text: trimmed,
      createdAt: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setPending(true)

    try {
      const res = await api.chatManager({ session_id: sessionId, message: trimmed })
      const botText = res.text || res.answer || 'Đã xử lý yêu cầu.'
      const nowStamp = Date.now()
      const proposals: ProposalEntry[] = normalizeProposals(
        res.action_proposals,
        res.action_proposal,
        validGrades,
      ).map((proposal, idx) => ({
        id: `prop-${nowStamp}-${idx}`,
        proposal,
        state: 'pending',
      }))

      const botMsg: ManagerAiMessage = {
        id: `ma-${nowStamp}`,
        sender: 'assistant',
        text: botText,
        createdAt: new Date().toISOString(),
        cards: Array.isArray(res.cards) ? (res.cards as Array<Record<string, unknown>>) : [],
        proposals,
      }
      setMessages((prev) => [...prev, botMsg])
    } catch {
      const errMsg: ManagerAiMessage = {
        id: `me-${Date.now()}`,
        sender: 'assistant',
        text: 'Không kết nối được trợ lý Manager lúc này. Vui lòng thử lại.',
        createdAt: new Date().toISOString(),
        isError: true,
        retryPrompt: trimmed,
      }
      setMessages((prev) => [...prev, errMsg])
    } finally {
      setPending(false)
    }
  }

  const updateProposalState = (
    msgId: string,
    propId: string,
    state: 'done' | 'dismissed' | 'error',
    note: string,
  ) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              proposals: m.proposals?.map((entry) =>
                entry.id === propId ? { ...entry, state, note } : entry,
              ),
            }
          : m,
      ),
    )
  }

  const invalidateRelated = async (proposal: ActionProposal) => {
    const tasks = [
      queryClient.invalidateQueries({ queryKey: ['manager-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['manager-recent-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['manager-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['manager-revenue'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
    ]
    if (proposal.type === 'confirm_order' || proposal.type === 'cancel_order') {
      tasks.push(queryClient.invalidateQueries({ queryKey: ['manager-order', proposal.order_id] }))
    } else if (proposal.type === 'update_price') {
      tasks.push(
        queryClient.invalidateQueries({
          queryKey: ['manager-price-history', proposal.grade],
        }),
      )
    }
    await Promise.all(tasks)
  }

  return (
    <>
      <div
        role="dialog"
        aria-modal="false"
        aria-label="Trợ lý Manager AI"
        aria-hidden={!open}
        className={cn(
          'fixed inset-0 z-50 flex transition-opacity duration-200',
          open ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0',
        )}
      >
        {open && (
          <div
            aria-hidden="true"
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
          />
        )}

        <aside
          className={cn(
            'relative z-10 ml-auto flex h-full w-full flex-col border-l border-[var(--border-default)] bg-[var(--bg-page)] text-[var(--text-primary)] shadow-[var(--shadow-lg)] transition-transform duration-200 sm:w-[420px]',
            open ? 'translate-x-0' : 'translate-x-full',
          )}
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
                <Bot className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-bold">Trợ lý Manager AI</p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Chỉ đề xuất thao tác · cần bạn xác nhận
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Đóng trợ lý Manager AI"
              onClick={onClose}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Messages */}
          <div ref={bodyRef} aria-live="polite" className="flex-1 overflow-y-auto space-y-3 p-4">
            {messages.length === 0 && (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                Xin chào Quản lý! Bạn có thể hỏi báo cáo, xem đơn chờ duyệt, hoặc ra lệnh đề xuất
                duyệt/hủy đơn và cập nhật giá. Mọi thay đổi đều chờ bạn bấm <strong>Xác nhận</strong>.
              </div>
            )}

            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                sender={msg.sender}
                body={msg.text}
                createdAt={msg.createdAt}
                isError={msg.isError}
                onRetry={
                  msg.isError && msg.retryPrompt
                    ? () => void sendPrompt(msg.retryPrompt!)
                    : undefined
                }
              >
                {msg.cards?.map((card, idx) => (
                  <ManagerCardItem
                    key={`${msg.id}-c-${idx}`}
                    card={card}
                    onInspectOrder={(id) => setInspectOrderId(id)}
                  />
                ))}

                {msg.proposals?.map((entry) => (
                  <ActionProposalCard
                    key={entry.id}
                    proposal={entry.proposal}
                    state={entry.state}
                    note={entry.note}
                    onComplete={(state, note) =>
                      updateProposalState(msg.id, entry.id, state, note)
                    }
                    onSuccessInvalidate={() => invalidateRelated(entry.proposal)}
                  />
                ))}
              </MessageBubble>
            ))}

            {pending && <TypingIndicator />}
          </div>

          {/* Footer: Quick Chips + Input */}
          <div className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] p-3 space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    if (chip.prefillOnly) {
                      setInput(chip.prompt)
                      inputRef.current?.focus()
                    } else {
                      void sendPrompt(chip.prompt)
                    }
                  }}
                  className="rounded-[var(--radius-full)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--color-primary)] hover:bg-[var(--color-primary-soft)] cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="mr-1 inline h-3 w-3 text-[var(--color-primary)]" />
                  {chip.label}
                </button>
              ))}
            </div>

            <ChatInput
              ref={inputRef}
              value={input}
              onChange={setInput}
              onSend={() => void sendPrompt(input)}
              sending={pending}
              placeholder="Ví dụ: Duyệt đơn số 1…"
            />
          </div>
        </aside>
      </div>

      <OrderDetailDrawer
        orderId={inspectOrderId}
        onClose={() => setInspectOrderId(null)}
      />
    </>
  )
}

function ManagerCardItem({
  card,
  onInspectOrder,
}: {
  card: Record<string, unknown>
  onInspectOrder: (orderId: number) => void
}) {
  if (!('type' in card) || !('data' in card) || !card.data || typeof card.data !== 'object') {
    return null
  }
  if (card.type === 'product') {
    const data = card.data as Extract<ChatCard, { type: 'product' }>['data']
    return (
      <div className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs">
        <p className="font-bold">{getProductMeta(data.grade).displayName}</p>
        <p className="text-[var(--text-secondary)]">
          Tồn: {formatKg(data.stock_kg)} · Giá:{' '}
          {data.price_per_kg > 0 ? formatVndPerKg(data.price_per_kg) : 'Chưa cấu hình'}
        </p>
      </div>
    )
  }
  if (card.type === 'order') {
    const data = card.data as Extract<ChatCard, { type: 'order' }>['data']
    return (
      <div className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="font-bold">Đơn #{data.order_id}</span>
          <OrderStatusBadge status={String(data.status)} />
        </div>
        <button
          type="button"
          onClick={() => onInspectOrder(data.order_id)}
          className="inline-flex items-center gap-1 font-semibold text-[var(--color-primary)] hover:underline cursor-pointer"
        >
          Xem chi tiết
          <ExternalLink className="h-3 w-3" />
        </button>
      </div>
    )
  }
  return null
}

function ActionProposalCard({
  proposal,
  state,
  note,
  onComplete,
  onSuccessInvalidate,
}: {
  proposal: ActionProposal
  state: 'pending' | 'done' | 'dismissed' | 'error'
  note?: string
  onComplete: (state: 'done' | 'dismissed' | 'error', note: string) => void
  onSuccessInvalidate: () => Promise<void>
}) {
  const [executing, setExecuting] = useState(false)
  const { toast } = useToast()
  const isOrderAction = proposal.type === 'confirm_order' || proposal.type === 'cancel_order'

  const orderQuery = useQuery({
    queryKey: ['manager-order', isOrderAction ? proposal.order_id : null],
    queryFn: () => api.getManagerOrder((proposal as { order_id: number }).order_id),
    enabled: isOrderAction && state === 'pending',
  })

  const inventoryQuery = useQuery({
    queryKey: ['inventory'],
    queryFn: api.getInventory,
    enabled: proposal.type === 'update_price' && state === 'pending',
  })

  if (state !== 'pending') {
    return (
      <div className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs">
        <Badge
          variant={state === 'done' ? 'confirmed' : state === 'error' ? 'cancelled' : 'default'}
        >
          {state === 'done'
            ? 'Đã thực hiện'
            : state === 'dismissed'
              ? 'Đã bỏ qua'
              : 'Chưa thực hiện'}
        </Badge>
        {note && <p className="mt-1.5 text-[var(--text-secondary)]">{note}</p>}
      </div>
    )
  }

  let invalidReason: string | null = null
  if (isOrderAction && orderQuery.data) {
    if (proposal.type === 'confirm_order' && orderQuery.data.status !== 'draft') {
      invalidReason = `Đơn hiện đang ở trạng thái ${orderQuery.data.status}, không thể xác nhận lại.`
    }
    if (proposal.type === 'cancel_order' && orderQuery.data.status === 'cancelled') {
      invalidReason = 'Đơn này đã được hủy trước đó.'
    }
  }

  const handleConfirm = async () => {
    if (executing || invalidReason) return
    setExecuting(true)
    try {
      if (proposal.type === 'confirm_order') {
        const res = await api.confirmOrder(proposal.order_id)
        await onSuccessInvalidate()
        const msg = res.already_done ? 'Đơn đã xác nhận trước đó.' : res.message
        onComplete('done', msg)
        toast({ title: `Đơn #${proposal.order_id}`, description: msg, variant: 'success' })
      } else if (proposal.type === 'cancel_order') {
        const res = await api.cancelOrder(proposal.order_id)
        await onSuccessInvalidate()
        const msg = res.already_done ? 'Đơn đã hủy trước đó.' : res.message
        onComplete('done', msg)
        toast({ title: `Đơn #${proposal.order_id}`, description: msg, variant: 'success' })
      } else if (proposal.type === 'update_price') {
        const res = await api.updateGradePrice(proposal.grade, proposal.new_price)
        await onSuccessInvalidate()
        const msg = `Đã đổi giá ${getProductMeta(res.grade).displayName} thành ${formatVndPerKg(res.price_per_kg)}`
        onComplete('done', msg)
        toast({ title: 'Đã cập nhật giá', description: msg, variant: 'success' })
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : 'Không thể thực thi thao tác.'
      onComplete('error', `Lỗi: ${msg}`)
      toast({ title: 'Thao tác thất bại', description: msg, variant: 'error' })
    } finally {
      setExecuting(false)
    }
  }

  return (
    <div className="w-full rounded-[var(--radius-md)] border border-[var(--status-draft-border)] bg-[var(--bg-surface)] p-3.5 text-xs shadow-[var(--shadow-sm)] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-[var(--text-primary)]">Đề xuất thao tác</span>
        <Badge variant="draft">Chờ xác nhận</Badge>
      </div>

      {proposal.type === 'update_price' ? (
        <div className="space-y-1 text-[var(--text-secondary)]">
          <p>
            Loại cà chua: <strong>{getProductMeta(proposal.grade).displayName}</strong>
          </p>
          <p className="font-semibold text-[var(--text-primary)]">
            Giá:{' '}
            {formatVnd(
              inventoryQuery.data?.find((i) => i.grade === proposal.grade)?.price_per_kg ?? 0,
            )}{' '}
            → {formatVnd(proposal.new_price)}
          </p>
        </div>
      ) : orderQuery.isLoading ? (
        <Skeleton className="h-14 w-full" />
      ) : orderQuery.isError ? (
        <p className="text-[var(--status-cancelled-text)]">
          Không tải được thông tin đơn #{proposal.order_id}.
        </p>
      ) : orderQuery.data ? (
        <div className="space-y-1 text-[var(--text-secondary)]">
          <p>
            Đơn <strong>#{orderQuery.data.id}</strong> · {orderQuery.data.customer_phone} ·{' '}
            <OrderStatusBadge status={orderQuery.data.status} />
          </p>
          <p>
            Mặt hàng:{' '}
            {orderQuery.data.items
              .map((i) => `${getProductMeta(i.grade).displayName} (${formatKg(i.quantity_kg)})`)
              .join(', ')}
          </p>
          <p className="font-medium text-[var(--text-primary)]">
            {proposal.type === 'confirm_order'
              ? 'Hậu quả: Trừ tồn kho các mặt hàng trên và chốt giá.'
              : orderQuery.data.status === 'confirmed'
                ? 'Hậu quả: Hủy đơn và hoàn lại tồn kho các mặt hàng trên.'
                : 'Hậu quả: Đơn nháp chưa trừ kho, chỉ đổi trạng thái sang hủy.'}
          </p>
        </div>
      ) : null}

      {invalidReason && (
        <p className="rounded-[var(--radius-sm)] bg-[var(--status-cancelled-bg)] px-2.5 py-1.5 text-[var(--status-cancelled-text)]">
          {invalidReason}
        </p>
      )}

      <div className="flex gap-2 pt-1">
        <Button
          size="sm"
          className="flex-1"
          loading={executing}
          disabled={executing || Boolean(invalidReason) || (isOrderAction && orderQuery.isLoading)}
          onClick={() => void handleConfirm()}
        >
          <Check className="h-3.5 w-3.5" />
          Xác nhận
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={executing}
          onClick={() => onComplete('dismissed', 'Bạn đã bỏ qua đề xuất này.')}
        >
          Bỏ qua
        </Button>
      </div>
    </div>
  )
}
