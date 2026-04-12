import type { NearbyItem, ScoreResponse } from '../types/geo'
import { authHeaders } from './authService'

/** Base URL — swap this env var once backend is live. */
const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000'

async function apiFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),          // attach JWT if user is logged in
      ...options?.headers,
    },
    ...options,
  })
  if (!res.ok) throw new Error(`API ${res.status}: ${res.statusText}`)
  return res.json() as Promise<T>
}

// ── Public API surface (API-ready endpoints) ─────────────────────────────

/**
 * POST /analyze  { lat, lon, business_type, radius }
 */
export async function getScore(
  coords: { lat: number; lng: number },
  businessType = 'retail',
  radiusM = 2000,
  weights?: { population: number; accessibility: number; competition: number; risk: number }
): Promise<ScoreResponse> {
  const payload: any = {
    lat: coords.lat,
    lon: coords.lng,
    business_type: businessType,
    radius: radiusM,
  }
  if (weights) {
    payload.weight_population = weights.population
    payload.weight_roads = weights.accessibility
    payload.weight_competitors = weights.competition
    payload.weight_weather = weights.risk
  }

  const rawData = await apiFetch<any>('/analyze', {
    method: 'POST',
    body: JSON.stringify(payload),
  })

  const comp = rawData.results?.competitors || {}
  const matchSource = (comp.source || '').toLowerCase()
  const isOla = matchSource.includes('ola')
  const isOsm = matchSource.includes('osm')

  return {
    totalScore: rawData.scoring?.composite_score ?? 60,
    populationScore: rawData.scoring?.sub_scores?.population ?? 50,
    accessibilityScore: rawData.scoring?.sub_scores?.roads ?? 50,
    competitionScore: rawData.scoring?.sub_scores?.competitors ?? 50,
    riskScore: rawData.scoring?.sub_scores?.weather ?? 90,

    population: rawData.results?.population ? {
      total: rawData.results.population.population ?? 0,
      level: rawData.results.population.level ?? 'Unknown',
      sourceDetail: rawData.results.population.source_detail ?? 'Unknown',
      iso3: rawData.results.population.iso3 ?? 'IND',
      ageGroups: rawData.results.population.age_groups ?? {},
    } : undefined,

    roads: {
      totalWays: rawData.results?.roads?.total_ways ?? 0,
      totalLengthKm: rawData.results?.roads?.total_length_km ?? 0,
      intersections: rawData.results?.roads?.intersections ?? 0,
      deadEnds: rawData.results?.roads?.dead_ends ?? 0,
      topHighwayTypes: rawData.results?.roads?.top_highway_types ?? [],
      elapsedSeconds: rawData.results?.roads?.elapsed_s ?? 0,
    },
    weather: {
      avgTemperatureC: rawData.results?.weather?.avg_temperature_c ?? 0,
      avgPrecipitationMmDay: rawData.results?.weather?.avg_precipitation_mm_day ?? 0,
      avgWindSpeedKmh: rawData.results?.weather?.avg_wind_speed_kmh ?? 0,
      avgUsAqi: rawData.results?.weather?.avg_us_aqi ?? 0,
      avgPm25: rawData.results?.weather?.avg_pm2_5 ?? 0,
      daysFetched: rawData.results?.weather?.days_fetched ?? 0,
      elapsedSeconds: rawData.results?.weather?.elapsed_s ?? 0,
    },
    flood: {
      elevationM: rawData.results?.flood_risk?.elevation_m ?? 0,
      riskLevel: rawData.results?.flood_risk?.risk_level ?? 'Low',
      elapsedSeconds: rawData.results?.flood_risk?.elapsed_s ?? 0,
    },
    zoning: {
      totalPolygons: rawData.results?.land_use?.total_polygons ?? 0,
      zoneBreakdown: rawData.results?.land_use?.zone_breakdown ?? {},
      dominantZone: rawData.results?.land_use?.dominant_zone ?? 'Unknown',
      commercialFriendly: rawData.results?.land_use?.commercial_friendly ?? false,
      elapsedSeconds: rawData.results?.land_use?.elapsed_s ?? 0,
    },
    isochrones: {
      source: rawData.results?.isochrones?.source ?? 'approx',
      radii: rawData.results?.isochrones?.radii ?? [],
      elapsedSeconds: rawData.results?.isochrones?.elapsed_s ?? 0,
    },
    competitors: {
      olaMaps: isOla ? {
        total: comp.total_count ?? 0,
        sampleNames: comp.named_list?.slice(0, 5) ?? [],
        locations: comp.locations ?? [],
        elapsedSeconds: comp.elapsed_s ?? 0,
      } : undefined,
      osm: isOsm ? {
        total: comp.total_count ?? 0,
        named: comp.named_count ?? 0,
        sampleNames: comp.named_list?.slice(0, 5) ?? [],
        locations: comp.locations ?? [],
        elapsedSeconds: comp.elapsed_s ?? 0,
      } : undefined,
    },
    cellTowers: rawData.results?.cell_towers ? {
      totalTowers: rawData.results.cell_towers.total_towers ?? 0,
      coverageQuality: rawData.results.cell_towers.coverage_quality ?? 'Unknown',
      coverageScore: rawData.results.cell_towers.coverage_score ?? 0,
      elapsedSeconds: rawData.results.cell_towers.elapsed_s ?? 0,
    } : undefined,
  }
}

/** GET /nearby?lat=…&lng=… */
export async function getNearby(coords?: { lat: number; lng: number }): Promise<NearbyItem[]> {
  if (!coords) return []
  try {
    const data = await apiFetch<any>(`/landmarks?lat=${coords.lat}&lon=${coords.lng}`)
    return (data.landmarks || []).map((l: any, i: number) => ({
      id: `l${i}`,
      title: l.name || l.label,
      type: 'poi',
      distanceKm: l.distance_m / 1000,
      lat: l.lat,
      lng: l.lon,
    }))
  } catch {
    return []
  }
}

/** POST /compare — never throws; returns a safe default on network error */
export async function compareLocations(payload: {
  zoneA: { lat: number; lng: number }
  zoneB: { lat: number; lng: number }
}): Promise<{ status: string; message: string }> {
  try {
    return await apiFetch('/compare', {
      method: 'POST',
      body: JSON.stringify(payload),
    })
  } catch {
    return { status: 'error', message: 'Backend unreachable — comparison queued locally.' }
  }
}

/** GET /history — authenticated; returns user's saved location history from MongoDB */
export async function getHistory(): Promise<{ id: string; name: string; lat: number; lng: number; score: number }[]> {
  try {
    return await apiFetch('/history')  // token is attached via apiFetch → authHeaders()
  } catch {
    return []
  }
}

export async function autocompleteLocation(query: string, lat?: number, lon?: number) {
  if (!query.trim()) return []
  try {
    const params = new URLSearchParams()
    params.set('q', query)
    if (lat !== undefined && lon !== undefined) {
      params.set('lat', lat.toString())
      params.set('lon', lon.toString())
    }
    const data = await apiFetch<any>(`/geocode/autocomplete?${params.toString()}`)
    return data.results || []
  } catch {
    return []
  }
}

export async function geocodeLocation(query: string) {
  if (!query.trim()) return []
  try {
    const data = await apiFetch<any>(`/geocode?q=${encodeURIComponent(query)}`)
    return data.results || []
  } catch {
    return []
  }
}
