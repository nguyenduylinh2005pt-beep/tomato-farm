import { useEffect, useState, type FormEvent } from 'react'
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Menu, Phone, Search, ShieldCheck, ShoppingCart, Sprout, Truck, X } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import { CartProvider, useCart } from '@/features/storefront/cart.context'
import { CartDrawer } from '@/features/storefront/CartDrawer'
import { StorefrontChatWidget } from '@/features/chat/StorefrontChatWidget'

function StorefrontShell() {
  const { totalCount, openCart } = useCart()
  const [searchParams] = useSearchParams()
  const [searchValue, setSearchValue] = useState(searchParams.get('q') ?? '')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    setSearchValue(searchParams.get('q') ?? '')
  }, [searchParams])

  useEffect(() => {
    setMobileMenuOpen(false)
  }, [location.pathname])

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = searchValue.trim()
    navigate(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : '/')
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/95 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          {/* Row 1: Logo + Desktop Search + Actions */}
          <div className="flex h-16 items-center justify-between gap-3">
            <Link
              to="/"
              className="flex shrink-0 items-center gap-2.5 text-lg font-bold text-[var(--text-primary)] focus-visible:outline-none focus-visible:shadow-[var(--ring-focus)] rounded-[var(--radius-sm)]"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]">
                <Sprout className="h-5 w-5" />
              </span>
              <span>Tomato Farm</span>
            </Link>

            <form onSubmit={handleSearchSubmit} className="hidden md:flex flex-1 max-w-md">
              <div className="relative w-full">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                />
                <input
                  type="search"
                  aria-label="Tìm kiếm loại cà chua"
                  placeholder="Tìm cà chua chín, cà chua xanh, chế biến…"
                  value={searchValue}
                  onChange={(e) => {
                    const next = e.target.value
                    setSearchValue(next)
                    if (location.pathname === '/') {
                      navigate(next.trim() ? `/?q=${encodeURIComponent(next.trim())}` : '/', {
                        replace: true,
                      })
                    }
                  }}
                  className="h-10 w-full rounded-[var(--radius-full)] border border-[var(--border-default)] bg-[var(--bg-subtle)] pl-9 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:bg-[var(--bg-surface)] focus:outline-none focus:shadow-[var(--ring-focus)]"
                />
              </div>
            </form>

            <div className="flex items-center gap-2">
              <Link
                to="/orders/lookup"
                className="hidden sm:inline-flex items-center rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
              >
                Tra cứu đơn
              </Link>

              <Button
                variant="outline"
                size="md"
                onClick={openCart}
                aria-label={`Mở giỏ hàng, hiện có ${totalCount} sản phẩm`}
                className="relative"
              >
                <ShoppingCart className="h-4 w-4 text-[var(--color-primary)]" />
                <span className="hidden sm:inline">Giỏ hàng</span>
                {totalCount > 0 && (
                  <Badge variant="accent" className="px-1.5 py-0 text-[11px] leading-4">
                    {totalCount}
                  </Badge>
                )}
              </Button>

              <button
                type="button"
                aria-label={mobileMenuOpen ? 'Đóng menu' : 'Mở menu'}
                aria-expanded={mobileMenuOpen}
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] sm:hidden cursor-pointer"
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
            </div>
          </div>

          {/* Row 2 on Mobile: Compact Search */}
          <form onSubmit={handleSearchSubmit} className="pb-3 md:hidden">
            <div className="relative w-full">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="search"
                aria-label="Tìm kiếm loại cà chua"
                placeholder="Tìm cà chua chín, cà chua xanh…"
                value={searchValue}
                onChange={(e) => {
                  const next = e.target.value
                  setSearchValue(next)
                  if (location.pathname === '/') {
                    navigate(next.trim() ? `/?q=${encodeURIComponent(next.trim())}` : '/', {
                      replace: true,
                    })
                  }
                }}
                className="h-10 w-full rounded-[var(--radius-full)] border border-[var(--border-default)] bg-[var(--bg-subtle)] pl-9 pr-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--color-primary)] focus:bg-[var(--bg-surface)] focus:outline-none focus:shadow-[var(--ring-focus)]"
              />
            </div>
          </form>

          {/* Mobile Menu Drawer-like dropdown */}
          {mobileMenuOpen && (
            <nav className="border-t border-[var(--border-default)] py-3 sm:hidden flex flex-col gap-1">
              <Link
                to="/"
                className="rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                Trang chủ
              </Link>
              <Link
                to="/orders/lookup"
                className="rounded-[var(--radius-md)] px-3 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)]"
              >
                Tra cứu đơn hàng
              </Link>
            </nav>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>

      <footer className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] mt-10">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-8 sm:grid-cols-3 sm:px-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
              <Sprout className="h-5 w-5 text-[var(--color-primary)]" />
              <span>Tomato Farm</span>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Cà chua tươi phân loại trực tiếp tại vườn theo tiêu chuẩn từng hạng, cân đo minh bạch.
            </p>
          </div>

          <div className="space-y-2 text-sm">
            <h3 className="font-semibold text-[var(--text-primary)]">Liên hệ</h3>
            <p className="flex items-center gap-2 text-[var(--text-secondary)]">
              <Phone className="h-4 w-4 text-[var(--color-primary)]" />
              Hotline: 0901 234 567 (07:00 – 19:00)
            </p>
            <p className="text-[var(--text-secondary)]">
              Địa chỉ: Vườn Cà Chua Công Nghệ Cao, Lâm Đồng
            </p>
          </div>

          <div className="space-y-2 text-sm">
            <h3 className="font-semibold text-[var(--text-primary)]">Chính sách</h3>
            <ul className="space-y-1.5 text-[var(--text-secondary)]">
              <li className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-[var(--color-primary)]" />
                Giao nhanh trong ngày, kiểm tra khi nhận hàng
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--color-primary)]" />
                Đổi trả trong 24h nếu cà chua dập hỏng
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-[var(--border-default)] py-4 text-center text-xs text-[var(--text-muted)]">
          Tomato Farm Storefront · Đơn hàng nháp được xác nhận trực tiếp bởi nhân viên cửa hàng
        </div>
      </footer>

      <CartDrawer />

      {/* Storefront Chat Widget mounted in reserved bottom-right slot */}
      <div id="storefront-chat-slot">
        <StorefrontChatWidget />
      </div>
    </div>
  )
}

export function StorefrontLayout() {
  return (
    <CartProvider>
      <StorefrontShell />
    </CartProvider>
  )
}
