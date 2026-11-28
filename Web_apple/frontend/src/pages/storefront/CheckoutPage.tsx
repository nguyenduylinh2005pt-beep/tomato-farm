import { useState, type FormEvent } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, ArrowLeft, Info, ShoppingBag } from 'lucide-react'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  useToast,
} from '@/components/ui'
import { useCart } from '@/features/storefront/cart.context'
import { getProductMeta } from '@/features/storefront/products.config'
import { api, ApiError } from '@/lib/api'
import { formatKg, formatVnd, formatVndPerKg } from '@/lib/format'

function normalizeVnPhone(raw: string): string | null {
  let cleaned = raw.trim().replace(/[\s().-]/g, '')
  if (cleaned.startsWith('+84')) {
    cleaned = `0${cleaned.slice(3)}`
  } else if (cleaned.startsWith('84') && cleaned.length === 11) {
    cleaned = `0${cleaned.slice(2)}`
  }
  return /^0\d{9}$/.test(cleaned) ? cleaned : null
}

export function CheckoutPage() {
  const { items, clearCart } = useCart()
  const navigate = useNavigate()
  const { toast } = useToast()

  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [address, setAddress] = useState('')
  const [note, setNote] = useState('')
  const [phoneError, setPhoneError] = useState<string | undefined>()
  const [submitError, setSubmitError] = useState<string | undefined>()

  const { data: inventory = [] } = useQuery({
    queryKey: ['inventory'],
    queryFn: api.getInventory,
  })
  const inventoryMap = new Map(inventory.map((row) => [row.grade, row]))

  const estimatedTotal = items.reduce((sum, item) => {
    const live = inventoryMap.get(item.grade)
    const price = live ? live.price_per_kg : item.addedPricePerKg
    return sum + price * item.quantityKg
  }, 0)

  const orderMutation = useMutation({
    mutationFn: api.createOrder,
    onSuccess: (order) => {
      clearCart()
      try {
        window.sessionStorage.setItem(`apple_last_order_${order.id}`, JSON.stringify(order))
      } catch {
        // Ignore storage errors.
      }
      toast({
        title: `Đã gửi đơn nháp #${order.id}`,
        description: 'Vui lòng lưu lại mã đơn và số điện thoại để tra cứu.',
        variant: 'success',
      })
      navigate(`/order-success/${order.id}`, { state: { order } })
    },
    onError: (err) => {
      const message =
        err instanceof ApiError
          ? err.detail
          : 'Không thể gửi đơn hàng lúc này. Vui lòng thử lại.'
      setSubmitError(message)
      toast({ title: 'Chưa gửi được đơn', description: message, variant: 'error' })
    },
  })

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<ShoppingBag className="h-6 w-6" />}
        title="Giỏ hàng đang trống"
        description="Hãy thêm sản phẩm vào giỏ trước khi tiến hành đặt hàng."
        action={
          <Link to="/">
            <Button>Chọn cà chua ngay</Button>
          </Link>
        }
      />
    )
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (orderMutation.isPending) return
    setSubmitError(undefined)

    const normalized = normalizeVnPhone(customerPhone)
    if (!normalized) {
      setPhoneError('Số điện thoại phải gồm 10 chữ số hợp lệ tại Việt Nam (ví dụ: 0901234567).')
      return
    }
    setPhoneError(undefined)

    orderMutation.mutate({
      customer_phone: normalized,
      customer_name: customerName.trim() || undefined,
      address: address.trim() || undefined,
      note: note.trim() || undefined,
      items: items.map((item) => ({
        grade: item.grade,
        quantity_kg: item.quantityKg,
      })),
    })
  }

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-4 w-4" />
        Quay lại chọn thêm cà chua
      </Link>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader>
            <CardTitle>Thông tin đặt hàng</CardTitle>
            <CardDescription>
              Điền thông tin liên hệ để cửa hàng xác nhận đơn nháp và giao hàng.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="Số điện thoại *"
                placeholder="0901 234 567"
                required
                value={customerPhone}
                onChange={(e) => {
                  setCustomerPhone(e.target.value)
                  if (phoneError) setPhoneError(undefined)
                }}
                error={phoneError}
                hint="Dùng để nhân viên xác nhận và để bạn tra cứu trạng thái đơn."
              />

              <Input
                label="Họ và tên"
                placeholder="Nguyễn Văn An"
                maxLength={160}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
              />

              <Input
                label="Địa chỉ nhận hàng"
                placeholder="Số nhà, tên đường, phường/xã, quận/huyện"
                maxLength={500}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />

              <div className="flex flex-col gap-1.5">
                <label htmlFor="checkout-note" className="text-sm font-medium text-[var(--text-primary)]">
                  Ghi chú cho cửa hàng
                </label>
                <textarea
                  id="checkout-note"
                  rows={3}
                  maxLength={2000}
                  placeholder="Ví dụ: Giao buổi sáng, gọi trước khi tới…"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:outline-none focus:shadow-[var(--ring-focus)]"
                />
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-cancelled-border)] bg-[var(--status-cancelled-bg)] p-3 text-sm text-[var(--status-cancelled-text)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{submitError}</span>
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={orderMutation.isPending}
                disabled={orderMutation.isPending}
              >
                {orderMutation.isPending ? 'Đang gửi yêu cầu…' : 'Gửi đơn đặt hàng'}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Tóm tắt đơn hàng</CardTitle>
            <CardDescription>{items.length} loại cà chua trong giỏ</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="divide-y divide-[var(--border-default)]">
              {items.map((item) => {
                const meta = getProductMeta(item.grade)
                const live = inventoryMap.get(item.grade)
                const unitPrice = live ? live.price_per_kg : item.addedPricePerKg
                return (
                  <li key={item.grade} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                    <div>
                      <p className="font-medium text-[var(--text-primary)]">{meta.displayName}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {formatKg(item.quantityKg)} ×{' '}
                        {unitPrice > 0 ? formatVndPerKg(unitPrice) : 'Chờ báo giá'}
                      </p>
                    </div>
                    <span className="font-semibold text-[var(--text-primary)]">
                      {unitPrice > 0 ? formatVnd(unitPrice * item.quantityKg) : '—'}
                    </span>
                  </li>
                )
              })}
            </ul>

            <div className="flex items-center justify-between border-t border-[var(--border-default)] pt-3">
              <span className="text-sm font-medium text-[var(--text-secondary)]">
                Tổng tạm tính:
              </span>
              <span className="text-lg font-bold text-[var(--color-primary)]">
                {estimatedTotal > 0 ? formatVnd(estimatedTotal) : 'Liên hệ báo giá'}
              </span>
            </div>

            <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-draft-border)] bg-[var(--status-draft-bg)] p-3 text-xs leading-relaxed text-[var(--status-draft-text)]">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                <strong>Lưu ý:</strong> Giá là ước tính, đơn ở trạng thái chờ cửa hàng xác nhận,
                chưa giữ hàng.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
