import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  RotateCcw,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Skeleton,
  useToast,
} from '@/components/ui'
import { ChatInput } from '@/features/chat/ChatInput'
import { MessageBubble } from '@/features/chat/MessageBubble'
import { api, ApiError, type ConversationStatus } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

interface FailedReply {
  localId: string
  body: string
  createdAt: string
}

export function ManagerMessagesPage() {
  const [statusTab, setStatusTab] = useState<ConversationStatus>('open')
  const [page, setPage] = useState(1)
  const [qInput, setQInput] = useState('')
  const [qDebounced, setQDebounced] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [replyInput, setReplyInput] = useState('')
  const [failedReplies, setFailedReplies] = useState<FailedReply[]>([])
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden,
  )

  const chatScrollRef = useRef<HTMLDivElement | null>(null)
  const queryClient = useQueryClient()
  const { toast } = useToast()

  useEffect(() => {
    const onVis = () => setIsTabVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    const t = window.setTimeout(() => {
      setQDebounced(qInput.trim())
      setPage(1)
    }, 400)
    return () => window.clearTimeout(t)
  }, [qInput])

  const conversationsQuery = useQuery({
    queryKey: ['manager-conversations', statusTab, page, qDebounced],
    queryFn: () =>
      api.getManagerConversations({
        status: statusTab,
        page,
        page_size: 15,
        q: qDebounced || undefined,
      }),
    refetchInterval: isTabVisible ? 10_000 : false,
  })

  const messagesQuery = useQuery({
    queryKey: ['manager-conversation-messages', selectedId],
    queryFn: async () => {
      const res = await api.getManagerConversationMessages(selectedId!)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['manager-unread-count'] }),
        queryClient.invalidateQueries({ queryKey: ['manager-conversations'] }),
      ])
      return res
    },
    enabled: selectedId !== null,
    refetchInterval: selectedId !== null && isTabVisible ? 5_000 : false,
  })

  const selectedConv =
    conversationsQuery.data?.items.find((c) => c.id === selectedId) ?? null

  const scrollToBottomIfNear = useCallback((force = false) => {
    const el = chatScrollRef.current
    if (!el) return
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight
    if (force || dist < 80) {
      window.requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight
      })
    }
  }, [])

  useEffect(() => {
    if (messagesQuery.data?.messages.length) {
      scrollToBottomIfNear(false)
    }
  }, [messagesQuery.data?.messages.length, scrollToBottomIfNear])

  const replyMutation = useMutation({
    mutationFn: ({ id, body }: { id: number; body: string }) =>
      api.replyManagerConversation(id, body),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['manager-conversation-messages', selectedId] }),
        queryClient.invalidateQueries({ queryKey: ['manager-conversations'] }),
        queryClient.invalidateQueries({ queryKey: ['manager-unread-count'] }),
      ])
      scrollToBottomIfNear(true)
    },
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: number; status: ConversationStatus }) =>
      api.updateManagerConversationStatus(id, status),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['manager-conversations'] }),
        queryClient.invalidateQueries({ queryKey: ['manager-unread-count'] }),
      ])
      toast({
        title:
          res.status === 'resolved'
            ? `Đã đánh dấu hội thoại #${res.id} là đã xử lý`
            : `Đã mở lại hội thoại #${res.id}`,
        variant: 'success',
      })
    },
    onError: (err) => {
      toast({
        title: 'Không thể cập nhật trạng thái hội thoại',
        description: err instanceof ApiError ? err.detail : 'Vui lòng thử lại.',
        variant: 'error',
      })
    },
  })

  const handleSendReply = async (textToSend?: string, retryId?: string) => {
    if (selectedId === null || replyMutation.isPending) return
    const body = (textToSend ?? replyInput).trim()
    if (!body) return

    if (!retryId) setReplyInput('')
    try {
      await replyMutation.mutateAsync({ id: selectedId, body })
      if (retryId) {
        setFailedReplies((prev) => prev.filter((item) => item.localId !== retryId))
      }
    } catch {
      if (!retryId) {
        setFailedReplies((prev) => [
          ...prev,
          { localId: `fail-${Date.now()}`, body, createdAt: new Date().toISOString() },
        ])
      }
    }
  }

  const handleSelectConversation = (id: number) => {
    setSelectedId(id)
    setFailedReplies([])
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Tin nhắn hỗ trợ</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Tổng chưa đọc: <strong>{conversationsQuery.data?.unread_total ?? 0}</strong> tin nhắn
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void conversationsQuery.refetch()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Làm mới
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="grid min-h-[560px] md:grid-cols-[320px_1fr]">
          {/* Left Column: Conversation List */}
          <div
            className={cn(
              'flex flex-col border-b border-[var(--border-default)] md:border-b-0 md:border-r',
              selectedId !== null && 'hidden md:flex',
            )}
          >
            <div className="space-y-3 border-b border-[var(--border-default)] p-3.5">
              <div className="grid grid-cols-2 gap-1.5 rounded-[var(--radius-md)] bg-[var(--bg-muted)] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setStatusTab('open')
                    setPage(1)
                  }}
                  className={cn(
                    'rounded-[var(--radius-sm)] py-1.5 text-xs font-semibold cursor-pointer transition-colors',
                    statusTab === 'open'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  )}
                >
                  Đang mở
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatusTab('resolved')
                    setPage(1)
                  }}
                  className={cn(
                    'rounded-[var(--radius-sm)] py-1.5 text-xs font-semibold cursor-pointer transition-colors',
                    statusTab === 'resolved'
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-sm)]'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  )}
                >
                  Đã xử lý
                </button>
              </div>

              <Input
                aria-label="Tìm kiếm hội thoại"
                placeholder="Tìm SĐT hoặc mã phiên…"
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
              />
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-default)]">
              {conversationsQuery.isLoading ? (
                <div className="space-y-2 p-3">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : conversationsQuery.isError ? (
                <div className="p-4">
                  <EmptyState
                    title="Lỗi tải danh sách"
                    action={
                      <Button size="sm" variant="outline" onClick={() => void conversationsQuery.refetch()}>
                        Thử lại
                      </Button>
                    }
                  />
                </div>
              ) : !conversationsQuery.data?.items.length ? (
                <div className="p-4">
                  <EmptyState
                    icon={<MessageSquare className="h-5 w-5" />}
                    title="Chưa có hội thoại"
                    description="Không có cuộc trò chuyện nào trong mục này."
                  />
                </div>
              ) : (
                conversationsQuery.data.items.map((conv) => (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectConversation(conv.id)}
                    className={cn(
                      'w-full px-4 py-3 text-left transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer',
                      selectedId === conv.id && 'bg-[var(--color-primary-soft)]/50',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-[var(--text-primary)]">
                        {conv.customer_phone || `Hội thoại #${conv.id}`}
                      </span>
                      {conv.unread_count > 0 && (
                        <Badge variant="accent" className="px-1.5 py-0 text-[10px]">
                          {conv.unread_count}
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">
                      {conv.last_message || 'Chưa có tin nhắn'}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {formatDateTime(conv.updated_at)}
                    </p>
                  </button>
                ))
              )}
            </div>

            {conversationsQuery.data && conversationsQuery.data.total > 15 && (
              <div className="flex items-center justify-between border-t border-[var(--border-default)] px-3 py-2 text-xs">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Trước
                </Button>
                <span>Trang {page}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={conversationsQuery.data.items.length < 15}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Sau
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>

          {/* Right Column: Active Conversation */}
          <div
            className={cn(
              'flex flex-col bg-[var(--bg-page)]',
              selectedId === null && 'hidden md:flex',
            )}
          >
            {selectedId === null ? (
              <div className="flex flex-1 items-center justify-center p-6">
                <EmptyState
                  icon={<MessageSquare className="h-6 w-6" />}
                  title="Chọn một hội thoại"
                  description="Chọn cuộc trò chuyện bên trái để xem tin nhắn và trả lời khách hàng."
                />
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Quay lại danh sách"
                      onClick={() => setSelectedId(null)}
                      className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] md:hidden cursor-pointer"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <div>
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        {selectedConv?.customer_phone || `Hội thoại #${selectedId}`}
                      </p>
                      {selectedConv?.customer_phone && (
                        <Link
                          to={`/manager/orders?q=${encodeURIComponent(selectedConv.customer_phone)}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-primary)] hover:underline"
                        >
                          Xem đơn của khách
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      )}
                    </div>
                  </div>

                  {selectedConv && (
                    <Button
                      size="sm"
                      variant={selectedConv.status === 'open' ? 'outline' : 'primary'}
                      loading={statusMutation.isPending}
                      onClick={() =>
                        statusMutation.mutate({
                          id: selectedId,
                          status: selectedConv.status === 'open' ? 'resolved' : 'open',
                        })
                      }
                    >
                      {selectedConv.status === 'open' ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Đánh dấu đã xử lý
                        </>
                      ) : (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" />
                          Mở lại
                        </>
                      )}
                    </Button>
                  )}
                </div>

                <div
                  ref={chatScrollRef}
                  aria-live="polite"
                  className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[430px]"
                >
                  {messagesQuery.isLoading ? (
                    <div className="space-y-3">
                      <Skeleton className="h-12 w-2/3" />
                      <Skeleton className="ml-auto h-12 w-1/2" />
                    </div>
                  ) : messagesQuery.isError ? (
                    <EmptyState
                      title="Không tải được tin nhắn"
                      action={
                        <Button size="sm" variant="outline" onClick={() => void messagesQuery.refetch()}>
                          Thử lại
                        </Button>
                      }
                    />
                  ) : !messagesQuery.data?.messages.length ? (
                    <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                      Chưa có tin nhắn nào trong hội thoại này.
                    </p>
                  ) : (
                    messagesQuery.data.messages.map((msg) => (
                      <MessageBubble
                        key={msg.id}
                        sender={msg.sender === 'customer' ? 'manager' : 'customer'}
                        body={msg.body}
                        createdAt={msg.created_at}
                      />
                    ))
                  )}

                  {failedReplies.map((fail) => (
                    <MessageBubble
                      key={fail.localId}
                      sender="customer"
                      body={fail.body}
                      createdAt={fail.createdAt}
                      isError
                      statusText="Gửi thất bại"
                      retryLabel="Gửi lại"
                      onRetry={() => void handleSendReply(fail.body, fail.localId)}
                    />
                  ))}
                </div>

                <div className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
                  <ChatInput
                    value={replyInput}
                    onChange={setReplyInput}
                    onSend={() => void handleSendReply()}
                    sending={replyMutation.isPending}
                    placeholder="Nhập câu trả lời cho khách…"
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </Card>
    </div>
  )
}
