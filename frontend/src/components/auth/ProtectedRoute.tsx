/**
 * ProtectedRoute.tsx
 *
 * Wraps a route so that only authenticated users can access it.
 * - If logged in  → renders children as-is.
 * - If logged out → redirects to /login (preserving the intended path in
 *   `location.state.from` so we can redirect back after login).
 */

import { Navigate, useLocation } from 'react-router-dom'
import { useDashboardStore } from '../../store/dashboardStore'

interface Props {
  children: React.ReactNode
}

export function ProtectedRoute({ children }: Props) {
  const isAuthenticated = useDashboardStore((s) => s.user.isAuthenticated)
  const location = useLocation()

  if (!isAuthenticated) {
    // Redirect to /login; remember the page the user was trying to reach
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname }}
      />
    )
  }

  return <>{children}</>
}
