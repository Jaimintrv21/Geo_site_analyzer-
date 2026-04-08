"""
GeoSpatial Site Readiness Analyzer — FastAPI Backend
=====================================================
Run:  uvicorn api:app --reload --port 8000

API Keys (all optional — free fallbacks are used when missing)
--------------------------------------------------------------
GOOGLE_PLACES_API_KEY:
  • Provides FAR better competitor/POI data for India than OSM.
  • Get it at: https://console.cloud.google.com/
    → APIs & Services → Enable "Places API (New)"
    → Credentials → Create API Key
  • Free tier: $200/month credit (~5,000 Nearby Search calls/month free)

FOURSQUARE_API_KEY:
  • Second fallback for competitor data — good India coverage.
  • Get it at: https://developer.foursquare.com/
    → Create App → API Keys → Copy "API Key"
  • Free tier: 1,000 calls/day

OPENCAGE_API_KEY:
  • Converts address text to lat/lon for the map search bar.
  • Get it at: https://opencagedata.com/
    → Sign Up → Dashboard → Copy "API Key"
  • Free tier: 2,500 calls/day (no credit card needed)

WORLDPOP_ONLINE:
  • If worldpop.tif is not present, we hit the WorldPop REST API.
  • No key needed — public endpoint.

OPENROUTESERVICE_API_KEY:
  • Used for drive-time isochrones (catchment areas).
  • Get it at: https://openrouteservice.org/dev/#/login
    → Register → Dashboard → Copy "Token"
  • Free tier: 2,000 calls/day

MAPBOX_TOKEN (frontend only):
  • Only needed if you switch the frontend tile layer to Mapbox.
  • Get it at: https://account.mapbox.com/
    → Tokens → Create a token
"""

import os
import math
import json
import time
import warnings
import traceback
from typing import Optional, List
from functools import wraps

import requests
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

# ── Import existing analysis modules from UI.py ──────────────────────
from UI import (
    get_road_score,
    get_competitors,
    get_weather_aqi,
    get_population,
    BUSINESS_TAGS,
)

warnings.filterwarnings("ignore")

# ══════════════════════════════════════════════════════
#  SMALL IN-MEMORY TTL CACHE (for speed)
#  Helps a lot because roads/landuse/competitors use slow
#  external Overpass/osmnx calls and users often rerun the
#  same location during tweaking.
# ══════════════════════════════════════════════════════

def _ttl_cache(ttl_s: int = 900, max_items: int = 256):
    store = {}  # key -> (expires_at, value)

    def decorator(fn):
        @wraps(fn)
        def wrapped(*args, **kwargs):
            # key must be stable + hashable
            key = (fn.__name__, args, tuple(sorted(kwargs.items())))
            now = time.time()
            hit = store.get(key)
            if hit:
                exp, val = hit
                if now < exp:
                    return val
                store.pop(key, None)

            val = fn(*args, **kwargs)
            store[key] = (now + ttl_s, val)

            # Simple eviction when oversized (oldest first)
            if len(store) > max_items:
                for k, (exp, _) in sorted(store.items(), key=lambda kv: kv[1][0])[: len(store) - max_items]:
                    store.pop(k, None)
            return val

        return wrapped

    return decorator

# ══════════════════════════════════════════════════════
#  API KEY CONFIGURATION
#  Set these in your environment or paste them below.
# ══════════════════════════════════════════════════════

GOOGLE_PLACES_API_KEY     = os.getenv("GOOGLE_PLACES_API_KEY",     "")
FOURSQUARE_API_KEY        = os.getenv("FOURSQUARE_API_KEY",        "")
OPENCAGE_API_KEY          = os.getenv("OPENCAGE_API_KEY",          "")
OPENROUTESERVICE_API_KEY  = os.getenv("OPENROUTESERVICE_API_KEY",  "")

# ──────────────────────────────────────────────────────
# Paste API keys directly here if not using env vars:
# ──────────────────────────────────────────────────────
# GOOGLE_PLACES_API_KEY    = "AIza..."
# FOURSQUARE_API_KEY       = "fsq3..."
# OPENCAGE_API_KEY         = "abc123..."
# OPENROUTESERVICE_API_KEY = "5b3..."

# ══════════════════════════════════════════════════════
#  FASTAPI APP
# ══════════════════════════════════════════════════════

