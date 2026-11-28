import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { Check, Moon, RefreshCw, ShieldCheck, Sprout, Sun } from 'lucide-react'
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  Dialog,
  Drawer,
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
  useToast,
} from '@/components/ui'
import { api, ApiError, isManagerAuthenticated, type ManagerSummaryResponse } from '@/lib/api'
import { formatDateTime, formatGradeLabel, formatKg, formatVnd, formatVndPerKg } from '@/lib/format'

const SAMPLE_CHART = [
  { grade: 'Grade 1', stock: 120 },
  { grade: 'Grade 2', stock: 85 },
  { grade: 'Grade 3', stock: 60 },
]

export function DevComponentsPage() {
  const [dark, setDark] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [selectedGrade, setSelectedGrade] = useState('Grade_1')
  const [password, setPassword] = useState('')
  const [summary, setSummary] = useState<ManagerSummaryResponse | null>(null)
  const [authLoading, setAuthLoading] = useState(false)
  const { toast } = useToast()

  const inventoryQuery = useQuery({
    queryKey: ['dev-inventory'],
    queryFn: api.getInventory,
    retry: false,
  })

  const handleManagerTest = async () => {
    setAuthLoading(true)
    try {
      await api.managerLogin(password)
      const data = await api.getManagerSummary()
      setSummary(data)
      toast({
        title: 'Đăng nhập Manager thành công',
        description: `Doanh thu hôm nay: ${formatVnd(data.revenue_vnd)}`,
        variant: 'success',
      })
    } catch (err) {
      const msg = err instanceof ApiError ? err.detail : 'Không thể kết nối backend.'
      toast({ title: 'Lỗi xác thực Manager', description: msg, variant: 'error' })
    } finally {
      setAuthLoading(false)
    }
  }

  return (
    <div className={dark ? 'dark' : ''}>
      <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] transition-colors">
        <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
                <Sprout className="h-5 w-5" />
              </span>
              <div>
                <h1 className="text-base font-bold">Tomato Farm Design System</h1>
                <p className="text-xs text-[var(--text-muted)]">/dev/components · Giai đoạn (a)</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link to="/" className="px-3 py-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                Storefront
              </Link>
              <Link to="/manager" className="px-3 py-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                Manager
              </Link>
              <Button variant="outline" size="sm" onClick={() => setDark((v) => !v)}>
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {dark ? 'Light mode' : 'Dark mode'}
              </Button>
            </div>
          </div>
        </header>

        <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6">
          {/* Live Proxy & JWT Check */}
          <Card>
            <CardHeader>
              <CardTitle>Kiểm tra Vite Proxy (/api → 127.0.0.1:8000) &amp; JWT</CardTitle>
              <CardDescription>
                Gọi thử GET /api/inventory và đăng nhập Manager qua Bearer JWT.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 md:grid-cols-2">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">GET /api/inventory</span>
                  <Button variant="outline" size="sm" onClick={() => inventoryQuery.refetch()}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    Tải lại
                  </Button>
                </div>
                {inventoryQuery.isLoading ? (
                  <Skeleton className="h-24 w-full" />
                ) : inventoryQuery.isError ? (
                  <EmptyState
                    title="Chưa kết nối được Backend"
                    description={
                      inventoryQuery.error instanceof ApiError
                        ? inventoryQuery.error.detail
                        : 'Hãy bật uvicorn ở cổng 8000.'
                    }
                  />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Loại</TableHead>
                        <TableHead>Tồn kho</TableHead>
                        <TableHead>Đơn giá</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {inventoryQuery.data?.map((item) => (
                        <TableRow key={item.id}>
                          <TableCell className="font-medium">{formatGradeLabel(item.grade)}</TableCell>
                          <TableCell>{formatKg(item.stock_kg)}</TableCell>
                          <TableCell>{formatVndPerKg(item.price_per_kg)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">Manager Login + /api/manager/summary</span>
                  <Badge variant={isManagerAuthenticated() ? 'confirmed' : 'default'}>
                    {isManagerAuthenticated() ? 'Đã có JWT' : 'Chưa đăng nhập'}
                  </Badge>
                </div>
                <div className="flex gap-2">
                  <Input
                    type="password"
                    placeholder="APPLE_MANAGER_PASSWORD"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <Button onClick={handleManagerTest} loading={authLoading}>
                    <ShieldCheck className="h-4 w-4" />
                    Test JWT
                  </Button>
                </div>
                {summary && (
                  <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3 text-xs space-y-1">
                    <p>Ngày: <strong>{summary.date}</strong></p>
                    <p>Doanh thu: <strong>{formatVnd(summary.revenue_vnd)}</strong></p>
                    <p>Đơn hôm nay: <strong>{summary.orders_today}</strong> · Đơn nháp: <strong>{summary.draft_orders}</strong></p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Buttons & Badges */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Buttons</CardTitle>
                <CardDescription>Xanh lá chủ đạo, đỏ cà chua làm màu nhấn, bo góc 12px.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2.5">
                <Button variant="primary">Primary</Button>
                <Button variant="accent">Accent (Đỏ cà chua)</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="danger">Danger</Button>
                <Button size="sm" loading>Đang xử lý</Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Badges &amp; Trạng thái đơn</CardTitle>
                <CardDescription>Biến thể màu riêng cho draft, confirmed, cancelled.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Badge variant="draft">Nháp (draft)</Badge>
                <Badge variant="confirmed">
                  <Check className="h-3 w-3" />
                  Đã xác nhận (confirmed)
                </Badge>
                <Badge variant="cancelled">Đã hủy (cancelled)</Badge>
                <Badge variant="primary">Còn hàng</Badge>
                <Badge variant="accent">Bán chạy</Badge>
                <Badge variant="info">Thông tin</Badge>
                <Badge variant="outline">Outline</Badge>
              </CardContent>
            </Card>
          </div>

          {/* Inputs, Select, Dialog, Drawer, Toast */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Input &amp; Select</CardTitle>
                <CardDescription>Hỗ trợ nhãn, gợi ý và thông báo lỗi.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Input label="Số điện thoại" placeholder="0901 234 567" hint="Định dạng 10 số Việt Nam" />
                <Input label="Khối lượng (kg)" defaultValue="-5" error="Khối lượng phải lớn hơn 0." />
                <Select
                  label="Loại cà chua"
                  value={selectedGrade}
                  onChange={(e) => setSelectedGrade(e.target.value)}
                  options={[
                    { value: 'Grade_1', label: 'Grade 1 — Loại thượng hạng' },
                    { value: 'Grade_2', label: 'Grade 2 — Loại tiêu chuẩn' },
                    { value: 'Grade_3', label: 'Grade 3 — Loại chế biến' },
                  ]}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Dialog, Drawer &amp; Toast</CardTitle>
                <CardDescription>Tương tác modal, slide-over và thông báo nổi.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2.5">
                <Button onClick={() => setDialogOpen(true)}>Mở Dialog</Button>
                <Button variant="secondary" onClick={() => setDrawerOpen(true)}>Mở Drawer</Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    toast({
                      title: 'Đã xác nhận đơn #12',
                      description: 'Tồn kho đã được trừ tự động.',
                      variant: 'success',
                    })
                  }
                >
                  Toast Success
                </Button>
                <Button
                  variant="danger"
                  onClick={() =>
                    toast({
                      title: 'Không đủ tồn kho',
                      description: 'Grade 1 chỉ còn 8 kg.',
                      variant: 'error',
                    })
                  }
                >
                  Toast Error
                </Button>
              </CardContent>
              <CardFooter>
                <span className="text-xs text-[var(--text-muted)]">
                  Định dạng giờ VN: {formatDateTime(new Date())}
                </span>
              </CardFooter>
            </Card>
          </div>

          {/* Table & Recharts */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Table</CardTitle>
                <CardDescription>Hiển thị đơn hàng với format VNĐ và Asia/Ho_Chi_Minh.</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Mã đơn</TableHead>
                      <TableHead>Tổng tiền</TableHead>
                      <TableHead>Trạng thái</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow>
                      <TableCell className="font-semibold">#101</TableCell>
                      <TableCell>{formatVnd(240000)}</TableCell>
                      <TableCell><Badge variant="draft">draft</Badge></TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="font-semibold">#102</TableCell>
                      <TableCell>{formatVnd(480000)}</TableCell>
                      <TableCell><Badge variant="confirmed">confirmed</Badge></TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="font-semibold">#103</TableCell>
                      <TableCell>{formatVnd(125000)}</TableCell>
                      <TableCell><Badge variant="cancelled">cancelled</Badge></TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Recharts Preview</CardTitle>
                <CardDescription>Biểu đồ cột mẫu sử dụng biến màu từ tokens.css.</CardDescription>
              </CardHeader>
              <CardContent className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={SAMPLE_CHART}>
                    <XAxis dataKey="grade" stroke="var(--text-muted)" fontSize={12} />
                    <YAxis stroke="var(--text-muted)" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-default)',
                        borderRadius: '12px',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <Bar dataKey="stock" fill="var(--color-primary)" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Skeleton & EmptyState */}
          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Skeleton</CardTitle>
                <CardDescription>Trạng thái chờ tải dữ liệu.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-5 w-1/3" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-5/6" />
              </CardContent>
            </Card>

            <EmptyState
              title="Chưa có đơn hàng nào"
              description="Khi khách hàng đặt cà chua từ storefront hoặc trợ lý AI, đơn nháp sẽ xuất hiện tại đây."
              action={<Button size="sm">Tạo đơn mẫu</Button>}
            />
          </div>
        </main>

        <Dialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          title="Xác nhận thao tác"
          description="Ví dụ hộp thoại xác nhận cho Action Proposal của Manager."
          footer={
            <>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>Hủy</Button>
              <Button onClick={() => setDialogOpen(false)}>Xác nhận</Button>
            </>
          }
        >
          <p className="text-sm text-[var(--text-secondary)]">
            Bạn có chắc muốn xác nhận đơn hàng mẫu? Thao tác này sẽ trừ tồn kho nguyên tử.
          </p>
        </Dialog>

        <Drawer
          open={drawerOpen}
          onOpenChange={setDrawerOpen}
          title="Chi tiết ngăn kéo (Drawer)"
          description="Dùng cho giỏ hàng hoặc chi tiết đơn hàng."
          footer={<Button onClick={() => setDrawerOpen(false)}>Đóng</Button>}
        >
          <p className="text-sm text-[var(--text-secondary)]">
            Nội dung mẫu trong Drawer với bo góc và bóng đổ theo design system.
          </p>
        </Drawer>
      </div>
    </div>
  )
}
