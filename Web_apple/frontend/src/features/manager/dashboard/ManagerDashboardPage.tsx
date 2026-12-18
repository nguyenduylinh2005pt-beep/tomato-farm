import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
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
import { api, ApiError } from '@/lib/api'
import { formatDateTime, formatGradeLabel, formatKg, formatVnd } from '@/lib/format'

function getVnDateString(offsetDays = 0): string {
  const target = new Date(Date.now() + offsetDays * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target)
}

function formatDeltaPercent(todayVal: number, yesterdayVal: number): string {
  if (!Number.isFinite(yesterdayVal) || yesterdayVal === 0) return '—'
  const pct = ((todayVal - yesterdayVal) / yesterdayVal) * 100
  const rounded = Math.round(pct * 10) / 10
  return `${rounded > 0 ? '+' : ''}${rounded}% so với hôm qua`
}

function formatCompactVnd(value: number): string {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1).replace('.', ',')}tr`
  }
  if (value >= 1_000) {
    return `${Math.round(value / 1_000)}k`
  }
  return String(value)
}

export function ManagerDashboardPage() {
  const [revenueDays, setRevenueDays] = useState<7 | 30>(7)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null)
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden,
  )

  useEffect(() => {
    const onVis = () => setIsTabVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const todayStr = getVnDateString(0)
  const yesterdayStr = getVnDateString(-1)
  const pollInterval = autoRefresh && isTabVisible ? 30_000 : false

  const summaryToday = useQuery({
    queryKey: ['manager-summary', todayStr],
    queryFn: () => api.getManagerSummary(todayStr),
    refetchInterval: pollInterval,
  })

  const summaryYesterday = useQuery({
    queryKey: ['manager-summary', yesterdayStr],
    queryFn: () => api.getManagerSummary(yesterdayStr),
  })

  const revenueQuery = useQuery({
    queryKey: ['manager-revenue', revenueDays],
    queryFn: () => api.getRevenueAnalytics(revenueDays),
  })

  const inventoryQuery = useQuery({
    queryKey: ['inventory'],
    queryFn: api.getInventory,
  })

  const recentOrdersQuery = useQuery({
    queryKey: ['manager-recent-orders'],
    queryFn: () => api.getManagerOrders({ page: 1, page_size: 5 }),
    refetchInterval: pollInterval,
  })

  const thresholdKg = summaryToday.data?.low_stock_threshold_kg ?? 20

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Tổng quan vận hành</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Theo dõi doanh thu, đơn hàng, tồn kho và cảnh báo trong ngày ({todayStr}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="h-3.5 w-3.5 accent-[var(--color-primary)]"
            />
            <span>Tự làm mới 30s</span>
          </label>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              void summaryToday.refetch()
              void recentOrdersQuery.refetch()
              void inventoryQuery.refetch()
              void revenueQuery.refetch()
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Làm mới
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      {summaryToday.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      ) : summaryToday.isError ? (
        <EmptyState
          title="Không tải được chỉ số tổng quan"
          description={
            summaryToday.error instanceof ApiError
              ? summaryToday.error.detail
              : 'Vui lòng thử lại.'
          }
          action={
            <Button variant="outline" size="sm" onClick={() => void summaryToday.refetch()}>
              <RefreshCw className="h-4 w-4" />
              Thử lại
            </Button>
          }
        />
      ) : summaryToday.data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">Doanh thu hôm nay</p>
              <p className="mt-2 text-2xl font-bold text-[var(--color-primary)]">
                {formatVnd(summaryToday.data.revenue_vnd)}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {summaryYesterday.data
                  ? formatDeltaPercent(
                      summaryToday.data.revenue_vnd,
                      summaryYesterday.data.revenue_vnd,
                    )
                  : '—'}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">Đơn hôm nay</p>
              <p className="mt-2 text-2xl font-bold text-[var(--text-primary)]">
                {summaryToday.data.orders_today}
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                {summaryYesterday.data
                  ? formatDeltaPercent(
                      summaryToday.data.orders_today,
                      summaryYesterday.data.orders_today,
                    )
                  : '—'}
              </p>
            </CardContent>
          </Card>

          <Link to="/manager/orders?status=draft" className="block">
            <Card className="h-full transition-colors hover:border-[var(--color-primary)]">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">Đơn chờ xác nhận</p>
                  <ArrowRight className="h-4 w-4 text-[var(--text-muted)]" />
                </div>
                <p className="mt-2 text-2xl font-bold text-[var(--status-draft-text)]">
                  {summaryToday.data.draft_orders}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  {summaryYesterday.data
                    ? formatDeltaPercent(
                        summaryToday.data.draft_orders,
                        summaryYesterday.data.draft_orders,
                      )
                    : '—'}
                </p>
              </CardContent>
            </Card>
          </Link>

          <Link to="/manager/inventory" className="block">
            <Card className="h-full transition-colors hover:border-[var(--color-primary)]">
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">Tồn kho thấp</p>
                  <ArrowRight className="h-4 w-4 text-[var(--text-muted)]" />
                </div>
                <p className="mt-2 text-2xl font-bold text-[var(--color-accent)]">
                  {summaryToday.data.low_stock_count}
                </p>
                <p className="mt-1 text-xs text-[var(--text-muted)]">
                  Ngưỡng cảnh báo ≤ {formatKg(summaryToday.data.low_stock_threshold_kg)}
                </p>
              </CardContent>
            </Card>
          </Link>
        </div>
      ) : null}

      {/* Đồ án 2 resources */}
      <Card>
        <CardHeader>
          <CardTitle>Tài liệu và mô hình AI – Đồ án 2</CardTitle>
          <CardDescription>
            Tập hợp mã nguồn phần mềm, phần cứng và mô hình phân loại cà chua trong cùng một nơi.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-3">
            <a
              href="https://github.com/JoshuaKimmich-Vn/tomato-farm"
              target="_blank"
              rel="noreferrer"
              className="group rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--color-primary)]"
            >
              <p className="text-sm font-semibold text-[var(--text-primary)]">Mã nguồn Website Tomato Farm</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">React, TypeScript, FastAPI và SQLite</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)]">
                Mở repository <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </a>
            <a
              href="https://github.com/loc501122-design/tomato-sorting-ai-esp32"
              target="_blank"
              rel="noreferrer"
              className="group rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--color-primary)]"
            >
              <p className="text-sm font-semibold text-[var(--text-primary)]">Mã nguồn AI và ESP32</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">Chương trình nhận diện và điều khiển bộ phân loại</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)]">
                Mở repository <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </a>
            <a
              href="https://github.com/nguyenduylinh2005pt-beep/tomato-farm/blob/main/Phan_ben_hardware/doan2/doan2/tomato_model.keras"
              target="_blank"
              rel="noreferrer"
              className="group rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 transition-colors hover:border-[var(--color-primary)]"
            >
              <p className="text-sm font-semibold text-[var(--text-primary)]">Mô hình AI tomato_model.keras</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">Mô hình phân loại 4 nhãn: chín, xanh, già/chế biến và hỏng</p>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-primary)]">
                Xem file mô hình <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </a>
          </div>
        </CardContent>
      </Card>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Doanh thu theo ngày</CardTitle>
                <CardDescription>Đơn đã xác nhận ({revenueDays} ngày gần nhất)</CardDescription>
              </div>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant={revenueDays === 7 ? 'primary' : 'outline'}
                  onClick={() => setRevenueDays(7)}
                >
                  7 ngày
                </Button>
                <Button
                  size="sm"
                  variant={revenueDays === 30 ? 'primary' : 'outline'}
                  onClick={() => setRevenueDays(30)}
                >
                  30 ngày
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="h-64">
            {revenueQuery.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : revenueQuery.isError ? (
              <EmptyState
                title="Không tải được biểu đồ doanh thu"
                action={
                  <Button variant="outline" size="sm" onClick={() => void revenueQuery.refetch()}>
                    Thử lại
                  </Button>
                }
              />
            ) : !revenueQuery.data?.series.length ? (
              <EmptyState title="Chưa có dữ liệu doanh thu" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueQuery.data.series}>
                  <XAxis
                    dataKey="date"
                    stroke="var(--text-muted)"
                    fontSize={11}
                    tickFormatter={(v: string) => v.slice(5)}
                  />
                  <YAxis
                    stroke="var(--text-muted)"
                    fontSize={11}
                    tickFormatter={(v: number) => formatCompactVnd(v)}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [formatVnd(Number(val)), 'Doanh thu']}
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      borderRadius: '12px',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <Bar dataKey="revenue_vnd" fill="var(--color-primary)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tồn kho theo loại cà chua</CardTitle>
            <CardDescription>
              Màu đỏ cảnh báo các loại ≤ {formatKg(thresholdKg)}
            </CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {inventoryQuery.isLoading ? (
              <Skeleton className="h-full w-full" />
            ) : inventoryQuery.isError ? (
              <EmptyState
                title="Không tải được tồn kho"
                action={
                  <Button variant="outline" size="sm" onClick={() => void inventoryQuery.refetch()}>
                    Thử lại
                  </Button>
                }
              />
            ) : !inventoryQuery.data?.length ? (
              <EmptyState title="Chưa có mã cà chua trong kho" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={inventoryQuery.data.map((item) => ({
                    ...item,
                    label: formatGradeLabel(item.grade),
                  }))}
                >
                  <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} />
                  <Tooltip
                    formatter={(val: unknown) => [formatKg(Number(val)), 'Tồn kho']}
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      borderRadius: '12px',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <Bar dataKey="stock_kg" radius={[8, 8, 0, 0]}>
                    {inventoryQuery.data.map((entry) => (
                      <Cell
                        key={entry.grade}
                        fill={
                          entry.stock_kg <= thresholdKg
                            ? 'var(--color-accent)'
                            : 'var(--color-primary)'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Orders & Low Stock Alerts */}
      <div className="grid gap-6 lg:grid-cols-[1.4fr_0.6fr]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle>Đơn hàng gần đây</CardTitle>
                <CardDescription>5 đơn mới nhất · bấm để mở chi tiết &amp; xử lý</CardDescription>
              </div>
              <Link to="/manager/orders">
                <Button variant="outline" size="sm">Xem tất cả</Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            {recentOrdersQuery.isLoading ? (
              <Skeleton className="h-44 w-full" />
            ) : recentOrdersQuery.isError ? (
              <EmptyState
                title="Không tải được đơn hàng gần đây"
                action={
                  <Button variant="outline" size="sm" onClick={() => void recentOrdersQuery.refetch()}>
                    Thử lại
                  </Button>
                }
              />
            ) : !recentOrdersQuery.data?.items.length ? (
              <EmptyState title="Chưa có đơn hàng nào" />
            ) : (
              <Table>
                <caption className="sr-only">5 đơn hàng gần nhất</caption>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Mã đơn</TableHead>
                    <TableHead scope="col">Khách hàng</TableHead>
                    <TableHead scope="col">Tổng kg</TableHead>
                    <TableHead scope="col">Trạng thái</TableHead>
                    <TableHead scope="col">Thời gian</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recentOrdersQuery.data.items.map((order) => (
                    <TableRow
                      key={order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                      className="cursor-pointer"
                    >
                      <TableCell className="font-semibold">#{order.id}</TableCell>
                      <TableCell>
                        <div className="text-sm font-medium">{order.customer_name || 'Khách lẻ'}</div>
                        <div className="text-xs text-[var(--text-muted)]">{order.customer_phone}</div>
                      </TableCell>
                      <TableCell>{formatKg(order.quantity_kg)}</TableCell>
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
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Cảnh báo sắp hết hàng</CardTitle>
            <CardDescription>Các loại dưới ngưỡng {formatKg(thresholdKg)}</CardDescription>
          </CardHeader>
          <CardContent>
            {summaryToday.isLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : !summaryToday.data?.low_stock_items.length ? (
              <EmptyState
                title="Tồn kho ổn định"
                description="Không có loại cà chua nào dưới ngưỡng cảnh báo."
              />
            ) : (
              <ul className="space-y-2.5">
                {summaryToday.data.low_stock_items.map((item) => (
                  <li key={item.grade}>
                    <Link
                      to="/manager/inventory"
                      className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--status-cancelled-border)] bg-[var(--status-cancelled-bg)] px-3.5 py-2.5 text-sm transition-opacity hover:opacity-90"
                    >
                      <span className="flex items-center gap-2 font-semibold text-[var(--status-cancelled-text)]">
                        <AlertTriangle className="h-4 w-4" />
                        {formatGradeLabel(item.grade)}
                      </span>
                      <span className="font-bold text-[var(--status-cancelled-text)]">
                        {formatKg(item.stock_kg)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <OrderDetailDrawer
        orderId={selectedOrderId}
        onClose={() => setSelectedOrderId(null)}
      />
    </div>
  )
}
