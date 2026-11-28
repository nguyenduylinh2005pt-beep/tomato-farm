import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { LogOut, RefreshCw, Save, ShieldCheck } from 'lucide-react'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Skeleton,
  useToast,
} from '@/components/ui'
import { api, ApiError } from '@/lib/api'

export function ManagerSettingsPage() {
  const [thresholdInput, setThresholdInput] = useState('')
  const [thresholdError, setThresholdError] = useState<string | undefined>()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { toast } = useToast()

  const settingsQuery = useQuery({
    queryKey: ['manager-settings'],
    queryFn: api.getManagerSettings,
  })

  useEffect(() => {
    if (settingsQuery.data) {
      setThresholdInput(String(settingsQuery.data.low_stock_threshold_kg))
    }
  }, [settingsQuery.data])

  const saveMutation = useMutation({
    mutationFn: (value: number) =>
      api.updateManagerSettings({ low_stock_threshold_kg: value }),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['manager-settings'] }),
        queryClient.invalidateQueries({ queryKey: ['manager-summary'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory'] }),
      ])
      toast({
        title: 'Đã lưu cài đặt',
        description: `Ngưỡng cảnh báo tồn kho mới: ${res.low_stock_threshold_kg} kg`,
        variant: 'success',
      })
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.detail : 'Không lưu được cài đặt.'
      setThresholdError(msg)
      toast({ title: 'Lỗi lưu cài đặt', description: msg, variant: 'error' })
    },
  })

  const handleSave = (e: FormEvent) => {
    e.preventDefault()
    if (saveMutation.isPending) return
    const parsed = Number.parseFloat(thresholdInput.trim())
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100_000) {
      setThresholdError('Ngưỡng cảnh báo phải lớn hơn 0 và không vượt 100.000 kg.')
      return
    }
    setThresholdError(undefined)
    saveMutation.mutate(parsed)
  }

  const handleLogout = () => {
    api.managerLogout()
    navigate('/manager/login', { replace: true })
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">Cài đặt hệ thống</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Quản lý ngưỡng cảnh báo tồn kho và phiên đăng nhập của bạn.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ngưỡng cảnh báo tồn kho thấp</CardTitle>
          <CardDescription>
            Các loại cà chua có tồn kho nhỏ hơn hoặc bằng ngưỡng này sẽ được tô màu cảnh báo ở Tổng quan và Kho.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {settingsQuery.isLoading ? (
            <Skeleton className="h-24 w-full" />
          ) : settingsQuery.isError ? (
            <EmptyState
              title="Không tải được cài đặt"
              action={
                <Button variant="outline" size="sm" onClick={() => void settingsQuery.refetch()}>
                  <RefreshCw className="h-4 w-4" />
                  Thử lại
                </Button>
              }
            />
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <Input
                type="number"
                step="0.5"
                min="0.5"
                max="100000"
                label="Ngưỡng cảnh báo (kg)"
                value={thresholdInput}
                onChange={(e) => {
                  setThresholdInput(e.target.value)
                  if (thresholdError) setThresholdError(undefined)
                }}
                error={thresholdError}
                hint="Giá trị hợp lệ từ > 0 đến 100.000 kg."
              />
              <Button type="submit" loading={saveMutation.isPending}>
                <Save className="h-4 w-4" />
                Lưu cài đặt
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Phiên đăng nhập</CardTitle>
          <CardDescription>
            Bảo mật phiên làm việc của tài khoản quản lý.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3 text-sm text-[var(--text-secondary)]">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-primary)]" />
            <p>
              Phiên đăng nhập Manager có hiệu lực tối đa <strong>8 giờ</strong>. Khi hết hạn, hệ
              thống sẽ tự động yêu cầu đăng nhập lại.
            </p>
          </div>
          <Button variant="danger" onClick={handleLogout} className="shrink-0">
            <LogOut className="h-4 w-4" />
            Đăng xuất
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
