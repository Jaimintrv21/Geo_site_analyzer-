import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { ProtectedRoute }   from './components/auth/ProtectedRoute'
import { PublicOnlyRoute }  from './components/auth/PublicOnlyRoute'
import { SecondaryPageLayout } from './components/layout/SecondaryPageLayout'
import { ThemeSync }  from './components/ThemeSync'
import { ToastProvider } from './components/ui/Toast'
import { DashboardPage } from './pages/DashboardPage'
import { ProfilePage }  from './pages/Profile'
import { SettingsPage } from './pages/Settings'
import Signup           from './pages/Signup'
import { SignInPage }   from './pages/SignInPage'

function App() {
  return (
    <BrowserRouter>
      <ThemeSync />
      <ToastProvider>
        <Routes>
          {/* ── Public-only routes (redirect to dashboard if already logged in) */}
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <SignInPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/signup"
            element={
              <PublicOnlyRoute>
                <Signup />
              </PublicOnlyRoute>
            }
          />

          {/* ── Protected routes (redirect to /login if not authenticated) ── */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <SecondaryPageLayout>
                  <ProfilePage />
                </SecondaryPageLayout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <SecondaryPageLayout>
                  <SettingsPage />
                </SecondaryPageLayout>
              </ProtectedRoute>
            }
          />
        </Routes>
      </ToastProvider>
    </BrowserRouter>
  )
}

export default App
