import { useEffect, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Package,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  User,
  X,
} from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { ManagerAssistantDrawer } from '@/features/manager/assistant/ManagerAssistantDrawer'
import { api, isManagerAuthenticated } from '@/lib/api'
import { cn } from '@/lib/utils'

const THEME_KEY = 'apple_manager_theme'
const SIDEBAR_KEY = 'apple_manager_sidebar_collapsed'

function loadBoolStorage(key: string, fallback: boolean): boolean {
  if (typeof window === 'undefined') return fallback
  try {
    const val = window.localStorage.getItem(key)
    if (val === 'true') return true
    if (val === 'false') return false
    return fallback
  } catch {
    return fallback
  }
}

function saveBoolStorage(key: string, value: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(key, String(value))
  } catch {
    // Ignore storage errors.
  }
}

const NAV_ITEMS = [
  { to: '/manager', label: 'Tổng quan', icon: LayoutDashboard, end: true },
  { to: '/manager/orders', label: 'Đơn hàng', icon: ReceiptText, end: false },
  { to: '/manager/inventory', label: 'Kho & Sản phẩm', icon: Package, end: false },
  { to: '/manager/conveyor', label: 'Băng chuyền', icon: Activity, end: false },
  { to: '/manager/messages', label: 'Tin nhắn', icon: MessageSquare, end: false },
  { to: '/manager/settings', label: 'Cài đặt', icon: Settings, end: false },
]

