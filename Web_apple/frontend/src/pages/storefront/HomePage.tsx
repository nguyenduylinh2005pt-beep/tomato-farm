import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { RefreshCw, Search, ShieldCheck, ShoppingCart, Sparkles, Truck } from 'lucide-react'
import heroAppleImg from '@/assets/grade-1.svg'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  EmptyState,
  Select,
  Skeleton,
  useToast,
} from '@/components/ui'
import { useCart } from '@/features/storefront/cart.context'
import { getProductMeta, getStockBadgeInfo } from '@/features/storefront/products.config'
import { QuantityStepper } from '@/features/storefront/QuantityStepper'
import { api, type InventoryItem } from '@/lib/api'
import { formatKg, formatVndPerKg } from '@/lib/format'

type SortKey = 'default' | 'price_asc' | 'price_desc' | 'name_asc'

export function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const searchQuery = (searchParams.get('q') ?? '').trim().toLowerCase()
  const [inStockOnly, setInStockOnly] = useState(false)
  const [sortBy, setSortBy] = useState<SortKey>('default')
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const { addItem } = useCart()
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

  const filteredProducts = useMemo(() => {
    const list = inventory.filter((item) => {
      if (inStockOnly && item.stock_kg <= 0) return false
      if (!searchQuery) return true
      const meta = getProductMeta(item.grade)
      return (
        meta.displayName.toLowerCase().includes(searchQuery) ||
        meta.shortTag.toLowerCase().includes(searchQuery) ||
        item.grade.toLowerCase().includes(searchQuery)
      )
    })

    return [...list].sort((a, b) => {
      if (sortBy === 'price_asc') return a.price_per_kg - b.price_per_kg
      if (sortBy === 'price_desc') return b.price_per_kg - a.price_per_kg
      if (sortBy === 'name_asc') {
        return getProductMeta(a.grade).displayName.localeCompare(
          getProductMeta(b.grade).displayName,
          'vi',
        )
      }
      return a.grade.localeCompare(b.grade)
    })
  }, [inventory, inStockOnly, searchQuery, sortBy])

  const getQty = (grade: string) => quantities[grade] ?? 1

  const handleAddToCart = (item: InventoryItem) => {
    if (item.stock_kg <= 0) return
    const qty = getQty(item.grade)
    const meta = getProductMeta(item.grade)
    addItem(item.grade, qty, item.price_per_kg)
    toast({
      title: 'Đã thêm vào giỏ hàng',
      description: `${formatKg(qty)} ${meta.displayName}`,
      variant: 'success',
    })
  }

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-sm)]">
        <div className="grid items-center gap-6 p-6 sm:p-8 md:grid-cols-[1.25fr_0.75fr]">
          <div className="space-y-4">
            <Badge variant="primary" className="w-fit">
              <Sparkles className="h-3.5 w-3.5" />
              Phân loại trực tiếp tại vườn
            </Badge>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
              Cà chua tươi tuyển chọn, đặt nhanh giao tận nhà
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              Tồn kho được cập nhật trực tiếp từ dây chuyền phân loại. Chọn đúng hạng cà chua bạn cần,
              gửi đơn nháp và nhân viên sẽ xác nhận giá cùng lịch giao.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <a href="#danh-muc-tao">
                <Button size="lg">Chọn cà chua ngay</Button>
              </a>
              <Link to="/orders/lookup">
                <Button variant="outline" size="lg">
                  Tra cứu đơn hàng
                </Button>
              </Link>
            </div>
          </div>

          <div className="mx-auto w-full max-w-xs">
            <img
              src={heroAppleImg}
              alt="Minh họa cà chua chín tươi tại Tomato Farm"
              className="w-full rounded-[var(--radius-lg)] border border-[var(--border-default)] shadow-[var(--shadow-md)]"
            />
          </div>
        </div>
      </section>

      {/* Commitment Bar */}
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
            <Truck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-semibold">Giao nhanh trong ngày</p>
            <p className="text-xs text-[var(--text-secondary)]">Đóng gói cẩn thận khi xác nhận</p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-semibold">Tươi mới tại vườn</p>
            <p className="text-xs text-[var(--text-secondary)]">Phân loại minh bạch theo hạng</p>
          </div>
        </div>

        <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-semibold">Đổi trả dễ dàng</p>
            <p className="text-xs text-[var(--text-secondary)]">Hỗ trợ trong 24h nếu dập hỏng</p>
          </div>
        </div>
      </section>

      {/* Filter & Sort Bar */}
      <section id="danh-muc-tao" className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-bold text-[var(--text-primary)]">Danh mục cà chua hôm nay</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {searchQuery
                ? `Kết quả tìm kiếm cho "${searchParams.get('q')}"`
                : 'Chọn số lượng theo bước 0,5 kg và thêm vào giỏ'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-sm">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="h-4 w-4 accent-[var(--color-primary)]"
              />
              <span>Chỉ còn hàng</span>
            </label>

            <div className="w-48">
              <Select
                aria-label="Sắp xếp sản phẩm"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                options={[
                  { value: 'default', label: 'Sắp xếp: Mặc định' },
                  { value: 'price_asc', label: 'Giá: Thấp đến cao' },
                  { value: 'price_desc', label: 'Giá: Cao đến thấp' },
                  { value: 'name_asc', label: 'Tên: A đến Z' },
                ]}
              />
            </div>
          </div>
        </div>

        {/* Product Grid */}
        {isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-96" />
            <Skeleton className="h-96" />
            <Skeleton className="h-96" />
          </div>
        ) : isError ? (
          <EmptyState
            title="Không tải được danh sách sản phẩm"
            description="Kết nối tới cửa hàng tạm gián đoạn. Vui lòng thử lại sau giây lát."
            action={
              <Button variant="outline" onClick={() => void refetch()}>
                <RefreshCw className="h-4 w-4" />
                Thử lại
              </Button>
            }
          />
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            icon={<Search className="h-6 w-6" />}
            title="Không tìm thấy sản phẩm phù hợp"
            description="Hãy thử từ khóa khác hoặc bỏ bộ lọc chỉ hiện sản phẩm còn hàng."
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setInStockOnly(false)
                  setSearchParams({})
                }}
              >
                Xóa bộ lọc
              </Button>
            }
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((item) => {
              const meta = getProductMeta(item.grade)
              const stockBadge = getStockBadgeInfo(item.stock_kg)
              const outOfStock = item.stock_kg <= 0

              return (
                <Card key={item.grade} className="flex flex-col overflow-hidden">
                  <Link
                    to={`/products/${encodeURIComponent(item.grade)}`}
                    className="block overflow-hidden border-b border-[var(--border-default)] bg-[var(--bg-subtle)]"
                  >
                    <img
                      src={meta.imageSrc}
                      alt={meta.displayName}
                      className="h-48 w-full object-cover transition-transform duration-200 hover:scale-[1.02]"
                    />
                  </Link>

                  <CardContent className="flex flex-1 flex-col gap-3 pt-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          to={`/products/${encodeURIComponent(item.grade)}`}
                          className="text-base font-bold text-[var(--text-primary)] hover:text-[var(--color-primary)]"
                        >
                          {meta.displayName}
                        </Link>
                        <p className="text-xs text-[var(--text-muted)]">{meta.shortTag}</p>
                      </div>
                      <Badge variant={stockBadge.variant}>{stockBadge.label}</Badge>
                    </div>

                    <div className="flex items-baseline justify-between gap-2 pt-1">
                      <span className="text-lg font-bold text-[var(--color-primary)]">
                        {item.price_per_kg > 0
                          ? formatVndPerKg(item.price_per_kg)
                          : 'Liên hệ báo giá'}
                      </span>
                      <span className="text-xs text-[var(--text-secondary)]">
                        Kho: {formatKg(item.stock_kg)}
                      </span>
                    </div>
                  </CardContent>

                  <CardFooter className="flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                    <QuantityStepper
                      value={getQty(item.grade)}
                      onChange={(next) =>
                        setQuantities((prev) => ({ ...prev, [item.grade]: next }))
                      }
                      disabled={outOfStock}
                      label={`Số lượng ${meta.displayName}`}
                    />
                    <Button
                      className="flex-1"
                      disabled={outOfStock}
                      onClick={() => handleAddToCart(item)}
                    >
                      <ShoppingCart className="h-4 w-4" />
                      {outOfStock ? 'Hết hàng' : 'Thêm vào giỏ'}
                    </Button>
                  </CardFooter>
                </Card>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
