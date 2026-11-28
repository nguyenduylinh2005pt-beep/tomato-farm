import { lazy, Suspense, useEffect } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { Skeleton, ToastProvider } from '@/components/ui'
import { StorefrontLayout } from '@/layouts/StorefrontLayout'
import { registerUnauthorizedHandler } from '@/lib/api'
import { CheckoutPage } from '@/pages/storefront/CheckoutPage'
import { HomePage } from '@/pages/storefront/HomePage'
import { OrderLookupPage } from '@/pages/storefront/OrderLookupPage'
import { OrderSuccessPage } from '@/pages/storefront/OrderSuccessPage'
import { ProductDetailPage } from '@/pages/storefront/ProductDetailPage'
import { ProtectedManagerRoute } from '@/routes/ProtectedManagerRoute'

const ManagerLayout = lazy(() =>
  import('@/features/manager/layout/ManagerLayout').then((m) => ({ default: m.ManagerLayout })),
)
const ManagerLoginPage = lazy(() =>
  import('@/features/manager/auth/ManagerLoginPage').then((m) => ({
    default: m.ManagerLoginPage,
  })),
)
const ManagerDashboardPage = lazy(() =>
  import('@/features/manager/dashboard/ManagerDashboardPage').then((m) => ({
    default: m.ManagerDashboardPage,
  })),
)
const ManagerOrdersPage = lazy(() =>
  import('@/features/manager/orders/ManagerOrdersPage').then((m) => ({
    default: m.ManagerOrdersPage,
  })),
)
const ManagerInventoryPage = lazy(() =>
  import('@/features/manager/inventory/ManagerInventoryPage').then((m) => ({
    default: m.ManagerInventoryPage,
  })),
)
const ManagerConveyorPage = lazy(() =>
  import('@/features/manager/conveyor/ManagerConveyorPage').then((m) => ({
    default: m.ManagerConveyorPage,
  })),
)
const ManagerMessagesPage = lazy(() =>
  import('@/features/manager/messages/ManagerMessagesPage').then((m) => ({
    default: m.ManagerMessagesPage,
  })),
)
const ManagerSettingsPage = lazy(() =>
  import('@/features/manager/settings/ManagerSettingsPage').then((m) => ({
    default: m.ManagerSettingsPage,
  })),
)
const DevComponentsPage = lazy(() =>
  import('@/pages/DevComponentsPage').then((m) => ({ default: m.DevComponentsPage })),
)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  },
})

function PageFallback() {
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-6">
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-64 w-full" />
    </div>
  )
}

function AppRoutes() {
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => {
    return registerUnauthorizedHandler(() => {
      navigate('/manager/login', {
        replace: true,
        state: {
          from: `${location.pathname}${location.search}`,
          sessionExpired: true,
        },
      })
    })
  }, [navigate, location.pathname, location.search])

  return (
    <Suspense fallback={<PageFallback />}>
      <Routes>
        <Route element={<StorefrontLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/products/:grade" element={<ProductDetailPage />} />
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/order-success/:id" element={<OrderSuccessPage />} />
          <Route path="/orders/lookup" element={<OrderLookupPage />} />
        </Route>

        <Route path="/manager" element={<ManagerLayout />}>
          <Route path="login" element={<ManagerLoginPage />} />
          <Route element={<ProtectedManagerRoute />}>
            <Route index element={<ManagerDashboardPage />} />
            <Route path="orders" element={<ManagerOrdersPage />} />
            <Route path="inventory" element={<ManagerInventoryPage />} />
            <Route path="conveyor" element={<ManagerConveyorPage />} />
            <Route path="messages" element={<ManagerMessagesPage />} />
            <Route path="settings" element={<ManagerSettingsPage />} />
            <Route path="*" element={<Navigate to="/manager" replace />} />
          </Route>
        </Route>

        {import.meta.env.DEV && <Route path="/dev/components" element={<DevComponentsPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </ToastProvider>
    </QueryClientProvider>
  )
}

export default App
