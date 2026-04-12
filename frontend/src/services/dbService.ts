/**
 * dbService.ts
 * All DB-backed API calls for: history, saved, compare history.
 * Every call automatically attaches the JWT via authHeaders().
 */

import { authHeaders } from './authService'

const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

async function dbFetch<T>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...authHeaders(), ...(opts.headers ?? {}) },
    ...opts,
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error((body as any).detail ?? `HTTP ${res.status}`)
  }
  return res.json() as Promise<T>
}

// ── Types ────────────────────────────────────────────────────────────────

export interface HistoryItem {
  id:         string
  name:       string
  lat:        number
  lng:        number
  score:      number | null
  created_at: string
}

export interface SavedItem {
  id:       string
  name:     string
  lat:      number
  lng:      number
  score:    number | null
  tag:      string
  saved_at: string
}

export interface CompareItem {
  id:         string
  zone_a:     { name?: string; lat: number; lng: number }
  zone_b:     { name?: string; lat: number; lng: number }
  score_a:    number | null
  score_b:    number | null
  created_at: string
}

// ── History ───────────────────────────────────────────────────────────────

export async function fetchHistory(limit = 50): Promise<HistoryItem[]> {
  try {
    const rows = await dbFetch<any[]>(`/history?limit=${limit}`)
    return rows.map((r) => ({
      id:         r.id ?? r._id ?? String(r.lat),
      name:       r.label ?? r.name ?? 'Unknown',
      lat:        Number(r.lat ?? 0),
      lng:        Number(r.lon ?? r.lng ?? 0),
      score:      r.score ?? null,
      created_at: r.created_at ?? r.searched_at ?? '',
    }))
  } catch {
    return []
  }
}

export async function deleteHistory(id: string): Promise<void> {
  await dbFetch(`/history/${id}`, { method: 'DELETE' })
}

export async function pushHistory(entry: {
  lat: number; lon: number; label: string; score?: number | null
}): Promise<void> {
  try {
    await dbFetch('/history', { method: 'POST', body: JSON.stringify(entry) })
  } catch { /* non-fatal */ }
}

// ── Saved ─────────────────────────────────────────────────────────────────

export async function fetchSaved(): Promise<SavedItem[]> {
  try {
    return await dbFetch<SavedItem[]>('/saved')
  } catch {
    return []
  }
}

export async function saveLocation(entry: {
  name: string; lat: number; lng: number; score?: number | null; tag?: string
}): Promise<string> {
  const res = await dbFetch<{ id: string }>('/saved', {
    method: 'POST',
    body: JSON.stringify(entry),
  })
  return res.id
}

export async function deleteSaved(id: string): Promise<void> {
  await dbFetch(`/saved/${id}`, { method: 'DELETE' })
}

// ── Compare history ───────────────────────────────────────────────────────

export async function fetchCompareHistory(limit = 20): Promise<CompareItem[]> {
  try {
    return await dbFetch<CompareItem[]>(`/compare/history?limit=${limit}`)
  } catch {
    return []
  }
}

export async function saveCompare(entry: {
  zone_a: { name?: string; lat: number; lng: number }
  zone_b: { name?: string; lat: number; lng: number }
  score_a?: number | null
  score_b?: number | null
}): Promise<void> {
  try {
    await dbFetch('/compare/save', { method: 'POST', body: JSON.stringify(entry) })
  } catch { /* non-fatal */ }
}