export function ManagerLayout() {
  const [dark, setDark] = useState<boolean>(() => loadBoolStorage(THEME_KEY, true))
  const [collapsed, setCollapsed] = useState<boolean>(() => loadBoolStorage(SIDEBAR_KEY, false))
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [isTabVisible, setIsTabVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : !document.hidden,
  )

  const navigate = useNavigate()
  const location = useLocation()
  const isLoginPage = location.pathname === '/manager/login'
  const authed = isManagerAuthenticated()

  useEffect(() => {
    saveBoolStorage(THEME_KEY, dark)
  }, [dark])

  useEffect(() => {
    saveBoolStorage(SIDEBAR_KEY, collapsed)
  }, [collapsed])

  useEffect(() => {
    setMobileNavOpen(false)
    setAvatarMenuOpen(false)
  }, [location.pathname])

  useEffect(() => {
    const onVis = () => setIsTabVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const unreadQuery = useQuery({
    queryKey: ['manager-unread-count'],
    queryFn: api.getManagerUnreadCount,
    enabled: authed && !isLoginPage && isTabVisible,
    refetchInterval: isTabVisible ? 30_000 : false,
    retry: false,
  })

  const unreadCount = unreadQuery.data?.unread_count ?? 0

  const handleSearch = (e: FormEvent) => {
    e.preventDefault()
    const term = searchQuery.trim()
    navigate(term ? `/manager/orders?q=${encodeURIComponent(term)}` : '/manager/orders')
  }

  const handleLogout = () => {
    api.managerLogout()
    navigate('/manager/login', { replace: true })
  }

  if (isLoginPage || !authed) {
    return (
      <div className={dark ? 'dark' : ''}>
        <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
          <div className="flex items-center justify-between px-4 py-3 sm:px-6">
            <Link to="/" className="text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
              ← Về trang bán hàng
            </Link>
            <Button
              variant="outline"
              size="icon"
              aria-label="Đổi giao diện sáng tối"
              onClick={() => setDark((v) => !v)}
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
          </div>
          <main className="flex flex-1 items-center justify-center px-4 py-8">
            <Outlet />
          </main>
        </div>
      </div>
    )
  }

  const sidebarContent = (isMobile: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-[var(--border-default)] px-4">
        <Link
          to="/manager"
          className="flex items-center gap-2.5 font-bold text-base text-[var(--text-primary)] overflow-hidden"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
            <ShieldCheck className="h-5 w-5" />
          </span>
          {(!collapsed || isMobile) && <span className="truncate">Tomato Manager</span>}
        </Link>

        {isMobile ? (
          <button
            type="button"
            aria-label="Đóng menu"
            onClick={() => setMobileNavOpen(false)}
            className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
            onClick={() => setCollapsed((v) => !v)}
            className="hidden lg:inline-flex rounded-[var(--radius-sm)] p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav aria-label="Điều hướng quản lý" className="flex-1 space-y-1 p-3">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon
          const showLabel = !collapsed || isMobile
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              title={!showLabel ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-[var(--color-primary-soft)] text-[var(--color-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]',
                  !showLabel && 'justify-center px-2',
                )
              }
            >
              <Icon className="h-5 w-5 shrink-0" />
              {showLabel && <span className="truncate">{item.label}</span>}
              {showLabel && item.to === '/manager/messages' && unreadCount > 0 && (
                <Badge variant="accent" className="ml-auto px-1.5 py-0 text-[10px]">
                  {unreadCount}
                </Badge>
              )}
            </NavLink>
          )
        })}
      </nav>

      <div className="border-t border-[var(--border-default)] p-3">
        <Link
          to="/"
          title={collapsed && !isMobile ? 'Xem Storefront' : undefined}
          className={cn(
            'flex items-center gap-2 rounded-[var(--radius-md)] px-3 py-2 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]',
            collapsed && !isMobile && 'justify-center px-2',
          )}
        >
          <span>{collapsed && !isMobile ? 'Shop' : '← Xem trang bán hàng'}</span>
        </Link>
      </div>
    </div>
  )

  return (
    <div className={dark ? 'dark' : ''}>
      <div className="min-h-screen flex bg-[var(--bg-page)] text-[var(--text-primary)]">
        {/* Desktop Sidebar (>= 1024px) */}
        <aside
          className={cn(
            'hidden lg:flex shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--bg-surface)] transition-all duration-200',
            collapsed ? 'w-[72px]' : 'w-60',
          )}
        >
          {sidebarContent(false)}
        </aside>

        {/* Mobile/Tablet Sidebar Drawer (< 1024px) */}
        {mobileNavOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              aria-hidden="true"
              onClick={() => setMobileNavOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            />
            <aside className="relative z-10 flex h-full w-64 flex-col border-r border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)]">
              {sidebarContent(true)}
            </aside>
          </div>
        )}

        {/* Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                type="button"
                aria-label="Mở menu điều hướng"
                onClick={() => setMobileNavOpen(true)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] lg:hidden cursor-pointer"
              >
                <Menu className="h-5 w-5" />
              </button>

              <form onSubmit={handleSearch} className="w-full max-w-md">
                <div className="relative">
                  <Search
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                  />
                  <input
                    type="search"
                    aria-label="Tìm nhanh đơn hàng"
                    placeholder="Tìm mã đơn, SĐT hoặc tên khách rồi Enter…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:bg-[var(--bg-surface)] focus:outline-none focus:shadow-[var(--ring-focus)]"
                  />
                </div>
              </form>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                aria-label="Mở trợ lý Manager AI"
                onClick={() => setAssistantOpen(true)}
                className="gap-1.5"
              >
                <Bot className="h-4 w-4 text-[var(--color-primary)]" />
                <span className="hidden sm:inline">Trợ lý AI</span>
              </Button>

              <Button
                variant="outline"
                size="icon"
                aria-label={`Tin nhắn chưa đọc (${unreadCount})`}
                onClick={() => navigate('/manager/messages')}
                className="relative"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-accent)] px-1 text-[10px] font-bold text-[var(--color-accent-fg)]">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Button>

              <Button
                variant="outline"
                size="icon"
                aria-label="Đổi giao diện sáng tối"
                onClick={() => setDark((v) => !v)}
              >
                {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>

              <div className="relative">
                <Button
                  variant="outline"
                  size="sm"
                  aria-expanded={avatarMenuOpen}
                  onClick={() => setAvatarMenuOpen((v) => !v)}
                  className="gap-2"
                >
                  <User className="h-4 w-4" />
                  <span className="hidden sm:inline">Quản lý</span>
                </Button>
                {avatarMenuOpen && (
                  <div className="absolute right-0 mt-2 w-44 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-lg)]">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-sm font-medium text-[var(--status-cancelled-text)] hover:bg-[var(--status-cancelled-bg)] cursor-pointer"
                    >
                      <LogOut className="h-4 w-4" />
                      Đăng xuất
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
            <Outlet />
          </main>
        </div>

        {/* Bottom-right FAB for Manager AI */}
        {!assistantOpen && (
          <button
            type="button"
            aria-label="Mở trợ lý Manager AI"
            onClick={() => setAssistantOpen(true)}
            className="fixed bottom-4 right-4 z-40 flex h-13 w-13 items-center justify-center rounded-full bg-[var(--color-primary)] text-[var(--color-primary-fg)] shadow-[var(--shadow-lg)] transition-transform hover:scale-105 hover:bg-[var(--color-primary-hover)] cursor-pointer"
          >
            <Bot className="h-6 w-6" />
          </button>
        )}

        <ManagerAssistantDrawer
          open={assistantOpen}
          onClose={() => setAssistantOpen(false)}
        />
      </div>
    </div>
  )
}
