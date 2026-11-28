import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, RefreshCw, ShoppingCart } from 'lucide-react'
import { Badge, Button, Card, CardContent, EmptyState, Skeleton, useToast } from '@/components/ui'
import { useCart } from '@/features/storefront/cart.context'
import { getProductMeta, getStockBadgeInfo } from '@/features/storefront/products.config'
import { QuantityStepper } from '@/features/storefront/QuantityStepper'
import { api } from '@/lib/api'
import { formatKg, formatVndPerKg } from '@/lib/format'

export function ProductDetailPage() {
  const { grade = '' } = useParams()
  const decodedGrade = decodeURIComponent(grade)
  const [quantityKg, setQuantityKg] = useState(1)
  const { addItem, openCart } = useCart()
  const { toast } = useToast()

  const {
    data: inventory = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['inventory'],
    queryFn: api.getInventory,
  })

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-96 w-full" />
      </div>
    )
  }

  if (isError) {
    return (
      <EmptyState
        title="Không tải được thông tin sản phẩm"
        description="Vui lòng kiểm tra kết nối và thử lại."
        action={
          <Button variant="outline" onClick={() => void refetch()}>
            <RefreshCw className="h-4 w-4" />
            Thử lại
          </Button>
        }
      />
    )
  }

  const product = inventory.find((item) => item.grade === decodedGrade)
  if (!product) {
    return (
      <EmptyState
        title="Không tìm thấy loại cà chua này"
        description="Sản phẩm có thể đã ngừng kinh doanh hoặc đường dẫn không đúng."
        action={
          <Link to="/">
            <Button variant="outline">Quay lại trang chủ</Button>
          </Link>
        }
      />
    )
  }

  const meta = getProductMeta(product.grade)
  const stockBadge = getStockBadgeInfo(product.stock_kg)
  const outOfStock = product.stock_kg <= 0

  const handleAdd = () => {
    if (outOfStock) return
    addItem(product.grade, quantityKg, product.price_per_kg)
    toast({
      title: 'Đã thêm vào giỏ hàng',
      description: `${formatKg(quantityKg)} ${meta.displayName}`,
      variant: 'success',
    })
  }

  return (
    <div className="space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-4 w-4" />
        Quay lại danh mục cà chua
      </Link>

      <Card className="overflow-hidden">
        <CardContent className="grid gap-8 p-6 sm:p-8 md:grid-cols-2">
          <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-subtle)]">
            <img
              src={meta.imageSrc}
              alt={meta.displayName}
              className="h-full max-h-96 w-full object-cover"
            />
          </div>

          <div className="flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <Badge variant={stockBadge.variant}>{stockBadge.label}</Badge>
                <span className="text-xs font-medium text-[var(--text-muted)]">
                  Mã phân loại: {product.grade}
                </span>
              </div>

              <div>
                <h1 className="text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
                  {meta.displayName}
                </h1>
                <p className="mt-1 text-sm text-[var(--text-secondary)]">{meta.shortTag}</p>
              </div>

              <div className="flex items-baseline gap-4 border-y border-[var(--border-default)] py-3">
                <span className="text-2xl font-bold text-[var(--color-primary)]">
                  {product.price_per_kg > 0
                    ? formatVndPerKg(product.price_per_kg)
                    : 'Liên hệ báo giá'}
                </span>
                <span className="text-sm text-[var(--text-secondary)]">
                  Tồn kho hiện tại: <strong>{formatKg(product.stock_kg)}</strong>
                </span>
              </div>

              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {meta.description}
              </p>

              <ul className="space-y-2">
                {meta.highlights.map((line) => (
                  <li key={line} className="flex items-center gap-2 text-sm text-[var(--text-primary)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--color-primary)]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-medium">Chọn khối lượng (kg):</span>
                <QuantityStepper
                  value={quantityKg}
                  onChange={setQuantityKg}
                  disabled={outOfStock}
                  label={meta.displayName}
                />
              </div>
              <div className="flex flex-wrap gap-3">
                <Button className="flex-1" size="lg" disabled={outOfStock} onClick={handleAdd}>
                  <ShoppingCart className="h-4 w-4" />
                  {outOfStock ? 'Tạm hết hàng' : 'Thêm vào giỏ'}
                </Button>
                <Button variant="outline" size="lg" onClick={openCart}>
                  Xem giỏ hàng
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
