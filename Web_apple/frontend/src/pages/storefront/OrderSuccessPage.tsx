import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Check, CheckCircle2, Copy, Search } from 'lucide-react'
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, useToast } from '@/components/ui'
import { getProductMeta } from '@/features/storefront/products.config'
import type { OrderRecord } from '@/lib/api'
import { formatDateTime, formatKg } from '@/lib/format'

function readSavedOrder(orderId: string | undefined): OrderRecord | null {
  if (!orderId || typeof window === 'undefined') return null
  try {
    const raw = window.sessionStorage.getItem(`apple_last_order_${orderId}`)
    return raw ? (JSON.parse(raw) as OrderRecord) : null
  } catch {
    return null
  }
}

export function OrderSuccessPage() {
  const { id } = useParams()
  const location = useLocation()
  const stateOrder = (location.state as { order?: OrderRecord } | null)?.order
  const order = stateOrder ?? readSavedOrder(id)
  const [copied, setCopied] = useState(false)
  const { toast } = useToast()

  const orderIdText = String(order?.id ?? id ?? '')

  const handleCopy = async () => {
    if (!orderIdText) return
    try {
      await navigator.clipboard.writeText(orderIdText)
      setCopied(true)
      toast({ title: `Đã sao chép mã đơn #${orderIdText}`, variant: 'success' })
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      toast({
        title: 'Không thể tự động sao chép',
        description: `Bạn vui lòng ghi lại mã đơn #${orderIdText}.`,
        variant: 'info',
      })
    }
  }

  const lookupUrl = order
    ? `/orders/lookup?order_id=${order.id}&phone=${encodeURIComponent(order.customer_phone)}`
    : `/orders/lookup?order_id=${encodeURIComponent(orderIdText)}`

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardHeader className="items-center text-center">
          <div className="mb-2 flex h-14 w-14 items-center justify-center rounded-[var(--radius-full)] bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-text)]">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <CardTitle className="text-xl">Đã tiếp nhận yêu cầu đặt hàng!</CardTitle>
          <CardDescription>
            Đơn hàng của bạn đang ở trạng thái chờ cửa hàng xác nhận.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="flex flex-col items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4 sm:flex-row">
            <div>
              <p className="text-xs text-[var(--text-muted)]">Mã đơn hàng của bạn</p>
              <p className="text-2xl font-bold text-[var(--color-primary)]">#{orderIdText}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="draft">Chờ xác nhận (draft)</Badge>
              <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Đã sao chép' : 'Copy mã'}
              </Button>
            </div>
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--status-draft-border)] bg-[var(--status-draft-bg)] p-3.5 text-sm text-[var(--status-draft-text)]">
            <strong>Quan trọng:</strong> Hãy lưu lại <strong>Mã đơn (#{orderIdText})</strong> và{' '}
            <strong>Số điện thoại</strong>{' '}
            {order?.customer_phone ? `(${order.customer_phone})` : ''} để kiểm tra trạng thái đơn
            bất cứ lúc nào.
          </div>

          {order && (
            <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-default)] p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Thời gian tạo:</span>
                <span className="font-medium">{formatDateTime(order.created_at)}</span>
              </div>
              {order.customer_name && (
                <div className="flex items-center justify-between">
                  <span className="text-[var(--text-secondary)]">Người nhận:</span>
                  <span className="font-medium">{order.customer_name}</span>
                </div>
              )}
              {order.address && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-[var(--text-secondary)]">Địa chỉ:</span>
                  <span className="text-right font-medium">{order.address}</span>
                </div>
              )}
              <div className="border-t border-[var(--border-default)] pt-3">
                <p className="mb-2 font-semibold">Sản phẩm đã đặt:</p>
                <ul className="space-y-1.5">
                  {order.items.map((line, index) => (
                    <li key={`${line.grade}-${index}`} className="flex justify-between">
                      <span>{getProductMeta(line.grade).displayName}</span>
                      <span className="font-semibold">{formatKg(line.quantity_kg)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row">
            <Link to={lookupUrl} className="flex-1">
              <Button className="w-full" size="lg">
                <Search className="h-4 w-4" />
                Tra cứu đơn ngay
              </Button>
            </Link>
            <Link to="/" className="flex-1">
              <Button variant="outline" className="w-full" size="lg">
                Về trang chủ
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
