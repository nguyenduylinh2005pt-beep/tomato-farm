import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AlertCircle, Lock, ShieldCheck } from 'lucide-react'
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
} from '@/components/ui'
import { api, ApiError, isManagerAuthenticated } from '@/lib/api'

interface LoginLocationState {
  from?: string
  sessionExpired?: boolean
}

export function ManagerLoginPage() {
  const [password, setPassword] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const state = (location.state as LoginLocationState | null) ?? null
  const authed = isManagerAuthenticated()

  const returnTo =
    state?.from && state.from.startsWith('/manager') && state.from !== '/manager/login'
      ? state.from
      : '/manager'

  const loginMutation = useMutation({
    mutationFn: api.managerLogin,
    onSuccess: () => {
      setErrorMsg(null)
      navigate(returnTo, { replace: true })
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setErrorMsg('Mật khẩu quản lý không đúng. Vui lòng thử lại.')
          return
        }
        if (err.status === 429) {
          setErrorMsg('Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau ít phút.')
          return
        }
        setErrorMsg('Không thể đăng nhập lúc này. Vui lòng thử lại.')
        return
      }
      setErrorMsg('Chưa kết nối được tới máy chủ. Vui lòng kiểm tra lại.')
    },
  })

  if (authed) {
    return <Navigate to="/manager" replace />
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (loginMutation.isPending || !password.trim()) return
    setErrorMsg(null)
    loginMutation.mutate(password)
  }

  return (
    <Card className="w-full max-w-md shadow-[var(--shadow-lg)]">
      <CardHeader className="items-center text-center">
        <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <CardTitle className="text-xl">Đăng nhập Quản lý</CardTitle>
        <CardDescription>
          Nhập mật khẩu vận hành Tomato Farm để truy cập bảng điều khiển.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {state?.sessionExpired && !errorMsg && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-draft-border)] bg-[var(--status-draft-bg)] p-3 text-xs text-[var(--status-draft-text)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Phiên đã hết hạn. Vui lòng đăng nhập lại để tiếp tục.</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            type="password"
            label="Mật khẩu Manager"
            placeholder="Nhập mật khẩu…"
            autoFocus
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-cancelled-border)] bg-[var(--status-cancelled-bg)] p-3 text-xs text-[var(--status-cancelled-text)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={loginMutation.isPending}
            disabled={loginMutation.isPending || !password.trim()}
          >
            <Lock className="h-4 w-4" />
            {loginMutation.isPending ? 'Đang xác thực…' : 'Đăng nhập'}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
