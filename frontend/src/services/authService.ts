/**
 * authService.ts
 * Handles register / login / logout / token persistence.
 * Token is stored in localStorage under AUTH_TOKEN_KEY.
 */

const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'
const AUTH_TOKEN_KEY = 'geo_auth_token'
const AUTH_USER_KEY  = 'geo_auth_user'

// ── Types ─────────────────────────────────────────────────────────────────

export interface AuthUser {
  user_id: string
  name:    string
  email:   string
  role:    string
}

export interface AuthResponse extends AuthUser {
  token: string
}

// ── Token helpers ─────────────────────────────────────────────────────────

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

export function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY)
    return raw ? (JSON.parse(raw) as AuthUser) : null
  } catch {
    return null
  }
}

export function clearAuth(): void {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY)
    localStorage.removeItem(AUTH_USER_KEY)
  } catch { /* ignore */ }
}

function storeAuth(res: AuthResponse): void {
  try {
    localStorage.setItem(AUTH_TOKEN_KEY, res.token)
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify({
      user_id: res.user_id,
      name:    res.name,
      email:   res.email,
      role:    res.role,
    }))
  } catch { /* ignore */ }
}

// ── Fetch helper (with auth header when token available) ─────────────────

export function authHeaders(): Record<string, string> {
  const token = getStoredToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function authFetch<T>(
  path:    string,
  options: RequestInit = {},
): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...(options.headers ?? {}),
    },
    ...options,
  })

  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = body?.detail ?? detail
    } catch { /* ignore */ }
    throw new Error(detail)
  }
  return res.json() as Promise<T>
}

// ── Auth API calls ────────────────────────────────────────────────────────

/**
 * Register a new account.
 * Returns the user info + JWT token, and persists them to localStorage.
 */
export async function authRegister(payload: {
  name:     string
  email:    string
  password: string
}): Promise<AuthResponse> {
  const res = await authFetch<AuthResponse>('/auth/register', {
    method: 'POST',
    body:   JSON.stringify({ ...payload, role: 'analyst' }),
  })
  storeAuth(res)
  return res
}

/**
 * Sign in with email + password.
 * Returns the user info + JWT token, and persists them to localStorage.
 */
export async function authLogin(payload: {
  email:    string
  password: string
}): Promise<AuthResponse> {
  const res = await authFetch<AuthResponse>('/auth/login', {
    method: 'POST',
    body:   JSON.stringify(payload),
  })
  storeAuth(res)
  return res
}

/**
 * Validate the stored token by hitting /auth/me.
 * Returns the user or null if the token is invalid / missing.
 */
export async function authMe(): Promise<AuthUser | null> {
  try {
    return await authFetch<AuthUser>('/auth/me')
  } catch {
    clearAuth()
    return null
  }
}

/** Sign out — clears stored token + user. */
export function authLogout(): void {
  clearAuth()
}
