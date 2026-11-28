import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Clock, Search, XCircle } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from '@/components/ui'
import { getProductMeta } from '@/features/storefront/products.config'
import { api, ApiError, type OrderRecord, type OrderStatus } from '@/lib/api'
import { formatDateTime, formatKg, formatVnd, formatVndPerKg } from '@/lib/format'

const STATUS_LABELS: Record<OrderStatus, string> = {
  draft: 'Chờ xác nhận (draft)',
  confirmed: 'Đã xác nhận (confirmed)',
  cancelled: 'Đã hủy (cancelled)',
}

export function OrderLookupPage() {
  const [searchParams] = useSearchParams()
  const [orderIdInput, setOrderIdInput] = useState(searchParams.get('order_id') ?? '')
  const [phoneInput, setPhoneInput] = useState(searchParams.get('phone') ?? '')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [foundOrder, setFoundOrder] = useState<OrderRecord | null>(null)

  const lookupMutation = useMutation({
    mutationFn: api.lookupCustomerOrder,
    onSuccess: (res) => {
      setErrorMessage(null)
      setFoundOrder(res.order)
    },
    onError: (err) => {
      setFoundOrder(null)
      if (err instanceof ApiError) {
        if (err.status === 404) {
          setErrorMessage(
            'Không tìm thấy đơn hàng khớp với thông tin đã nhập. Vui lòng kiểm tra lại mã đơn và số điện thoại.',
          )
          return
        }
        if (err.status === 429) {
          setErrorMessage('Bạn đã tra cứu quá nhiều lần. Vui lòng thử lại sau ít phút.')
          return
        }
        setErrorMessage(err.detail)
        return
      }
      setErrorMessage('Chưa thể tra cứu đơn hàng lúc này. Vui lòng thử lại sau.')
    },
  })

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const parsedId = Number.parseInt(orderIdInput.trim(), 10)
    if (!Number.isFinite(parsedId) || parsedId <= 0) {
      setErrorMessage('Mã đơn hàng phải là số nguyên dương.')
      return
    }
    if (!phoneInput.trim()) {
      setErrorMessage('Vui lòng nhập số điện thoại đã dùng khi đặt hàng.')
      return
    }
    setErrorMessage(null)
    lookupMutation.mutate({
      order_id: parsedId,
      customer_phone: phoneInput.trim(),
    })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Tra cứu trạng thái đơn hàng</CardTitle>
          <CardDescription>
            Nhập đúng mã đơn hàng và số điện thoại đã đặt để xem chi tiết và tiến trình xử lý.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Input
              label="Mã đơn hàng"
              placeholder="Ví dụ: 12"
              inputMode="numeric"
              required
              value={orderIdInput}
              onChange={(e) => setOrderIdInput(e.target.value)}
            />
            <Input
              label="Số điện thoại"
              placeholder="0901 234 567"
              required
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
            />
            <Button type="submit" loading={lookupMutation.isPending} className="h-10">
              <Search className="h-4 w-4" />
              Tra cứu
            </Button>
          </form>

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-cancelled-border)] bg-[var(--status-cancelled-bg)] p-3.5 text-sm text-[var(--status-cancelled-text)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {foundOrder && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Đơn hàng #{foundOrder.id}</CardTitle>
                <CardDescription>Tạo lúc {formatDateTime(foundOrder.created_at)}</CardDescription>
              </div>
              <Badge variant={foundOrder.status}>{STATUS_LABELS[foundOrder.status]}</Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-6">
            {/* Contact & Items */}
            <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Số điện thoại:</span>
                <span className="font-medium">{foundOrder.customer_phone}</span>
              </div>
              {foundOrder.customer_name && (
                <div className="flex justify-between">
                  <span className="text-[var(--text-secondary)]">Khách hàng:</span>
                  <span className="font-medium">{foundOrder.customer_name}</span>
                </div>
              )}
              {foundOrder.address && (
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--text-secondary)]">Địa chỉ:</span>
                  <span className="text-right font-medium">{foundOrder.address}</span>
                </div>
              )}
              {foundOrder.note && (
                <div className="flex justify-between gap-4">
                  <span className="text-[var(--text-secondary)]">Ghi chú:</span>
                  <span className="text-right">{foundOrder.note}</span>
                </div>
              )}
            </div>

            <div>
              <h3 className="mb-2.5 text-sm font-semibold text-[var(--text-primary)]">
                Chi tiết sản phẩm
              </h3>
              <ul className="divide-y divide-[var(--border-default)] rounded-[var(--radius-md)] border border-[var(--border-default)]">
                {foundOrder.items.map((line, idx) => (
                  <li key={`${line.grade}-${idx}`} className="flex items-center justify-between px-4 py-3 text-sm">
                    <div>
                      <p className="font-medium">{getProductMeta(line.grade).displayName}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {formatKg(line.quantity_kg)}
                        {line.price_per_kg > 0
                          ? ` × ${formatVndPerKg(line.price_per_kg)}`
                          : ' · Chờ chốt giá khi xác nhận'}
                      </p>
                    </div>
                    <span className="font-semibold">
                      {line.price_per_kg > 0
                        ? formatVnd(line.quantity_kg * line.price_per_kg)
                        : '—'}
                    </span>
                  </li>
                ))}
              </ul>
              {foundOrder.status === 'confirmed' && (
                <div className="mt-3 flex items-center justify-between text-sm">
                  <span className="font-medium text-[var(--text-secondary)]">Tổng tiền đã chốt:</span>
                  <span className="text-base font-bold text-[var(--color-primary)]">
                    {formatVnd(foundOrder.total_vnd)}
                  </span>
                </div>
              )}
            </div>

            {/* Status Timeline */}
            <div>
              <h3 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">
                Lịch sử trạng thái
              </h3>
              <ol className="space-y-3 border-l-2 border-[var(--border-default)] pl-4">
                {foundOrder.status_history.map((entry, idx) => {
                  const icon =
                    entry.status === 'confirmed' ? (
                      <CheckCircle2 className="h-4 w-4 text-[var(--status-confirmed-text)]" />
                    ) : entry.status === 'cancelled' ? (
                      <XCircle className="h-4 w-4 text-[var(--status-cancelled-text)]" />
                    ) : (
                      <Clock className="h-4 w-4 text-[var(--status-draft-text)]" />
                    )
                  return (
                    <li key={`${entry.status}-${idx}`} className="relative flex items-start gap-2.5 text-sm">
                      <span className="mt-0.5 shrink-0">{icon}</span>
                      <div>
                        <p className="font-semibold text-[var(--text-primary)]">
                          {STATUS_LABELS[entry.status as OrderStatus] ?? entry.status}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {formatDateTime(entry.changed_at)}
                          {entry.note ? ` · ${entry.note}` : ''}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ol>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
