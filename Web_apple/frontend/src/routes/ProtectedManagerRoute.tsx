import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { isManagerAuthenticated } from '@/lib/api'

export function ProtectedManagerRoute() {
  const location = useLocation()
  if (!isManagerAuthenticated()) {
    return (
      <Navigate
        to="/manager/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    )
  }
  return <Outlet />
}
