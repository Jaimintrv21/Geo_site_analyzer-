/**
 * PublicOnlyRoute.tsx
 *
 * Inverse of ProtectedRoute:
 * - If already logged in  → redirect to dashboard (or `state.from` if present)
 * - If logged out         → render children as-is
 *
 * Use this to wrap /login and /signup so authenticated users can't re-visit them.
 */

import { Navigate, useLocation } from 'react-router-dom'
import { useDashboardStore } from '../../store/dashboardStore'

interface Props {
  children: React.ReactNode
}

export function PublicOnlyRoute({ children }: Props) {
  const isAuthenticated = useDashboardStore((s) => s.user.isAuthenticated)
  const location = useLocation()

  if (isAuthenticated) {
    // Send them back to wherever they came from, or the dashboard
    const from = (location.state as any)?.from ?? '/'
    return <Navigate to={from} replace />
  }

  return <>{children}</>
}