app = FastAPI(
    title="GeoSpatial Site Readiness Analyzer",
    description="AI-powered location intelligence for commercial real estate and infrastructure",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ══════════════════════════════════════════════════════
#  PYDANTIC MODELS
# ══════════════════════════════════════════════════════

class AnalysisRequest(BaseModel):
    lat: float
    lon: float
    radius: int = 2000            # meters
    run_roads: bool = True
    run_competitors: bool = True
    run_weather: bool = True
    run_population: bool = True
    business_type: Optional[str] = "restaurant"
    start_date: Optional[str] = None   # YYYY-MM-DD
    end_date: Optional[str] = None     # YYYY-MM-DD
    population_radius_pixels: int = 5
    # Data source preference for competitors
    competitor_source: str = "osm"     # "osm" | "google" | "foursquare"
    # Score weights (must sum to 1.0)
    weight_roads: float = 0.25
    weight_competitors: float = 0.25
    weight_weather: float = 0.20
    weight_population: float = 0.30

class ScoreWeights(BaseModel):
    roads: float = 0.25
    competitors: float = 0.25
    weather: float = 0.20
    population: float = 0.30


# ══════════════════════════════════════════════════════
#  SCORING ENGINE  (0-100 composite)
# ══════════════════════════════════════════════════════

def compute_road_sub_score(road_data: dict) -> float:
    """Score 0-100 based on total road length and network quality."""
    if not road_data:
        return 0.0
    km = road_data.get("road_score_km", 0)
    intersections = road_data.get("intersections", 0)
    dead_ends = road_data.get("dead_ends", 0)
    # Base score from road density
    base = min(km / 120 * 70, 70)
    # Bonus intersections (connectivity)
    conn_bonus = min(intersections / 200 * 20, 20)
    # Penalty for dead ends ratio
    total_nodes = road_data.get("total_nodes", 1) or 1
    dead_ratio = dead_ends / total_nodes
    penalty = dead_ratio * 10
    return round(max(0, min(100, base + conn_bonus - penalty)), 1)


def compute_competitor_sub_score(comp_data: dict) -> float:
    """
    Score 0-100.
    - Some competition = good (market viability signal)
    - Too much = bad (market saturation)
    - Optimal range: 5-20 competitors
    """
    if not comp_data:
        return 50.0
    total = comp_data.get("total_count", 0)
    # Bell-curve-like scoring
    if total == 0:
        return 40.0   # No competition: possible desert — moderate
    elif total <= 5:
        return 60.0   # Light competition: good opportunity
    elif total <= 15:
        return 80.0   # Moderate: healthy market signal ★
    elif total <= 30:
        return 65.0   # High: still viable
    elif total <= 50:
        return 45.0   # Very high: starting to saturate
    else:
        return 25.0   # Extremely saturated


def compute_weather_sub_score(weather_data: dict) -> float:
    """Score 0-100 based on AQI and temperature comfort."""
    if not weather_data:
        return 60.0
    aqi = weather_data.get("avg_us_aqi", 50)
    avg_temp = weather_data.get("avg_temp", 25)
    # AQI score (lower is better)
    if aqi is None:
        aqi_score = 60
    elif aqi <= 50:
        aqi_score = 100
    elif aqi <= 100:
        aqi_score = 80
    elif aqi <= 150:
        aqi_score = 55
    elif aqi <= 200:
        aqi_score = 30
    else:
        aqi_score = 10
    # Temperature comfort (20-30°C is ideal)
    if avg_temp is None:
        temp_score = 70
    elif 20 <= avg_temp <= 30:
        temp_score = 100
    elif 15 <= avg_temp <= 35:
        temp_score = 75
    elif 10 <= avg_temp <= 40:
        temp_score = 50
    else:
        temp_score = 25
    return round((aqi_score * 0.7 + temp_score * 0.3), 1)


def compute_population_sub_score(pop_data: dict) -> float:
    """Score 0-100 based on estimated population density."""
    if not pop_data:
        return 0.0
    pop = pop_data.get("population", 0)
    if pop >= 200_000:
        return 100.0
    elif pop >= 100_000:
        return 90.0
    elif pop >= 50_000:
        return 75.0
    elif pop >= 10_000:
        return 55.0
    elif pop >= 1_000:
        return 35.0
    else:
        return 15.0


def compute_composite_score(results: dict, weights: dict) -> dict:
    """Compute weighted composite Site Readiness Score."""
    sub_scores = {}

    if results.get("roads"):
        sub_scores["roads"] = compute_road_sub_score(results["roads"])
    else:
        sub_scores["roads"] = None

    if results.get("competitors"):
        sub_scores["competitors"] = compute_competitor_sub_score(results["competitors"])
    else:
        sub_scores["competitors"] = None

    if results.get("weather"):
        sub_scores["weather"] = compute_weather_sub_score(results["weather"])
    else:
        sub_scores["weather"] = None

    if results.get("population"):
        sub_scores["population"] = compute_population_sub_score(results["population"])
    else:
        sub_scores["population"] = None

    # Weighted average (only over modules that ran)
    total_weight = 0.0
    weighted_sum = 0.0
    key_map = {
        "roads":       weights.get("roads", 0.25),
        "competitors": weights.get("competitors", 0.25),
        "weather":     weights.get("weather", 0.20),
        "population":  weights.get("population", 0.30),
    }
    for key, score in sub_scores.items():
        if score is not None:
            w = key_map[key]
            weighted_sum += score * w
            total_weight += w

    composite = round(weighted_sum / total_weight, 1) if total_weight > 0 else 0.0

    rating = (
        "Excellent ✅"  if composite >= 80 else
        "Good 🟢"       if composite >= 60 else
        "Moderate 🟡"   if composite >= 40 else
        "Poor 🔴"
    )

    return {
        "composite_score": composite,
        "rating": rating,
        "sub_scores": sub_scores,
        "weights_used": key_map,
    }


# ══════════════════════════════════════════════════════
#  EXTRA COMPETITOR DATA SOURCES
# ══════════════════════════════════════════════════════

# Google Places category mapping
GOOGLE_PLACES_TYPE_MAP = {
    "restaurant":   ["restaurant", "cafe", "meal_delivery", "food"],
    "hardware":     ["hardware_store", "home_goods_store"],
    "clothing":     ["clothing_store"],
    "supermarket":  ["supermarket", "grocery_or_supermarket", "convenience_store"],
    "pharmacy":     ["pharmacy", "drugstore"],
    "hotel":        ["lodging"],
    "bank":         ["bank", "atm"],
    "gym":          ["gym"],
    "school":       ["school", "university"],
    "hospital":     ["hospital", "doctor"],
    "petrol":       ["gas_station"],
    "salon":        ["beauty_salon", "hair_care"],
    "electronics":  ["electronics_store"],
    "bakery":       ["bakery"],
    "jewellery":    ["jewelry_store"],
}

# Foursquare category IDs (fsq_category_ids)
FOURSQUARE_CATEGORY_MAP = {
    "restaurant":   ["13065", "13003"],   # Restaurant, Café
    "hardware":     ["17114"],
    "clothing":     ["17116"],
    "supermarket":  ["17069"],
    "pharmacy":     ["15014"],
    "hotel":        ["19014"],
    "bank":         ["11001"],
    "gym":          ["18008"],
    "school":       ["12058"],
    "hospital":     ["15021"],
    "petrol":       ["17114"],
    "salon":        ["11069"],
    "electronics":  ["17068"],
    "bakery":       ["13002"],
    "jewellery":    ["17077"],
}


def get_competitors_google(lat: float, lon: float, business_type: str, radius: int) -> dict:
    """
    Fetch competitor data using Google Places Nearby Search API.
    Requires GOOGLE_PLACES_API_KEY.
    Docs: https://developers.google.com/maps/documentation/places/web-service/nearby-search
    """
    if not GOOGLE_PLACES_API_KEY:
        return None

    place_types = GOOGLE_PLACES_TYPE_MAP.get(business_type.lower(), [business_type])
    all_places = []
    seen_ids = set()

    for ptype in place_types:
        url = "https://maps.googleapis.com/maps/api/place/nearbysearch/json"
        params = {
            "location": f"{lat},{lon}",
            "radius": radius,
            "type": ptype,
            "key": GOOGLE_PLACES_API_KEY,
        }
        try:
            data = requests.get(url, params=params, timeout=10).json()
            for place in data.get("results", []):
                pid = place.get("place_id")
                if pid and pid not in seen_ids:
                    seen_ids.add(pid)
                    loc = place.get("geometry", {}).get("location", {})
                    all_places.append({
                        "name":     place.get("name", "Unnamed"),
                        "category": ptype,
                        "address":  place.get("vicinity"),
                        "rating":   place.get("rating"),
                        "lat":      loc.get("lat"),
                        "lon":      loc.get("lng"),
                        "brand":    None,
                        "cuisine":  None,
                        "phone":    None,
                        "website":  None,
                        "hours":    None,
                        "source":   "google",
                    })
        except Exception as e:
            print(f"Google Places error for {ptype}: {e}")

    total = len(all_places)
    named = [p for p in all_places if p["name"] != "Unnamed"]
    level = (
        "Very High 🔴 — extremely saturated market" if total > 50 else
        "High 🟠      — strong competition"          if total > 20 else
        "Moderate 🟡  — some competition"            if total > 10 else
        "Low 🟢       — good opportunity"            if total > 3  else
        "Very Low ✅  — almost no competition"
    )
    return {
        "total_count":        total,
        "named_count":        len(named),
        "unnamed_count":      total - len(named),
        "competition_level":  level,
        "category_breakdown": {business_type: total},
        "competitors":        all_places,
        "named_list":         [p["name"] for p in named],
        "business_type":      business_type,
        "source":             "google",
    }


def get_competitors_foursquare(lat: float, lon: float, business_type: str, radius: int) -> dict:
    """
    Fetch competitor data using Foursquare Places API v3.
    Requires FOURSQUARE_API_KEY.
    Docs: https://location.foursquare.com/developer/reference/place-search
    """
    if not FOURSQUARE_API_KEY:
        return None

    cat_ids = FOURSQUARE_CATEGORY_MAP.get(business_type.lower(), [])
    url = "https://api.foursquare.com/v3/places/search"
    headers = {
        "Accept":        "application/json",
        "Authorization": FOURSQUARE_API_KEY,
    }
    params = {
        "ll":     f"{lat},{lon}",
        "radius": radius,
        "limit":  50,
    }
    if cat_ids:
        params["categories"] = ",".join(cat_ids)
    else:
        params["query"] = business_type

    all_places = []
    try:
        data = requests.get(url, headers=headers, params=params, timeout=10).json()
        for place in data.get("results", []):
            loc = place.get("geocodes", {}).get("main", {})
            all_places.append({
                "name":     place.get("name", "Unnamed"),
                "category": business_type,
                "address":  place.get("location", {}).get("formatted_address"),
                "lat":      loc.get("latitude"),
                "lon":      loc.get("longitude"),
                "brand":    None,
                "cuisine":  None,
                "phone":    None,
                "website":  None,
                "hours":    None,
                "rating":   None,
                "source":   "foursquare",
            })
    except Exception as e:
        print(f"Foursquare error: {e}")

    total = len(all_places)
    named = [p for p in all_places if p["name"] != "Unnamed"]
    level = (
        "Very High 🔴 — extremely saturated market" if total > 50 else
        "High 🟠      — strong competition"          if total > 20 else
        "Moderate 🟡  — some competition"            if total > 10 else
        "Low 🟢       — good opportunity"            if total > 3  else
        "Very Low ✅  — almost no competition"
    )
    return {
        "total_count":        total,
        "named_count":        len(named),
        "unnamed_count":      total - len(named),
        "competition_level":  level,
        "category_breakdown": {business_type: total},
        "competitors":        all_places,
        "named_list":         [p["name"] for p in named],
        "business_type":      business_type,
        "source":             "foursquare",
    }


def get_competitors_smart(lat: float, lon: float, business_type: str, radius: int,
                           source: str = "osm") -> dict:
    """
    Smart competitor fetcher with fallback chain:
    1. Try requested source (google / foursquare / osm)
    2. If that fails or returns 0, fall back to OSM
    3. If OSM also returns 0 and Google key is set, try Google
    4. If Google also fails, try Foursquare
    """
    result = None

    if source == "google" and GOOGLE_PLACES_API_KEY:
        result = get_competitors_google(lat, lon, business_type, radius)

    elif source == "foursquare" and FOURSQUARE_API_KEY:
        result = get_competitors_foursquare(lat, lon, business_type, radius)

    # Primary: OSM (always try as base)
    try:
        osm_result = get_competitors(lat, lon, business_type, radius)
    except Exception as e:
        print(f"OSM competitor error: {e}")
        osm_result = None

    if result and result.get("total_count", 0) > 0:
        return result   # Requested source worked

    if osm_result and osm_result.get("total_count", 0) > 0:
        return osm_result   # OSM worked

    # Both failed — try fallbacks in order
    if GOOGLE_PLACES_API_KEY and source != "google":
        google_result = get_competitors_google(lat, lon, business_type, radius)
        if google_result and google_result.get("total_count", 0) > 0:
            print(f"→ Google Places fallback activated (OSM returned 0 competitors)")
            return google_result

    if FOURSQUARE_API_KEY and source != "foursquare":
        fsq_result = get_competitors_foursquare(lat, lon, business_type, radius)
        if fsq_result and fsq_result.get("total_count", 0) > 0:
            print(f"→ Foursquare fallback activated")
            return fsq_result

    # Return OSM result (even if 0) or empty
    return osm_result or {
        "total_count": 0, "named_count": 0, "unnamed_count": 0,
        "competition_level": "Very Low ✅  — almost no competition",
        "category_breakdown": {}, "competitors": [],
        "named_list": [], "business_type": business_type, "source": "none",
    }


# ══════════════════════════════════════════════════════
#  GEOCODING
# ══════════════════════════════════════════════════════

def geocode_opencage(query: str) -> Optional[dict]:
    """OpenCage geocoding — 2500 free calls/day."""
    if not OPENCAGE_API_KEY:
        return None
    try:
        url = "https://api.opencagedata.com/geocode/v1/json"
        params = {"q": query, "key": OPENCAGE_API_KEY, "limit": 10, "language": "en"}
        data = requests.get(url, params=params, timeout=8).json()
        results = []
        for r in data.get("results", []):
            comp = r.get("components", {})
            results.append({
                "lat":         r["geometry"]["lat"],
                "lon":         r["geometry"]["lng"],
                "display_name": r.get("formatted", ""),
                "country":     comp.get("country", ""),
                "city":        comp.get("city") or comp.get("town") or comp.get("village", ""),
                "source":      "opencage",
            })
        return results if results else None
    except Exception as e:
        print(f"OpenCage geocode error: {e}")
        return None


def geocode_nominatim(query: str) -> Optional[list]:
    """Nominatim (OSM) geocoding — free, no key needed."""
    try:
        url = "https://nominatim.openstreetmap.org/search"
        headers = {"User-Agent": "GeoSpatialSiteAnalyzer/1.0"}
        params = {
            "q": query,
            "format": "json",
            "limit": 12,
            "addressdetails": 1,
            "dedupe": 1,
            "extratags": 1,
            "namedetails": 1,
        }
        data = requests.get(url, params=params, headers=headers, timeout=8).json()
        results = []
        for r in data:
            addr = r.get("address", {})
            results.append({
                "lat":          float(r["lat"]),
                "lon":          float(r["lon"]),
                "display_name": r.get("display_name", ""),
                "country":      addr.get("country", ""),
                "city":         addr.get("city") or addr.get("town") or addr.get("village", ""),
                "source":       "nominatim",
            })
        return results if results else None
    except Exception as e:
        print(f"Nominatim error: {e}")
        return None


def geocode_google(query: str) -> Optional[list]:
    """Google Geocoding API — uses same API key as Places."""
    if not GOOGLE_PLACES_API_KEY:
        return None
    try:
        url = "https://maps.googleapis.com/maps/api/geocode/json"
        params = {"address": query, "key": GOOGLE_PLACES_API_KEY}
        data = requests.get(url, params=params, timeout=8).json()
        results = []
        for r in data.get("results", []):
            loc = r["geometry"]["location"]
            results.append({
                "lat":          loc["lat"],
                "lon":          loc["lng"],
                "display_name": r.get("formatted_address", ""),
                "country":      next((c["long_name"] for c in r.get("address_components", [])
                                      if "country" in c.get("types", [])), ""),
                "city":         next((c["long_name"] for c in r.get("address_components", [])
                                      if "locality" in c.get("types", [])), ""),
                "source":       "google",
            })
        return results if results else None
    except Exception as e:
        print(f"Google Geocode error: {e}")
        return None


@_ttl_cache(ttl_s=3600, max_items=512)
def geocode_cached(query: str) -> Optional[list]:
    """
    Cached geocoding. This endpoint gets hit a lot by the UI search bar,
    and upstream services can be slow / rate-limited.
    """
    q = (query or "").strip()
    if not q:
        return None

    results = None
    if OPENCAGE_API_KEY:
        results = geocode_opencage(q)
    if not results and GOOGLE_PLACES_API_KEY:
        results = geocode_google(q)
    if not results:
        results = geocode_nominatim(q)
    return results


# ══════════════════════════════════════════════════════
#  POPULATION FALLBACK — WorldPop REST API
# ══════════════════════════════════════════════════════

def get_population_online(lat: float, lon: float, radius_m: int = 500) -> dict:
    """
    Fetch population estimate from WorldPop REST API when local .tif is missing.
    Docs: https://www.worldpop.org/sdi/introapi
    """
    try:
        # WorldPop point estimate
        url = "https://api.worldpop.org/v1/services/stats"
        params = {
            "dataset": "wpgp",
            "year":    2020,
            "geojson": json.dumps({
                "type": "Point",
                "coordinates": [lon, lat]
            }),
        }
        resp = requests.get(url, params=params, timeout=15)
        data = resp.json()
        pop = data.get("data", {}).get("total_population", 0) or 0
    except Exception:
        # Fallback: approximate via OpenStreetMap place tags
        pop = 0

    level = (
        "Very High 🔴 — Dense urban" if pop > 100_000 else
        "High 🟠 — Urban"            if pop > 50_000  else
        "Moderate 🟡 — Semi-urban"   if pop > 10_000  else
        "Low 🟢 — Suburban/rural"    if pop > 1_000   else
        "Very Low ✅ — Sparse"
    )
    return {"population": pop, "level": level, "radius_m": radius_m, "source": "worldpop_api"}


def get_population_smart(lat: float, lon: float, radius_pixels: int = 5) -> dict:
    """Try local .tif first, fall back to WorldPop REST API."""
    try:
        result = get_population(lat, lon, radius_pixels)
        if result.get("population", 0) > 0:
            return result
        # tif returned 0 — try online
        raise ValueError("Zero population from local tif")
    except Exception:
        radius_m = radius_pixels * 100
        return get_population_online(lat, lon, radius_m)


# ══════════════════════════════════════════════════════
#  ISOCHRONE (Drive-time catchment areas)
# ══════════════════════════════════════════════════════

def get_isochrone_ors(lat: float, lon: float, minutes: List[int] = [10, 20, 30]) -> Optional[dict]:
    """
    Compute drive-time isochrones using OpenRouteService.
    Requires OPENROUTESERVICE_API_KEY.
    Docs: https://openrouteservice.org/dev/#/api-docs/v2/isochrones/{profile}/post
    Free: 2,000 calls/day
    """
    if not OPENROUTESERVICE_API_KEY:
        return None
    try:
        url = "https://api.openrouteservice.org/v2/isochrones/driving-car"
        headers = {
            "Authorization": OPENROUTESERVICE_API_KEY,
            "Content-Type":  "application/json",
        }
        body = {
            "locations": [[lon, lat]],
            "range":     [m * 60 for m in minutes],  # seconds
            "range_type": "time",
            "attributes": ["area", "reachfactor"],
        }
        resp = requests.post(url, headers=headers, json=body, timeout=15)
        data = resp.json()
        features = data.get("features", [])
        isochrones = []
        for feat in features:
            props = feat.get("properties", {})
            isochrones.append({
                "minutes":   props.get("value", 0) // 60,
                "area_km2":  round(props.get("area", 0) / 1_000_000, 2),
                "geojson":   feat.get("geometry"),
            })
        return {"isochrones": isochrones, "source": "openrouteservice"}
    except Exception as e:
        print(f"ORS isochrone error: {e}")
        return None


def get_isochrone_nominatim_approx(lat: float, lon: float,
                                    minutes: List[int] = [10, 20, 30]) -> dict:
    """
    Approximate circular isochrones when no routing API is available.
    Assumes avg city speed = 20 km/h for driving.
    """
    speed_kmh = 20
    isochrones = []
    for m in minutes:
        radius_km = (speed_kmh * m) / 60
        radius_m  = radius_km * 1000
        isochrones.append({
            "minutes":   m,
            "radius_m":  round(radius_m),
            "area_km2":  round(math.pi * radius_km ** 2, 2),
            "geojson":   None,     # no polygon — frontend draws a circle
            "approximation": True,
        })
    return {"isochrones": isochrones, "source": "approximate"}


# ══════════════════════════════════════════════════════
#  LAND USE / ZONING (OpenStreetMap)
# ══════════════════════════════════════════════════════

def get_land_use(lat: float, lon: float, radius: int = 1000) -> dict:
    """
    Fetch land-use zoning data from Overpass API.
    Returns breakdown of commercial/residential/industrial/etc zones.
    """
    try:
        import osmnx as ox
        tags = {
            "landuse": ["commercial", "retail", "industrial", "residential",
                        "institutional", "farmland", "forest", "recreation_ground"],
        }
        gdf = ox.features_from_point((lat, lon), tags=tags, dist=radius)
        if gdf.empty:
            return {"zones": {}, "dominant_zone": "unknown"}

        zone_counts = {}
        for _, row in gdf.iterrows():
            lu = str(row.get("landuse", "unknown"))
            zone_counts[lu] = zone_counts.get(lu, 0) + 1

        dominant = max(zone_counts, key=zone_counts.get) if zone_counts else "unknown"
        return {
            "zones":        zone_counts,
            "dominant_zone": dominant,
            "commercial_friendly": dominant in ("commercial", "retail", "mixed"),
        }
    except Exception as e:
        print(f"Land-use error: {e}")
        return {"zones": {}, "dominant_zone": "unknown", "error": str(e)}


@_ttl_cache(ttl_s=1800, max_items=256)
def get_land_use_cached(lat: float, lon: float, radius: int = 1000) -> dict:
    # round to reduce cache fragmentation from tiny coordinate changes
    return get_land_use(round(lat, 5), round(lon, 5), int(radius))


# ══════════════════════════════════════════════════════
#  FLOOD RISK (OpenFEMA / simplified)
# ══════════════════════════════════════════════════════

def get_flood_risk(lat: float, lon: float) -> dict:
    """
    Estimate flood risk using OpenTopoData elevation API.
    Low elevation near water bodies = higher flood risk.
    Docs: https://www.opentopodata.org/
    Free, no key needed.
    """
    try:
        url = f"https://api.opentopodata.org/v1/srtm90m?locations={lat},{lon}"
        resp = requests.get(url, timeout=8).json()
        elevation = resp.get("results", [{}])[0].get("elevation", None)
        if elevation is None:
            return {"flood_risk": "unknown", "elevation_m": None}
        risk = (
            "Very High 🔴" if elevation < 5   else
            "High 🟠"      if elevation < 15  else
            "Moderate 🟡"  if elevation < 30  else
            "Low 🟢"       if elevation < 100 else
            "Very Low ✅"
        )
        return {"flood_risk": risk, "elevation_m": elevation}
    except Exception as e:
        return {"flood_risk": "unknown", "elevation_m": None, "error": str(e)}


@_ttl_cache(ttl_s=3600, max_items=512)
def get_flood_risk_cached(lat: float, lon: float) -> dict:
    return get_flood_risk(round(lat, 5), round(lon, 5))


# ══════════════════════════════════════════════════════
#  SPATIAL HOTSPOT DETECTION (H3 Hexagonal Binning)
# ══════════════════════════════════════════════════════

def compute_hotspots(competitors: list, lat: float, lon: float) -> dict:
    """
    Simple grid-based hotspot detection when H3 is not installed.
    Groups competitors into 500m grid cells and identifies clusters.
    """
    if not competitors:
        return {"hotspots": [], "coldspots": []}

    grid = {}
    cell_size = 0.005   # ~500m in degrees

    for comp in competitors:
        clat = comp.get("lat")
        clon = comp.get("lon")
        if clat is None or clon is None:
            continue
        cell = (round(clat / cell_size) * cell_size,
                round(clon / cell_size) * cell_size)
        if cell not in grid:
            grid[cell] = []
        grid[cell].append(comp)

    hotspots  = [{"lat": k[0], "lon": k[1], "count": len(v)}
                 for k, v in grid.items() if len(v) >= 3]
    coldspots = [{"lat": k[0], "lon": k[1], "count": len(v)}
                 for k, v in grid.items() if len(v) == 1]

    hotspots.sort(key=lambda x: -x["count"])
    return {"hotspots": hotspots[:10], "coldspots": coldspots[:10]}


@_ttl_cache(ttl_s=1200, max_items=128)
def get_road_score_cached(lat: float, lon: float, radius: int):
    return get_road_score(round(lat, 5), round(lon, 5), int(radius))


@_ttl_cache(ttl_s=1200, max_items=256)
def get_competitors_smart_cached(lat: float, lon: float, business_type: str, radius: int, source: str):
    return get_competitors_smart(round(lat, 5), round(lon, 5), (business_type or "restaurant").lower(), int(radius), source or "osm")


# ══════════════════════════════════════════════════════
#  API ENDPOINTS
# ══════════════════════════════════════════════════════

@app.get("/health")
def health():
    """Health check endpoint."""
    keys = {
        "google_places":    bool(GOOGLE_PLACES_API_KEY),
        "foursquare":       bool(FOURSQUARE_API_KEY),
        "opencage":         bool(OPENCAGE_API_KEY),
        "openrouteservice": bool(OPENROUTESERVICE_API_KEY),
    }
    return {
        "status":      "ok",
        "api_keys":    keys,
        "worldpop_tif_present": os.path.exists("worldpop.tif"),
    }


@app.get("/business-types")
def business_types():
    """Return the list of supported business types."""
    return {
        "business_types": list(BUSINESS_TAGS.keys()),
        "count":          len(BUSINESS_TAGS),
    }


@app.get("/geocode")
def geocode(q: str = Query(..., description="Address or place name to search")):
    """
    Geocode an address to lat/lon.
    Tries: OpenCage → Google → Nominatim
    """
    results = geocode_cached(q)

    if not results:
        raise HTTPException(status_code=404, detail=f"No results found for: {q}")

    return {"query": q, "results": results}


@app.post("/analyze")
def analyze(req: AnalysisRequest):
    """
    Full site readiness analysis.
    Runs selected modules and returns composite score + all data.
    """
    results    = {}
    errors     = {}
    start_time = time.time()

    # ── Module 1: Roads ──────────────────────────────────────
    if req.run_roads:
        try:
            # Roads is usually the slowest part (osmnx/Overpass + graph ops)
            road_data = get_road_score_cached(req.lat, req.lon, req.radius)

            # Convert road geometry to lightweight GeoJSON for the frontend map.
            # Keep this capped to avoid huge payloads.
            try:
                edges = road_data.get("edges_gdf")
                if edges is not None and getattr(edges, "empty", True) is False:
                    edges_wgs = edges.to_crs("epsg:4326")
                    features = []
                    cap = 8000
                    for _, row in edges_wgs.head(cap).iterrows():
                        geom = row.get("geometry")
                        if geom is None:
                            continue
                        # Handle LineString and MultiLineString safely
                        line_parts = []
                        try:
                            gtype = getattr(geom, "geom_type", None)
                            if gtype == "LineString":
                                line_parts = [geom]
                            elif gtype == "MultiLineString":
                                line_parts = list(getattr(geom, "geoms", []))
                            else:
                                continue
                        except Exception:
                            continue

                        def _safe_prop(v):
                            if v is None:
                                return None
                            if isinstance(v, (int, float, bool)):
                                return v
                            if isinstance(v, (list, tuple)) and len(v) > 0:
                                # osmnx sometimes gives highway as a list
                                return _safe_prop(v[0])
                            s = str(v)
                            return None if s in ("nan", "None", "") else s[:120]

                        for part in line_parts:
                            try:
                                coords_raw = list(part.coords)
                            except Exception:
                                continue
                            if len(coords_raw) < 2:
                                continue
                            # Ensure plain JSON floats (and keep payload smaller)
                            coords = [[round(float(x), 6), round(float(y), 6)] for (x, y) in coords_raw]

                            features.append({
                                "type": "Feature",
                                "geometry": {"type": "LineString", "coordinates": coords},
                                "properties": {
                                    "highway": _safe_prop(row.get("highway", "unclassified")) or "unclassified",
                                    "name": _safe_prop(row.get("name")),
                                },
                            })

                    road_data["roads_geojson"] = {"type": "FeatureCollection", "features": features}
                    road_data["roads_geojson_feature_count"] = len(features)
            except Exception:
                pass

            # Serialize GeoDataFrames — they can't be JSON-encoded
            road_data.pop("edges_gdf", None)
            road_data.pop("nodes_gdf", None)
            results["roads"] = road_data
        except Exception as e:
            errors["roads"] = str(e)
            traceback.print_exc()

    # ── Module 2: Competitors ────────────────────────────────
    if req.run_competitors:
        try:
            comp_data = get_competitors_smart_cached(
                req.lat, req.lon,
                req.business_type or "restaurant",
                req.radius,
                req.competitor_source,
            )
            # Spatial hotspot detection
            comp_data["spatial"] = compute_hotspots(
                comp_data.get("competitors", []), req.lat, req.lon
            )
            results["competitors"] = comp_data
        except Exception as e:
            errors["competitors"] = str(e)
            traceback.print_exc()

    # ── Module 3: Weather + AQI ──────────────────────────────
    if req.run_weather:
        from datetime import date, timedelta
        start = req.start_date or (date.today() - timedelta(days=30)).strftime("%Y-%m-%d")
        end   = req.end_date   or (date.today() - timedelta(days=1)).strftime("%Y-%m-%d")
        try:
            weather_data = get_weather_aqi(req.lat, req.lon, start, end)
            results["weather"] = weather_data
        except Exception as e:
            errors["weather"] = str(e)
            traceback.print_exc()

    # ── Module 4: Population ─────────────────────────────────
    if req.run_population:
        try:
            pop_data = get_population_smart(req.lat, req.lon, req.population_radius_pixels)
            results["population"] = pop_data
        except Exception as e:
            errors["population"] = str(e)
            traceback.print_exc()

    # ── Module 5: Land Use ───────────────────────────────────
    try:
        results["land_use"] = get_land_use_cached(req.lat, req.lon, min(req.radius, 1000))
    except Exception as e:
        errors["land_use"] = str(e)

    # ── Module 6: Flood Risk ─────────────────────────────────
    try:
        results["flood_risk"] = get_flood_risk_cached(req.lat, req.lon)
    except Exception as e:
        errors["flood_risk"] = str(e)

    # ── Module 7: Isochrones ─────────────────────────────────
    try:
        iso = get_isochrone_ors(req.lat, req.lon)
        if not iso:
            iso = get_isochrone_nominatim_approx(req.lat, req.lon)
        results["isochrones"] = iso
    except Exception as e:
        errors["isochrones"] = str(e)

    # ── Composite Scoring ────────────────────────────────────
    weights = {
        "roads":       req.weight_roads,
        "competitors": req.weight_competitors,
        "weather":     req.weight_weather,
        "population":  req.weight_population,
    }
    scoring = compute_composite_score(results, weights)

    elapsed = round(time.time() - start_time, 2)

    return {
        "location": {
            "lat":    req.lat,
            "lon":    req.lon,
            "radius": req.radius,
        },
        "scoring":   scoring,
        "results":   results,
        "errors":    errors,
        "elapsed_s": elapsed,
        "config": {
            "competitor_source": req.competitor_source,
            "business_type":     req.business_type,
        },
    }


@app.get("/api-status")
def api_status():
    """Return which API keys are configured (values are never exposed)."""
    return {
        "GOOGLE_PLACES_API_KEY":    {"configured": bool(GOOGLE_PLACES_API_KEY),
                                     "used_for": "Competitor data (India), Geocoding",
                                     "get_at": "https://console.cloud.google.com/"},
        "FOURSQUARE_API_KEY":       {"configured": bool(FOURSQUARE_API_KEY),
                                     "used_for": "Competitor data fallback",
                                     "get_at": "https://developer.foursquare.com/"},
        "OPENCAGE_API_KEY":         {"configured": bool(OPENCAGE_API_KEY),
                                     "used_for": "Address geocoding",
                                     "get_at": "https://opencagedata.com/"},
        "OPENROUTESERVICE_API_KEY": {"configured": bool(OPENROUTESERVICE_API_KEY),
                                     "used_for": "Drive-time isochrones",
                                     "get_at": "https://openrouteservice.org/"},
    }
