import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Activity, AlertTriangle, RefreshCw } from 'lucide-react'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  Badge,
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
import { getProductMeta } from '@/features/storefront/products.config'
import { api, type SortingEventRecord } from '@/lib/api'
import { formatDateTime, formatGradeLabel, formatKg } from '@/lib/format'

function formatAgoSeconds(seconds: number): string {
  if (seconds < 60) return `${Math.max(0, Math.round(seconds))} giây trước`
  if (seconds < 3600) return `${Math.floor(seconds / 60)} phút trước`
  return `${Math.floor(seconds / 3600)} giờ trước`
}

export function ManagerConveyorPage() {
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null)
  const [cachedEvents, setCachedEvents] = useState<SortingEventRecord[]>([])
  const [seenEventIds, setSeenEventIds] = useState<Set<string>>(() => new Set())
  const [newEventIds, setNewEventIds] = useState<Set<string>>(() => new Set())
  const initializedRef = useRef(false)
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden,
  )

  useEffect(() => {
    const onVis = () => setIsTabVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Update "x seconds ago" display every second while visible
  useEffect(() => {
    if (!isTabVisible) return
    const tick = window.setInterval(() => setNowMs(Date.now()), 1_000)
    return () => window.clearInterval(tick)
  }, [isTabVisible])

  const eventsQuery = useQuery({
    queryKey: ['manager-sorting-events'],
    queryFn: () => api.getSortingEvents(100),
    refetchInterval: autoRefresh && isTabVisible ? 6_000 : false,
    retry: 1,
  })

  useEffect(() => {
    if (!eventsQuery.data) return
    setLastRefreshedAt(new Date())
    setCachedEvents(eventsQuery.data)

    const currentIds = new Set(eventsQuery.data.map((e) => e.event_id))
    if (!initializedRef.current) {
      initializedRef.current = true
      setSeenEventIds(currentIds)
      return
    }
    const freshIds = new Set<string>()
    for (const id of currentIds) {
      if (!seenEventIds.has(id)) freshIds.add(id)
    }
    if (freshIds.size > 0) {
      setNewEventIds(freshIds)
      setSeenEventIds((prev) => new Set([...prev, ...freshIds]))
    }
  }, [eventsQuery.data]) // eslint-disable-line react-hooks/exhaustive-deps

  const events = eventsQuery.data ?? cachedEvents
  const latestEvent = events[0] ?? null
  const latestSecondsAgo = latestEvent
    ? Math.max(0, (nowMs - new Date(latestEvent.timestamp).getTime()) / 1000)
    : null
  const isRunning = latestSecondsAgo !== null && latestSecondsAgo <= 60

  const gradeSummary = useMemo(() => {
    const totals = new Map<string, number>()
    for (const ev of events) {
      totals.set(ev.grade, (totals.get(ev.grade) ?? 0) + ev.weight_kg)
    }
    return Array.from(totals.entries()).map(([grade, weightKg]) => ({
      grade,
      label: formatGradeLabel(grade),
      weight_kg: Math.round(weightKg * 1000) / 1000,
    }))
  }, [events])

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Băng chuyền phân loại</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Theo dõi tín hiệu sự kiện từ hệ thống cân/phân loại theo thời gian thực.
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
            <span>Tự làm mới 6s</span>
          </label>
          <Button variant="outline" size="sm" onClick={() => void eventsQuery.refetch()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Làm mới
          </Button>
        </div>
      </div>

      {eventsQuery.isError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--status-cancelled-border)] bg-[var(--status-cancelled-bg)] px-4 py-3 text-sm text-[var(--status-cancelled-text)]"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            Mất kết nối tới máy chủ — đang giữ dữ liệu gần nhất.
          </span>
          <Button variant="outline" size="sm" onClick={() => void eventsQuery.refetch()}>
            Thử lại
          </Button>
        </div>
      )}

      {/* Status & Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Trạng thái tín hiệu</p>
            <div className="mt-2 flex items-center gap-2">
              <Badge variant={isRunning ? 'confirmed' : 'default'}>
                <Activity className="h-3.5 w-3.5" />
                {isRunning ? 'Đang chạy' : 'Không có tín hiệu'}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              Sự kiện gần nhất:{' '}
              {latestSecondsAgo !== null ? formatAgoSeconds(latestSecondsAgo) : 'Chưa có'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Số sự kiện đang hiển thị</p>
            <p className="mt-2 text-2xl font-bold text-[var(--text-primary)]">{events.length}</p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Làm mới cuối: {lastRefreshedAt ? formatDateTime(lastRefreshedAt) : '—'}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">Tổng khối lượng (mẫu)</p>
            <p className="mt-2 text-2xl font-bold text-[var(--color-primary)]">
              {formatKg(events.reduce((s, e) => s + e.weight_kg, 0))}
            </p>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Thống kê từ {events.length} sự kiện gần nhất
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Chart + Table */}
      <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr]">
        <Card>
          <CardHeader>
            <CardTitle>Phân bổ khối lượng theo loại</CardTitle>
            <CardDescription>
              Thống kê từ {events.length} sự kiện gần nhất
            </CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {eventsQuery.isLoading && events.length === 0 ? (
              <Skeleton className="h-full w-full" />
            ) : gradeSummary.length === 0 ? (
              <EmptyState title="Chưa có dữ liệu phân loại" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={gradeSummary}>
                  <XAxis dataKey="label" stroke="var(--text-muted)" fontSize={12} />
                  <YAxis stroke="var(--text-muted)" fontSize={12} />
                  <Tooltip
                    formatter={(val: unknown) => [formatKg(Number(val)), 'Khối lượng']}
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-default)',
                      borderRadius: '12px',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <Bar dataKey="weight_kg" fill="var(--color-primary)" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Lịch sử sự kiện gần nhất</CardTitle>
            <CardDescription>Mỗi event_id chỉ cộng vào tồn kho một lần.</CardDescription>
          </CardHeader>
          <CardContent>
            {eventsQuery.isLoading && events.length === 0 ? (
              <Skeleton className="h-64 w-full" />
            ) : events.length === 0 ? (
              <EmptyState title="Chưa nhận được sự kiện nào từ băng chuyền" />
            ) : (
              <div className="max-h-96 overflow-y-auto">
                <Table>
                  <caption className="sr-only">Lịch sử sự kiện phân loại băng chuyền</caption>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Event ID</TableHead>
                      <TableHead scope="col">Loại cà chua</TableHead>
                      <TableHead scope="col">Khối lượng</TableHead>
                      <TableHead scope="col">Thời gian</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {events.map((ev) => (
                      <TableRow key={ev.event_id}>
                        <TableCell className="font-mono text-xs">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate max-w-[140px]" title={ev.event_id}>
                              {ev.event_id}
                            </span>
                            {newEventIds.has(ev.event_id) && (
                              <Badge variant="primary" className="px-1.5 py-0 text-[10px]">
                                mới
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="font-medium">
                          {getProductMeta(ev.grade).displayName}
                        </TableCell>
                        <TableCell>{formatKg(ev.weight_kg)}</TableCell>
                        <TableCell className="text-xs text-[var(--text-secondary)]">
                          {formatDateTime(ev.timestamp)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
