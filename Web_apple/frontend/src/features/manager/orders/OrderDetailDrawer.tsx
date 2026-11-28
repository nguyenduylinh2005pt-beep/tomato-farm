import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle2, Clock, RefreshCw, XCircle } from 'lucide-react'
import {
  Button,
  Dialog,
  Drawer,
  EmptyState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useToast,
} from '@/components/ui'
import { OrderStatusBadge } from '@/features/manager/orders/OrderStatusBadge'
import { getProductMeta } from '@/features/storefront/products.config'
import { api, ApiError, type OrderRecord } from '@/lib/api'
import { formatDateTime, formatKg, formatVnd, formatVndPerKg } from '@/lib/format'

interface OrderDetailDrawerProps {
  orderId: number | null
  onClose: () => void
}

type PendingAction = 'confirm' | 'cancel' | null

export function OrderDetailDrawer({ orderId, onClose }: OrderDetailDrawerProps) {
  const [confirmAction, setConfirmAction] = useState<PendingAction>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const { toast } = useToast()

  const {
    data: order,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['manager-order', orderId],
    queryFn: () => api.getManagerOrder(orderId!),
    enabled: orderId !== null,
  })

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['manager-order', orderId] }),
      queryClient.invalidateQueries({ queryKey: ['manager-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['manager-recent-orders'] }),
      queryClient.invalidateQueries({ queryKey: ['manager-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['manager-revenue'] }),
      queryClient.invalidateQueries({ queryKey: ['inventory'] }),
    ])
  }

  const transitionMutation = useMutation({
    mutationFn: async (action: 'confirm' | 'cancel') =>
      action === 'confirm' ? api.confirmOrder(orderId!) : api.cancelOrder(orderId!),
    onSuccess: async (res) => {
      setActionError(null)
      setConfirmAction(null)
      await invalidateAll()
      if (res.already_done) {
        toast({
          title: 'Đơn đã được xử lý trước đó',
          description: res.message,
          variant: 'info',
        })
      } else {
        toast({
          title:
            res.order.status === 'confirmed'
              ? `Đã xác nhận đơn #${res.order.id}`
              : `Đã hủy đơn #${res.order.id}`,
          description: res.message,
          variant: 'success',
        })
      }
    },
    onError: (err) => {
      setConfirmAction(null)
      const msg =
        err instanceof ApiError
          ? err.detail
          : 'Không thể cập nhật trạng thái đơn. Vui lòng thử lại.'
      setActionError(msg)
      toast({ title: 'Thao tác chưa thành công', description: msg, variant: 'error' })
    },
  })

  const buildItemsSummaryText = (record: OrderRecord) =>
    record.items
      .map((line) => `${getProductMeta(line.grade).displayName}: ${formatKg(line.quantity_kg)}`)
      .join('; ')

  const dialogDescription = (() => {
    if (!order || !confirmAction) return ''
    if (confirmAction === 'confirm') {
      return `Xác nhận sẽ trừ kho các mặt hàng sau: ${buildItemsSummaryText(order)}.`
    }
    if (order.status === 'confirmed') {
      return `Hủy sẽ hoàn kho các mặt hàng sau: ${buildItemsSummaryText(order)}.`
    }
    return 'Đơn chưa trừ kho, chỉ đổi trạng thái sang đã hủy.'
  })()

  return (
    <>
      <Drawer
        open={orderId !== null}
        onOpenChange={(open) => {
          if (!open) {
            setActionError(null)
            setConfirmAction(null)
            onClose()
          }
        }}
        title={orderId ? `Chi tiết đơn hàng #${orderId}` : 'Chi tiết đơn hàng'}
        description={order ? `Tạo lúc ${formatDateTime(order.created_at)}` : undefined}
        className="max-w-xl"
        footer={
          order ? (
            <div className="flex w-full flex-wrap items-center justify-end gap-2.5">
              {(order.status === 'draft' || order.status === 'confirmed') && (
                <Button
                  variant="danger"
                  disabled={transitionMutation.isPending}
                  onClick={() => {
                    setActionError(null)
                    setConfirmAction('cancel')
                  }}
                >
                  Hủy đơn
                </Button>
              )}
              {order.status === 'draft' && (
                <Button
                  variant="primary"
                  disabled={transitionMutation.isPending}
                  onClick={() => {
                    setActionError(null)
                    setConfirmAction('confirm')
                  }}
                >
                  Xác nhận đơn
                </Button>
              )}
            </div>
          ) : undefined
        }
      >
        {isLoading ? (
          <div className="space-y-4">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : isError ? (
          <EmptyState
            title="Không tải được chi tiết đơn"
            description={error instanceof ApiError ? error.detail : 'Vui lòng thử lại.'}
            action={
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                <RefreshCw className="h-4 w-4" />
                Thử lại
              </Button>
            }
          />
        ) : order ? (
          <div className="space-y-5">
            {actionError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-cancelled-border)] bg-[var(--status-cancelled-bg)] p-3 text-sm text-[var(--status-cancelled-text)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            {/* Customer Info */}
            <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--text-primary)]">Thông tin khách hàng</span>
                <OrderStatusBadge status={order.status} />
              </div>
              <div className="grid gap-1.5 pt-1 text-xs sm:text-sm">
                <p>
                  <span className="text-[var(--text-secondary)]">Số điện thoại: </span>
                  <strong className="text-[var(--text-primary)]">{order.customer_phone}</strong>
                </p>
                <p>
                  <span className="text-[var(--text-secondary)]">Tên khách: </span>
                  <span>{order.customer_name || '—'}</span>
                </p>
                <p>
                  <span className="text-[var(--text-secondary)]">Địa chỉ: </span>
                  <span>{order.address || '—'}</span>
                </p>
                <p>
                  <span className="text-[var(--text-secondary)]">Ghi chú: </span>
                  <span>{order.note || '—'}</span>
                </p>
              </div>
            </div>

            {/* Order Items */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Các dòng sản phẩm
              </h3>
              <Table>
                <caption className="sr-only">Danh sách mặt hàng trong đơn #{order.id}</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Loại cà chua</TableHead>
                    <TableHead scope="col">Khối lượng</TableHead>
                    <TableHead scope="col">Đơn giá</TableHead>
                    <TableHead scope="col">Thành tiền</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {order.items.map((line, idx) => (
                    <TableRow key={`${line.grade}-${idx}`}>
                      <TableCell className="font-medium">
                        {getProductMeta(line.grade).displayName}
                      </TableCell>
                      <TableCell>{formatKg(line.quantity_kg)}</TableCell>
                      <TableCell>
                        {line.price_per_kg > 0 ? formatVndPerKg(line.price_per_kg) : '0đ/kg'}
                      </TableCell>
                      <TableCell className="font-semibold">
                        {line.price_per_kg > 0
                          ? formatVnd(line.quantity_kg * line.price_per_kg)
                          : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {order.status === 'draft' && (
                <p className="text-xs text-[var(--text-muted)]">
                  Giá sẽ được chốt theo bảng giá hiện tại khi xác nhận đơn.
                </p>
              )}

              <div className="flex items-center justify-between pt-1 text-sm">
                <span className="font-medium text-[var(--text-secondary)]">Tổng đơn:</span>
                <span className="text-base font-bold text-[var(--color-primary)]">
                  {order.total_vnd > 0 ? formatVnd(order.total_vnd) : 'Chờ chốt khi xác nhận'}
                </span>
              </div>
            </div>

            {/* Status Timeline */}
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                Lịch sử trạng thái
              </h3>
              <ol className="space-y-3 border-l-2 border-[var(--border-default)] pl-4">
                {order.status_history.map((entry, idx) => {
                  const icon =
                    entry.status === 'confirmed' ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--status-confirmed-text)]" />
                    ) : entry.status === 'cancelled' ? (
                      <XCircle className="h-4 w-4 text-[var(--status-cancelled-text)]" />
                    ) : (
                      <Clock className="h-4 w-4 text-[var(--status-draft-text)]" />
                    )
                  return (
                    <li key={`${entry.status}-${idx}`} className="flex items-start gap-2.5 text-xs">
                      <span className="mt-0.5 shrink-0">{icon}</span>
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">
                          {entry.status} · <span className="font-normal text-[var(--text-muted)]">{entry.changed_by}</span>
                        </p>
                        <p className="text-[var(--text-secondary)]">
                          {formatDateTime(entry.changed_at)}
                          {entry.note ? ` · ${entry.note}` : ''}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </div>
          </div>
        ) : null}
      </Drawer>

      <Dialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open && !transitionMutation.isPending) setConfirmAction(null)
        }}
        title={confirmAction === 'confirm' ? 'Xác nhận đơn hàng' : 'Hủy đơn hàng'}
        description={`Đơn hàng #${orderId ?? ''}`}
        footer={
          <>
            <Button
              variant="outline"
              disabled={transitionMutation.isPending}
              onClick={() => setConfirmAction(null)}
            >
              Đóng
            </Button>
            <Button
              variant={confirmAction === 'confirm' ? 'primary' : 'danger'}
              loading={transitionMutation.isPending}
              disabled={transitionMutation.isPending}
              onClick={() => {
                if (confirmAction) transitionMutation.mutate(confirmAction)
              }}
            >
              {confirmAction === 'confirm' ? 'Đồng ý xác nhận' : 'Đồng ý hủy đơn'}
            </Button>
          </>
        }
      >
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          {dialogDescription}
        </p>
      </Dialog>
    </>
  )
}
