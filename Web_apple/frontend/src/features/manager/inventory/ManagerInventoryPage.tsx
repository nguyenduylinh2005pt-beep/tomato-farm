import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { History, Pencil, RefreshCw } from 'lucide-react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  Drawer,
  EmptyState,
  Input,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  useToast,
} from '@/components/ui'
import { getProductMeta } from '@/features/storefront/products.config'
import { api, ApiError, type InventoryItem } from '@/lib/api'
import { formatDateTime, formatGradeLabel, formatKg, formatVnd, formatVndPerKg } from '@/lib/format'

export function ManagerInventoryPage() {
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null)
  const [newPriceInput, setNewPriceInput] = useState('')
  const [priceError, setPriceError] = useState<string | undefined>()
  const [historyGrade, setHistoryGrade] = useState<string | null>(null)

  const queryClient = useQueryClient()
  const { toast } = useToast()

  const inventoryQuery = useQuery({
    queryKey: ['inventory'],
    queryFn: api.getInventory,
  })

  const settingsQuery = useQuery({
    queryKey: ['manager-settings'],
    queryFn: api.getManagerSettings,
  })

  const historyQuery = useQuery({
    queryKey: ['manager-price-history', historyGrade],
    queryFn: () => api.getPriceHistory(historyGrade!, 50),
    enabled: historyGrade !== null,
  })

  const thresholdKg = settingsQuery.data?.low_stock_threshold_kg ?? 20

  const priceMutation = useMutation({
    mutationFn: ({ grade, newPrice }: { grade: string; newPrice: number }) =>
      api.updateGradePrice(grade, newPrice),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
        queryClient.invalidateQueries({ queryKey: ['manager-price-history', res.grade] }),
        queryClient.invalidateQueries({ queryKey: ['manager-summary'] }),
      ])
      toast({
        title: `Đã cập nhật giá ${getProductMeta(res.grade).displayName}`,
        description: `Giá mới: ${formatVndPerKg(res.price_per_kg)}`,
        variant: 'success',
      })
      setEditingItem(null)
    },
    onError: (err) => {
      setPriceError(err instanceof ApiError ? err.detail : 'Không thể cập nhật giá lúc này.')
    },
  })

  const openEditPrice = (item: InventoryItem) => {
    setEditingItem(item)
    setNewPriceInput(item.price_per_kg > 0 ? String(Math.round(item.price_per_kg)) : '')
    setPriceError(undefined)
  }

  const parsedNewPrice = Number.parseInt(newPriceInput.trim(), 10)
  const isValidPreview =
    editingItem !== null &&
    Number.isInteger(parsedNewPrice) &&
    parsedNewPrice > 0 &&
    parsedNewPrice !== Math.round(editingItem.price_per_kg)

  const handleSavePrice = (e: FormEvent) => {
    e.preventDefault()
    if (!editingItem || priceMutation.isPending) return
    if (!/^\d+$/.test(newPriceInput.trim()) || !Number.isFinite(parsedNewPrice) || parsedNewPrice <= 0) {
      setPriceError('Giá mới phải là số nguyên dương lớn hơn 0.')
      return
    }
    if (parsedNewPrice > 1_000_000_000) {
      setPriceError('Giá mới không vượt quá 1.000.000.000 đ/kg.')
      return
    }
    if (parsedNewPrice === Math.round(editingItem.price_per_kg)) {
      setPriceError('Giá mới phải khác giá hiện tại.')
      return
    }
    setPriceError(undefined)
    priceMutation.mutate({ grade: editingItem.grade, newPrice: parsedNewPrice })
  }

  const getStatusBadge = (stockKg: number) => {
    if (stockKg <= 0) return <Badge variant="cancelled">Hết</Badge>
    if (stockKg <= thresholdKg) return <Badge variant="draft">Sắp hết</Badge>
    return <Badge variant="confirmed">Đủ</Badge>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Kho &amp; Sản phẩm</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Tồn kho được cập nhật tự động từ băng chuyền và xác nhận đơn hàng. Ngưỡng cảnh báo hiện tại: ≤ {formatKg(thresholdKg)}.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void inventoryQuery.refetch()}>
          <RefreshCw className="h-3.5 w-3.5" />
          Làm mới
        </Button>
      </div>

      {/* Inventory Table */}
      <Card>
        <CardHeader>
          <CardTitle>Bảng tồn kho &amp; đơn giá</CardTitle>
          <CardDescription>
            Bấm &ldquo;Sửa giá&rdquo; để cập nhật giá bán, hoặc &ldquo;Lịch sử giá&rdquo; để xem các lần thay đổi.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {inventoryQuery.isLoading ? (
            <Skeleton className="h-44 w-full" />
          ) : inventoryQuery.isError ? (
            <EmptyState
              title="Không tải được dữ liệu tồn kho"
              description={
                inventoryQuery.error instanceof ApiError
                  ? inventoryQuery.error.detail
                  : 'Vui lòng thử lại.'
              }
              action={
                <Button variant="outline" size="sm" onClick={() => void inventoryQuery.refetch()}>
                  <RefreshCw className="h-4 w-4" />
                  Thử lại
                </Button>
              }
            />
          ) : !inventoryQuery.data?.length ? (
            <EmptyState title="Chưa có sản phẩm nào trong kho" />
          ) : (
            <Table>
              <caption className="sr-only">Danh sách tồn kho và đơn giá theo loại cà chua</caption>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col">Loại cà chua</TableHead>
                  <TableHead scope="col">Tồn kho</TableHead>
                  <TableHead scope="col">Giá / kg</TableHead>
                  <TableHead scope="col">Trạng thái</TableHead>
                  <TableHead scope="col">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {inventoryQuery.data.map((item) => {
                  const meta = getProductMeta(item.grade)
                  return (
                    <TableRow key={item.grade}>
                      <TableCell>
                        <div className="font-semibold text-[var(--text-primary)]">
                          {meta.displayName}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">{item.grade}</div>
                      </TableCell>
                      <TableCell className="font-semibold">{formatKg(item.stock_kg)}</TableCell>
                      <TableCell>
                        {item.price_per_kg > 0
                          ? formatVndPerKg(item.price_per_kg)
                          : 'Chưa cấu hình'}
                      </TableCell>
                      <TableCell>{getStatusBadge(item.stock_kg)}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openEditPrice(item)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Sửa giá
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setHistoryGrade(item.grade)}
                          >
                            <History className="h-3.5 w-3.5" />
                            Lịch sử giá
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Inventory Bar Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Biểu đồ tồn kho theo loại</CardTitle>
          <CardDescription>
            Cột màu đỏ cảnh báo các loại có tồn kho ≤ {formatKg(thresholdKg)}.
          </CardDescription>
        </CardHeader>
        <CardContent className="h-64">
          {inventoryQuery.isLoading ? (
            <Skeleton className="h-full w-full" />
          ) : !inventoryQuery.data?.length ? (
            <EmptyState title="Chưa có dữ liệu biểu đồ" />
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

      {/* Edit Price Dialog */}
      <Dialog
        open={editingItem !== null}
        onOpenChange={(open) => {
          if (!open && !priceMutation.isPending) setEditingItem(null)
        }}
        title={
          editingItem
            ? `Cập nhật giá ${getProductMeta(editingItem.grade).displayName}`
            : 'Cập nhật giá'
        }
        description="Giá mới áp dụng cho đơn xác nhận sau này; không làm đổi các đơn đã xác nhận trước đó."
        footer={
          <>
            <Button
              variant="outline"
              disabled={priceMutation.isPending}
              onClick={() => setEditingItem(null)}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              form="edit-price-form"
              loading={priceMutation.isPending}
              disabled={priceMutation.isPending}
            >
              Xác nhận đổi giá
            </Button>
          </>
        }
      >
        {editingItem && (
          <form id="edit-price-form" onSubmit={handleSavePrice} className="space-y-4">
            <Input
              label="Giá mới (đ/kg)"
              type="number"
              min={1}
              step={1000}
              required
              autoFocus
              value={newPriceInput}
              onChange={(e) => {
                setNewPriceInput(e.target.value)
                if (priceError) setPriceError(undefined)
              }}
              error={priceError}
            />
            {isValidPreview && (
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-2.5 text-sm font-semibold text-[var(--text-primary)]">
                Thay đổi: {formatVnd(editingItem.price_per_kg)} → {formatVnd(parsedNewPrice)}
              </div>
            )}
          </form>
        )}
      </Dialog>

      {/* Price History Drawer */}
      <Drawer
        open={historyGrade !== null}
        onOpenChange={(open) => {
          if (!open) setHistoryGrade(null)
        }}
        title={
          historyGrade
            ? `Lịch sử giá · ${getProductMeta(historyGrade).displayName}`
            : 'Lịch sử giá'
        }
        description="Các lần điều chỉnh đơn giá đã được ghi nhận."
      >
        {historyQuery.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : historyQuery.isError ? (
          <EmptyState
            title="Không tải được lịch sử giá"
            action={
              <Button variant="outline" size="sm" onClick={() => void historyQuery.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : !historyQuery.data?.length ? (
          <EmptyState
            title="Chưa có thay đổi giá nào"
            description="Lịch sử sẽ tự động ghi lại mỗi khi bạn cập nhật giá mới."
          />
        ) : (
          <ul className="space-y-3">
            {historyQuery.data.map((row) => (
              <li
                key={row.id}
                className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3.5 text-sm"
              >
                <div className="font-semibold text-[var(--text-primary)]">
                  {formatVnd(row.old_price)} → {formatVnd(row.new_price)}
                </div>
                <div className="mt-1 text-xs text-[var(--text-secondary)]">
                  {formatDateTime(row.changed_at)} · Người đổi: {row.changed_by}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Drawer>
    </div>
  )
}
