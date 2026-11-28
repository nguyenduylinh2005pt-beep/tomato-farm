import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, ShoppingBag, Trash2 } from 'lucide-react'
import { Button, Drawer, EmptyState } from '@/components/ui'
import { useCart } from '@/features/storefront/cart.context'
import { getProductMeta } from '@/features/storefront/products.config'
import { QuantityStepper } from '@/features/storefront/QuantityStepper'
import { api } from '@/lib/api'
import { formatKg, formatVnd, formatVndPerKg } from '@/lib/format'

export function CartDrawer() {
  const { items, isOpen, closeCart, updateQuantity, removeItem, totalKg } = useCart()
  const navigate = useNavigate()

  const { data: inventory = [], refetch } = useQuery({
    queryKey: ['inventory'],
    queryFn: api.getInventory,
  })

  useEffect(() => {
    if (isOpen) {
      void refetch()
    }
  }, [isOpen, refetch])

  const inventoryMap = new Map(inventory.map((row) => [row.grade, row]))

  const estimatedTotal = items.reduce((sum, item) => {
    const live = inventoryMap.get(item.grade)
    const price = live ? live.price_per_kg : item.addedPricePerKg
    return sum + price * item.quantityKg
  }, 0)

  const handleCheckout = () => {
    closeCart()
    navigate('/checkout')
  }

  return (
    <Drawer
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) closeCart()
      }}
      title="Giỏ hàng của bạn"
      description={items.length > 0 ? `${items.length} loại cà chua · ${formatKg(totalKg)}` : undefined}
      footer={
        items.length > 0 ? (
          <div className="flex w-full flex-col gap-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[var(--text-secondary)]">Tạm tính (ước tính):</span>
              <span className="text-base font-bold text-[var(--text-primary)]">
                {estimatedTotal > 0 ? formatVnd(estimatedTotal) : 'Liên hệ báo giá'}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Giá chính thức được chốt khi cửa hàng xác nhận đơn.
            </p>
            <Button className="w-full" size="lg" onClick={handleCheckout}>
              Thanh toán
            </Button>
          </div>
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="h-6 w-6" />}
          title="Giỏ hàng đang trống"
          description="Hãy chọn những loại cà chua tươi ngon từ danh mục để bắt đầu đặt hàng."
          action={
            <Button variant="outline" size="sm" onClick={closeCart}>
              Tiếp tục xem cà chua
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-3.5">
          {items.map((item) => {
            const meta = getProductMeta(item.grade)
            const live = inventoryMap.get(item.grade)
            const currentPrice = live ? live.price_per_kg : item.addedPricePerKg
            const currentStock = live ? live.stock_kg : null
            const priceChanged =
              live !== undefined &&
              item.addedPricePerKg > 0 &&
              live.price_per_kg !== item.addedPricePerKg
            const overStock = currentStock !== null && item.quantityKg > currentStock
            const outOfStock = currentStock !== null && currentStock <= 0

            return (
              <div
                key={item.grade}
                className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5"
              >
                <div className="flex items-start gap-3">
                  <img
                    src={meta.imageSrc}
                    alt={meta.displayName}
                    className="h-14 w-14 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-default)] object-cover bg-[var(--bg-surface)]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        {meta.displayName}
                      </p>
                      <button
                        type="button"
                        aria-label={`Xóa ${meta.displayName}`}
                        onClick={() => removeItem(item.grade)}
                        className="rounded-[var(--radius-sm)] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--color-accent)] cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {currentPrice > 0 ? formatVndPerKg(currentPrice) : 'Liên hệ báo giá'}
                      {currentStock !== null && ` · Còn ${formatKg(currentStock)}`}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <QuantityStepper
                        value={item.quantityKg}
                        onChange={(qty) => updateQuantity(item.grade, qty)}
                        label={meta.displayName}
                      />
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        {currentPrice > 0 ? formatVnd(currentPrice * item.quantityKg) : '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {(outOfStock || overStock || priceChanged) && (
                  <div className="mt-2.5 flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--status-draft-border)] bg-[var(--status-draft-bg)] px-2.5 py-2 text-xs text-[var(--status-draft-text)]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <div className="space-y-0.5">
                      {outOfStock ? (
                        <p>Sản phẩm tạm hết hàng trong kho.</p>
                      ) : overStock ? (
                        <p>Số lượng vượt tồn kho hiện có (còn {formatKg(currentStock)}).</p>
                      ) : null}
                      {priceChanged && (
                        <p>
                          Giá vừa cập nhật từ {formatVndPerKg(item.addedPricePerKg)} thành{' '}
                          {formatVndPerKg(currentPrice)}.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </Drawer>
  )
}
