import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, RefreshCw, RotateCcw } from 'lucide-react'
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui'
import { OrderDetailDrawer } from '@/features/manager/orders/OrderDetailDrawer'
import { OrderStatusBadge } from '@/features/manager/orders/OrderStatusBadge'
import { api, ApiError, type OrderStatus } from '@/lib/api'
import { formatDateTime, formatKg, formatVnd } from '@/lib/format'

const PAGE_SIZE = 10

export function ManagerOrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const qParam = searchParams.get('q') ?? ''
  const statusParam = (searchParams.get('status') ?? '') as OrderStatus | ''
  const dateFromParam = searchParams.get('date_from') ?? ''
  const dateToParam = searchParams.get('date_to') ?? ''
  const pageParam = Math.max(1, Number.parseInt(searchParams.get('page') ?? '1', 10) || 1)

  const [qInput, setQInput] = useState(qParam)
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null)

  useEffect(() => {
    setQInput(qParam)
  }, [qParam])

  // Debounce search query 400ms into URL params
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const trimmed = qInput.trim()
      if (trimmed !== qParam) {
        setSearchParams((prev) => {
          const next = new URLSearchParams(prev)
          if (trimmed) {
            next.set('q', trimmed)
          } else {
            next.delete('q')
          }
          next.set('page', '1')
          return next
        })
      }
    }, 400)
    return () => window.clearTimeout(timer)
  }, [qInput, qParam, setSearchParams])

  const updateParam = (key: string, value: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      if (value) {
        next.set(key, value)
      } else {
        next.delete(key)
      }
      if (key !== 'page') {
        next.set('page', '1')
      }
      return next
    })
  }

  const clearFilters = () => {
    setQInput('')
    setSearchParams({})
  }

  const ordersQuery = useQuery({
    queryKey: ['manager-orders', pageParam, statusParam, qParam, dateFromParam, dateToParam],
    queryFn: () =>
      api.getManagerOrders({
        page: pageParam,
        page_size: PAGE_SIZE,
        status: statusParam || undefined,
        q: qParam || undefined,
        date_from: dateFromParam || undefined,
        date_to: dateToParam || undefined,
      }),
  })

  const hasFilters = Boolean(qParam || statusParam || dateFromParam || dateToParam)

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Quản lý đơn hàng</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Tìm kiếm, lọc và bấm vào từng đơn để xác nhận trừ kho hoặc hủy đơn.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void ordersQuery.refetch()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Làm mới
        </Button>
      </div>

      {/* Filters */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Bộ lọc đơn hàng</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_0.9fr_0.8fr_0.8fr_auto] lg:items-end">
          <Input
            label="Tìm kiếm"
            placeholder="Mã đơn, SĐT hoặc tên khách…"
            value={qInput}
            onChange={(e) => setQInput(e.target.value)}
          />

          <Select
            label="Trạng thái"
            value={statusParam}
            onChange={(e) => updateParam('status', e.target.value)}
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              { value: 'draft', label: 'Chờ xác nhận (draft)' },
              { value: 'confirmed', label: 'Đã xác nhận (confirmed)' },
              { value: 'cancelled', label: 'Đã hủy (cancelled)' },
            ]}
          />

          <Input
            type="date"
            label="Từ ngày"
            value={dateFromParam}
            onChange={(e) => updateParam('date_from', e.target.value)}
          />

          <Input
            type="date"
            label="Đến ngày"
            value={dateToParam}
            onChange={(e) => updateParam('date_to', e.target.value)}
          />

          <Button
            variant="outline"
            disabled={!hasFilters}
            onClick={clearFilters}
            className="h-10"
          >
            <RotateCcw className="h-4 w-4" />
            Xóa bộ lọc
          </Button>
        </CardContent>
      </Card>

      {/* Orders Table */}
      <Card>
        <CardContent className="pt-5">
          {ordersQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : ordersQuery.isError ? (
            <EmptyState
              title="Không tải được danh sách đơn hàng"
              description={
                ordersQuery.error instanceof ApiError
                  ? ordersQuery.error.detail
                  : 'Vui lòng thử lại sau.'
              }
              action={
                <Button variant="outline" size="sm" onClick={() => void ordersQuery.refetch()}>
                  <RefreshCw className="h-4 w-4" />
                  Thử lại
                </Button>
              }
            />
          ) : !ordersQuery.data?.items.length ? (
            <EmptyState
              title="Không có đơn hàng phù hợp"
              description="Thử thay đổi bộ lọc trạng thái, từ khóa hoặc khoảng ngày."
              action={
                hasFilters ? (
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Xóa bộ lọc
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-4">
              <Table>
                <caption className="sr-only">Danh sách đơn hàng Tomato Farm</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Mã đơn</TableHead>
                    <TableHead scope="col">Khách hàng</TableHead>
                    <TableHead scope="col">Số dòng / Tổng kg</TableHead>
                    <TableHead scope="col">Tổng tiền</TableHead>
                    <TableHead scope="col">Trạng thái</TableHead>
                    <TableHead scope="col">Thời gian tạo</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ordersQuery.data.items.map((order) => (
                    <TableRow
                      key={order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                      className="cursor-pointer"
                    >
                      <TableCell className="font-bold">#{order.id}</TableCell>
                      <TableCell>
                        <div className="font-medium text-[var(--text-primary)]">
                          {order.customer_name || 'Khách lẻ'}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {order.customer_phone}
                        </div>
                      </TableCell>
                      <TableCell>
                        {order.items.length} dòng · <strong>{formatKg(order.quantity_kg)}</strong>
                      </TableCell>
                      <TableCell className="font-semibold">
                        {order.total_vnd > 0 ? formatVnd(order.total_vnd) : 'Chờ chốt'}
                      </TableCell>
                      <TableCell>
                        <OrderStatusBadge status={order.status} />
                      </TableCell>
                      <TableCell className="text-xs text-[var(--text-secondary)]">
                        {formatDateTime(order.created_at)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>

              {/* Pagination */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-sm">
                <span className="text-[var(--text-secondary)]">
                  Tổng <strong>{ordersQuery.data.total}</strong> đơn · Trang{' '}
                  <strong>{ordersQuery.data.page}</strong> /{' '}
                  <strong>{Math.max(1, ordersQuery.data.pages)}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pageParam <= 1}
                    onClick={() => updateParam('page', String(pageParam - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Trước
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pageParam >= Math.max(1, ordersQuery.data.pages)}
                    onClick={() => updateParam('page', String(pageParam + 1))}
                  >
                    Sau
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <OrderDetailDrawer
        orderId={selectedOrderId}
        onClose={() => setSelectedOrderId(null)}
      />
    </div>
  )
}
