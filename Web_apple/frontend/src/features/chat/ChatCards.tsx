import { Link } from 'react-router-dom'
import { ExternalLink, ShoppingCart } from 'lucide-react'
import { Badge, Button, useToast } from '@/components/ui'
import { useCart } from '@/features/storefront/cart.context'
import { getProductMeta, getStockBadgeInfo } from '@/features/storefront/products.config'
import type { ChatCard, OrderStatus } from '@/lib/api'
import { formatKg, formatVnd, formatVndPerKg } from '@/lib/format'

export function ChatCardRenderer({ card }: { card: ChatCard | Record<string, unknown> }) {
  if (!card || typeof card !== 'object' || !('type' in card) || !('data' in card)) {
    return null
  }
  if (card.type === 'product' && card.data && typeof card.data === 'object') {
    return <ProductMiniCard data={card.data as Extract<ChatCard, { type: 'product' }>['data']} />
  }
  if (card.type === 'order' && card.data && typeof card.data === 'object') {
    return <OrderMiniCard data={card.data as Extract<ChatCard, { type: 'order' }>['data']} />
  }
  return null
}

function ProductMiniCard({
  data,
}: {
  data: Extract<ChatCard, { type: 'product' }>['data']
}) {
  const { addItem } = useCart()
  const { toast } = useToast()
  const meta = getProductMeta(data.grade)
  const stockBadge = getStockBadgeInfo(data.stock_kg)
  const outOfStock = data.stock_kg <= 0

  const handleAdd = () => {
    if (outOfStock) return
    addItem(data.grade, 1, data.price_per_kg)
    toast({
      title: 'Đã thêm vào giỏ hàng',
      description: `1 kg ${meta.displayName}`,
      variant: 'success',
    })
  }

  return (
    <div className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-sm)]">
      <div className="flex items-start gap-2.5">
        <img
          src={meta.imageSrc}
          alt={meta.displayName}
          className="h-12 w-12 shrink-0 rounded-[var(--radius-sm)] border border-[var(--border-default)] object-cover"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1.5">
            <p className="text-xs font-bold text-[var(--text-primary)]">{meta.displayName}</p>
            <Badge variant={stockBadge.variant} className="px-1.5 py-0 text-[10px]">
              {stockBadge.label}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs font-semibold text-[var(--color-primary)]">
            {data.price_per_kg > 0 ? formatVndPerKg(data.price_per_kg) : 'Liên hệ báo giá'}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">Tồn kho: {formatKg(data.stock_kg)}</p>
        </div>
      </div>
      <div className="mt-2.5 flex gap-2">
        <Button size="sm" className="h-8 flex-1 text-xs" disabled={outOfStock} onClick={handleAdd}>
          <ShoppingCart className="h-3.5 w-3.5" />
          {outOfStock ? 'Hết hàng' : 'Thêm vào giỏ (1 kg)'}
        </Button>
      </div>
    </div>
  )
}

function OrderMiniCard({
  data,
}: {
  data: Extract<ChatCard, { type: 'order' }>['data']
}) {
  const status = (['draft', 'confirmed', 'cancelled'].includes(String(data.status))
    ? data.status
    : 'draft') as OrderStatus

  const estimatedTotal = data.items
    ? data.items.reduce((sum, line) => sum + line.quantity_kg * (line.price_per_kg || 0), 0)
    : 0

  const lookupHref = `/orders/lookup?order_id=${data.order_id}&phone=${encodeURIComponent(data.customer_phone || '')}`

  return (
    <div className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-sm)] text-xs space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-[var(--text-primary)]">Đơn #{data.order_id}</span>
        <Badge variant={status} className="px-1.5 py-0 text-[10px]">
          {status}
        </Badge>
      </div>
      {data.items && data.items.length > 0 ? (
        <p className="text-[var(--text-secondary)]">
          {data.items.map((l) => `${getProductMeta(l.grade).displayName} (${formatKg(l.quantity_kg)})`).join(', ')}
        </p>
      ) : data.grade && data.quantity_kg ? (
        <p className="text-[var(--text-secondary)]">
          {getProductMeta(data.grade).displayName} ({formatKg(data.quantity_kg)})
        </p>
      ) : null}
      {estimatedTotal > 0 && (
        <p className="font-semibold text-[var(--color-primary)]">
          Tổng: {formatVnd(estimatedTotal)}
        </p>
      )}
      <Link
        to={lookupHref}
        className="inline-flex items-center gap-1 font-semibold text-[var(--color-primary)] hover:underline pt-0.5"
      >
        Tra cứu chi tiết
        <ExternalLink className="h-3 w-3" />
      </Link>
    </div>
  )
}
