# database.py
# MongoDB Database Initializer + Search Metadata Cache
# For: FastAPI + Motor (async) geo-analysis backend
#
# Responsibilities:
#   1. Connect to MongoDB via Motor (async)
#   2. Create all collections with schema validators
#   3. Create indexes for fast querying
#   4. Store & retrieve search metadata (to speed up repeated area lookups)
#   5. Cache layer for expensive Overpass / weather / competitor API calls

import asyncio
import hashlib
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional

from bson.objectid import ObjectId
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING, GEOSPHERE, IndexModel
from pymongo.errors import CollectionInvalid

try:
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent / ".env")
except ImportError:
    pass


# ─────────────────────────────────────────────
# CONFIG
# ─────────────────────────────────────────────

MONGO_URL: str = os.getenv("MONGO_URL", "mongodb://localhost:27017")
DB_NAME:   str = os.getenv("DB_NAME",   "geo_db")

# How long cached analysis results stay fresh (in seconds)
CACHE_TTL_SECONDS: int = int(os.getenv("CACHE_TTL_SECONDS", str(60 * 60 * 6)))  # 6 hours default

# Validation action: "warn" during development, "error" in production
VALIDATION_ACTION: str = os.getenv("MONGO_VALIDATION_ACTION", "warn")

# Gemini / Google AI key for AI summary generation
GEMINI_API_KEY: str = (
    os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY") or ""
).strip()


# ─────────────────────────────────────────────
# CONNECTION SINGLETON
# ─────────────────────────────────────────────

_client: Optional[AsyncIOMotorClient] = None
_db:     Optional[AsyncIOMotorDatabase] = None


def get_client() -> AsyncIOMotorClient:
    global _client
    if _client is None:
        _client = AsyncIOMotorClient(MONGO_URL)
    return _client


def get_db() -> AsyncIOMotorDatabase:
    global _db
    if _db is None:
        _db = get_client()[DB_NAME]
    return _db


async def close_connection() -> None:
    global _client, _db
    if _client:
        _client.close()
        _client = None
        _db = None


# ─────────────────────────────────────────────
# COLLECTION NAMES
# ─────────────────────────────────────────────

COL_USERS            = "users"
COL_PREFERENCES      = "user_preferences"
COL_SAVED_LOCATIONS  = "saved_locations"
COL_LOCATION_HISTORY = "location_history"
COL_ANALYSIS_REPORTS = "analysis_reports"
COL_COMPARISON       = "comparison_sessions"
COL_NOTIFICATIONS    = "notifications"
COL_SEARCH_METADATA  = "search_metadata"  # caches expensive API calls per area
COL_AREA_CACHE       = "area_cache"       # raw tile/area data cache (roads, zoning, etc.)


# ─────────────────────────────────────────────
# SCHEMA VALIDATORS  (MongoDB JSON Schema)
# ─────────────────────────────────────────────

VALIDATORS: dict[str, dict] = {

    COL_USERS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["email", "password_hash", "role", "created_at"],
            "properties": {
                "email":          {"bsonType": "string"},
                "password_hash":  {"bsonType": "string"},
                "role":           {"bsonType": "string", "enum": ["admin", "analyst", "viewer"]},
                "is_active":      {"bsonType": "bool"},
                "email_verified": {"bsonType": "bool"},
                "created_at":     {"bsonType": "date"},
            },
        }
    },

    COL_SAVED_LOCATIONS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["user_id", "lat", "lng", "created_at"],
            "properties": {
                "user_id":   {"bsonType": "string"},
                "lat":       {"bsonType": "double"},
                "lng":       {"bsonType": "double"},
                "is_pinned": {"bsonType": "bool"},
            },
        }
    },

    COL_PREFERENCES: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["user_id"],
            "properties": {
                "user_id": {"bsonType": "string"},
                "custom_categories": {
                    "bsonType": "array",
                    "items": {
                        "bsonType": "object",
                        "required": ["label", "icon"],
                        "properties": {
                            "label": {"bsonType": "string"},
                            "icon":  {"bsonType": "string"},
                        },
                    },
                },
            },
        }
    },

    COL_ANALYSIS_REPORTS: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["user_id", "lat", "lng", "total_score", "created_at"],
            "properties": {
                "user_id":     {"bsonType": "string"},
                "category":    {"bsonType": "string"},
                "lat":         {"bsonType": "double"},
                "lng":         {"bsonType": "double"},
                "total_score": {"bsonType": "double"},
                "cell_score":  {"bsonType": "double"},
                "land_score":  {"bsonType": "double"},
            },
        }
    },

    # Search metadata: stores per-location API responses so repeat searches
    # for the same area skip the slow Overpass / weather / competitor fetches.
    COL_SEARCH_METADATA: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["area_key", "data_type", "fetched_at", "expires_at", "payload"],
            "properties": {
                "area_key":   {"bsonType": "string"},  # hash(lat_rounded, lng_rounded, radius)
                "data_type":  {"bsonType": "string"},  # "roads" | "weather" | "competitors" | ...
                "fetched_at": {"bsonType": "date"},
                "expires_at": {"bsonType": "date"},    # TTL index on this field
                "payload":    {"bsonType": "object"},  # raw API response stored as subdocument
                "source":     {"bsonType": "string"},  # e.g. "overpass", "open-meteo", "ola-maps"
                "hit_count":  {"bsonType": "int"},     # how many times this cache entry was served
            },
        }
    },

    COL_AREA_CACHE: {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["geo_hash", "fetched_at", "expires_at"],
            "properties": {
                "geo_hash":   {"bsonType": "string"},
                "fetched_at": {"bsonType": "date"},
                "expires_at": {"bsonType": "date"},
            },
        }
    },
}


# ─────────────────────────────────────────────
# INDEX DEFINITIONS
# ─────────────────────────────────────────────

INDEXES: dict[str, list[IndexModel]] = {

    COL_USERS: [
        IndexModel([("email", ASCENDING)],        unique=True, name="email_unique"),
        IndexModel([("role", ASCENDING)],                      name="role"),
        IndexModel([("created_at", DESCENDING)],               name="created_at_desc"),
    ],

    COL_SAVED_LOCATIONS: [
        IndexModel([("user_id", ASCENDING)],                                    name="user_id"),
        IndexModel([("user_id", ASCENDING), ("is_pinned", DESCENDING)],         name="user_pinned"),
        # 2dsphere for geo queries ("find saved locations near X")
        IndexModel([("location", GEOSPHERE)],                     sparse=True,  name="geo_2dsphere"),
    ],

    COL_LOCATION_HISTORY: [
        IndexModel([("user_id", ASCENDING), ("visited_at", DESCENDING)],        name="user_history"),
        IndexModel([("lat", ASCENDING), ("lng", ASCENDING)],                    name="coords"),
    ],

    COL_ANALYSIS_REPORTS: [
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)],        name="user_reports"),
        IndexModel([("lat", ASCENDING), ("lng", ASCENDING)],                    name="report_coords"),
        IndexModel([("total_score", DESCENDING)],                               name="top_scores"),
    ],

    COL_COMPARISON: [
        IndexModel([("user_id", ASCENDING), ("created_at", DESCENDING)],        name="user_comparisons"),
    ],

    COL_NOTIFICATIONS: [
        IndexModel(
            [("user_id", ASCENDING), ("is_read", ASCENDING), ("created_at", DESCENDING)],
            name="user_unread",
        ),
    ],

    COL_SEARCH_METADATA: [
        # Primary lookup: area + data type
        IndexModel(
            [("area_key", ASCENDING), ("data_type", ASCENDING)],
            unique=True, name="area_datatype_unique",
        ),
        # TTL index: MongoDB auto-deletes expired cache documents
        IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_expires_at"),
        IndexModel([("data_type", ASCENDING)],                         name="data_type"),
        IndexModel([("hit_count", DESCENDING)],                        name="popular_cache"),
    ],

    COL_AREA_CACHE: [
        IndexModel([("geo_hash", ASCENDING)], unique=True, name="geo_hash_unique"),
        IndexModel([("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_area"),
    ],
}


# ─────────────────────────────────────────────
# INITIALIZER
# ─────────────────────────────────────────────

async def init_db() -> None:
    """
    Call once on application startup (in FastAPI lifespan).
    Creates collections + validators + indexes idempotently.
    """
    db = get_db()
    existing = await db.list_collection_names()

    all_collections = [
        COL_USERS, COL_PREFERENCES, COL_SAVED_LOCATIONS,
        COL_LOCATION_HISTORY, COL_ANALYSIS_REPORTS,
        COL_COMPARISON, COL_NOTIFICATIONS,
        COL_SEARCH_METADATA, COL_AREA_CACHE,
    ]

    for col_name in all_collections:
        if col_name not in existing:
            validator = VALIDATORS.get(col_name)
            kwargs: dict[str, Any] = {}
            if validator:
                kwargs["validator"] = validator
                kwargs["validationAction"] = VALIDATION_ACTION
            try:
                await db.create_collection(col_name, **kwargs)
                print(f"  [OK] Created collection: {col_name}")
            except CollectionInvalid:
                pass  # already exists (race on first deploy)
        else:
            print(f"  [EXISTS] Collection exists: {col_name}")

        # Create / update indexes
        if col_name in INDEXES:
            col = db[col_name]
            await col.create_indexes(INDEXES[col_name])

    print("  [DB] Database initialized.")


# ─────────────────────────────────────────────
# SEARCH METADATA CACHE  (core feature)
# ─────────────────────────────────────────────

def _area_key(lat: float, lng: float, radius_m: int = 2000) -> str:
    """
    Deterministic cache key for a geographic area.
    Rounds lat/lng to ~110 m precision (3 decimal places) so nearby
    clicks within the same block reuse the same cached data.
    """
    rounded = f"{lat:.3f}:{lng:.3f}:{radius_m}"
    return hashlib.sha256(rounded.encode()).hexdigest()[:16]


async def get_cached_area_data(
    lat: float,
    lng: float,
    data_type: str,
    radius_m: int = 2000,
) -> Optional[dict]:
    """
    Returns cached payload if it exists and hasn't expired, else None.

    data_type examples:
        "roads"       — Overpass road graph
        "weather"     — Open-Meteo 30-day stats
        "competitors" — Ola Maps / OSM nearby places
        "zoning"      — Overpass land-use polygons
        "flood"       — OpenTopoData elevation + flood risk
        "isochrones"  — ORS or circular approximation
        "population"  — future: census / data portal
    """
    db  = get_db()
    key = _area_key(lat, lng, radius_m)
    doc = await db[COL_SEARCH_METADATA].find_one(
        {"area_key": key, "data_type": data_type},
        {"payload": 1, "fetched_at": 1, "source": 1, "hit_count": 1},
    )
    if doc is None:
        return None

    # Increment hit counter
    await db[COL_SEARCH_METADATA].update_one(
        {"_id": doc["_id"]},
        {"$inc": {"hit_count": 1}},
    )
    return doc["payload"]


async def set_cached_area_data(
    lat: float,
    lng: float,
    data_type: str,
    payload: dict,
    source: str = "unknown",
    radius_m: int = 2000,
    ttl_seconds: Optional[int] = None,
) -> None:
    """
    Upserts a cache entry for the given area + data type.
    Uses the TTL index on `expires_at` for automatic cleanup.
    """
    db      = get_db()
    key     = _area_key(lat, lng, radius_m)
    ttl     = ttl_seconds or CACHE_TTL_SECONDS
    now     = datetime.now(timezone.utc)
    expires = now + timedelta(seconds=ttl)

    await db[COL_SEARCH_METADATA].update_one(
        {"area_key": key, "data_type": data_type},
        {
            "$set": {
                "area_key":   key,
                "data_type":  data_type,
                "payload":    payload,
                "source":     source,
                "fetched_at": now,
                "expires_at": expires,
            },
            "$setOnInsert": {
                "hit_count": 0,
            },
        },
        upsert=True,
    )


async def invalidate_area_cache(lat: float, lng: float, radius_m: int = 2000) -> int:
    """
    Force-expire all cached data for a given area (e.g. after manual refresh).
    Returns number of documents deleted.
    """
    db  = get_db()
    key = _area_key(lat, lng, radius_m)
    result = await db[COL_SEARCH_METADATA].delete_many({"area_key": key})
    return result.deleted_count


async def get_cache_stats() -> list[dict]:
    """
    Returns a summary of cached areas sorted by popularity.
    Useful for a /admin/cache-stats endpoint.
    """
    db = get_db()
    pipeline = [
        {"$group": {
            "_id":        "$data_type",
            "total_docs": {"$sum": 1},
            "total_hits": {"$sum": "$hit_count"},
            "oldest":     {"$min": "$fetched_at"},
            "newest":     {"$max": "$fetched_at"},
        }},
        {"$sort": {"total_hits": -1}},
    ]
    cursor = db[COL_SEARCH_METADATA].aggregate(pipeline)
    return await cursor.to_list(length=None)


# ─────────────────────────────────────────────
# USER SEARCH HISTORY HELPERS
# ─────────────────────────────────────────────

async def record_location_history(
    user_id: str,
    lat: float,
    lng: float,
    name: str,
    total_score: Optional[int] = None,
) -> None:
    """
    Appends a location-history entry and keeps only the latest 100 per user
    to avoid unbounded growth.
    """
    db  = get_db()
    col = db[COL_LOCATION_HISTORY]

    await col.insert_one({
        "user_id":     user_id,
        "lat":         lat,
        "lng":         lng,
        "name":        name,
        "total_score": total_score,
        "visited_at":  datetime.now(timezone.utc),
    })

    # Keep only the 100 most recent entries per user
    recent = await col.find(
        {"user_id": user_id},
        {"_id": 1},
    ).sort("visited_at", DESCENDING).skip(100).to_list(length=None)

    if recent:
        ids = [doc["_id"] for doc in recent]
        await col.delete_many({"_id": {"$in": ids}})


async def get_frequent_areas(user_id: str, limit: int = 5) -> list[dict]:
    """
    Returns the areas the user has searched most, to pre-warm the cache UI.
    Groups by rounded lat/lng so nearby clicks count as the same area.
    """
    db = get_db()
    pipeline = [
        {"$match": {"user_id": user_id}},
        {"$group": {
            "_id": {
                "lat": {"$round": ["$lat", 3]},
                "lng": {"$round": ["$lng", 3]},
            },
            "count":      {"$sum": 1},
            "last_visit": {"$max": "$visited_at"},
            "last_name":  {"$last": "$name"},
            "avg_score":  {"$avg": "$total_score"},
        }},
        {"$sort": {"count": -1}},
        {"$limit": limit},
        {"$project": {
            "lat":        "$_id.lat",
            "lng":        "$_id.lng",
            "count":      1,
            "last_visit": 1,
            "last_name":  1,
            "avg_score":  {"$round": ["$avg_score", 1]},
            "_id":        0,
        }},
    ]
    cursor = db[COL_LOCATION_HISTORY].aggregate(pipeline)
    return await cursor.to_list(length=None)


async def fetch_location_history(user_id: str, limit: int = 100) -> list[dict]:
    """Recent map searches for a user (for GET /history)."""
    db  = get_db()
    col = db[COL_LOCATION_HISTORY]
    cursor = col.find({"user_id": user_id}).sort("visited_at", DESCENDING).limit(limit)
    docs = await cursor.to_list(length=limit)
    out: list[dict] = []
    for d in docs:
        lat, lng = d.get("lat"), d.get("lng")
        if lat is None or lng is None:
            continue
        out.append({
            "id":    str(d["_id"]),
            "name":  d.get("name") or "Location",
            "lat":   float(lat),
            "lng":   float(lng),
            "score": int(d["total_score"]) if d.get("total_score") is not None else 0,
        })
    return out


# ─────────────────────────────────────────────
# AI SUMMARY (GEMINI)
# ─────────────────────────────────────────────

async def generate_ai_summary(report_id: str) -> None:
    """
    Calls Gemini to produce a concise 2–3 sentence summary for a saved
    analysis report and persists the result back to MongoDB.
    """
    if not GEMINI_API_KEY:
        print("  [AI] GEMINI_API_KEY not set — skipping AI summary generation.")
        return

    db     = get_db()
    report = await db[COL_ANALYSIS_REPORTS].find_one({"id": report_id})
    if not report:
        print(f"  [AI] Report {report_id} not found — skipping.")
        return

    import google.generativeai as genai

    genai.configure(api_key=GEMINI_API_KEY)
    model = genai.GenerativeModel("gemini-flash-latest")

    prompt = f"""
You are an AI assistant that summarizes geographical analysis reports.
Base your summary EXCLUSIVELY on the fields provided below — do not use
any external geographic or domain knowledge.

Name:                 {report.get('name')}
Coordinates:          {report.get('lat')}, {report.get('lng')}
Category:             {report.get('category')}
Total Score:          {report.get('total_score')}
Population Score:     {report.get('population_score')}
Accessibility Score:  {report.get('accessibility_score')}
Competition Score:    {report.get('competition_score')}
Risk Score:           {report.get('risk_score')}
Cell Tower Coverage:  {report.get('cell_score', 'N/A')}
Land Use Zone Score:  {report.get('land_score', 'N/A')}

Weights:  {json.dumps(report.get('weights', {}))}
Filters:  {json.dumps(report.get('filters', {}))}
Nearby:   {json.dumps(report.get('nearby', []))}

Write exactly 2–3 concise, professional sentences summarising this location.
Incorporate metric values, applied weights, cell-tower and land-use aspects,
and distances of nearby items. Return ONLY the summary text.
"""

    try:
        response   = model.generate_content(prompt)
        ai_summary = response.text.strip()

        await db[COL_ANALYSIS_REPORTS].update_one(
            {"id": report_id},
            {"$set": {"ai_summary": ai_summary}},
        )
        print(f"  [AI] Summary saved for report {report_id}.")
    except Exception as exc:
        print(f"  [AI] Failed to generate summary for {report_id}: {exc}")


async def save_and_predict_live_report(
    user_id: str,
    lat: float,
    lng: float,
    category: str,
    total_score: float,
    population_score: float,
    accessibility_score: float,
    competition_score: float,
    risk_score: float,
    cell_score: float,
    land_score: float,
    weights: dict,
    filters: dict,
    nearby: list,
    name: str = "Live Analysis Area",
) -> Optional[dict]:
    """Saves a real analysis report and runs Gemini prediction on it."""
    db        = get_db()
    report_id = str(ObjectId())

    live_report = {
        "id":                   report_id,
        "user_id":              user_id,
        "name":                 name,
        "lat":                  lat,
        "lng":                  lng,
        "category":             category,
        "total_score":          total_score,
        "population_score":     population_score,
        "accessibility_score":  accessibility_score,
        "competition_score":    competition_score,
        "risk_score":           risk_score,
        "cell_score":           cell_score,
        "land_score":           land_score,
        "ai_summary":           None,
        "weights":              weights,
        "filters":              filters,
        "nearby":               nearby,
        "created_at":           datetime.now(timezone.utc),
    }

    try:
        await db[COL_ANALYSIS_REPORTS].insert_one(live_report)
    except Exception as exc:
        print(f"  [DB] analysis_reports insert failed: {exc}")
        return None

    try:
        await generate_ai_summary(report_id)
    except Exception as exc:
        print(f"  [DB] AI summary step failed (report still saved): {exc}")

    try:
        return await db[COL_ANALYSIS_REPORTS].find_one({"id": report_id})
    except Exception as exc:
        print(f"  [DB] analysis_reports readback failed: {exc}")
        return None


# ─────────────────────────────────────────────
# FASTAPI LIFESPAN INTEGRATION
# ─────────────────────────────────────────────
# In your main api.py, wire it up like this:
#
#   from contextlib import asynccontextmanager
#   from fastapi import FastAPI
#   from database import init_db, close_connection
#
#   @asynccontextmanager
#   async def lifespan(app: FastAPI):
#       await init_db()
#       yield
#       await close_connection()
#
#   app = FastAPI(lifespan=lifespan)
#
# ─────────────────────────────────────────────


# ─────────────────────────────────────────────
# USAGE EXAMPLE  (how to plug into /analyze)
# ─────────────────────────────────────────────
#
#   from database import (
#       get_cached_area_data, set_cached_area_data,
#       record_location_history, save_and_predict_live_report,
#   )
#
#   @app.post("/analyze")
#   async def analyze(data: AnalyzeRequest):
#       lat, lng = data.lat, data.lng
#
#       # 1. Try cache first for each data type
#       roads = await get_cached_area_data(lat, lng, "roads")
#       if roads is None:
#           roads = fetch_roads_from_overpass(lat, lng)
#           await set_cached_area_data(lat, lng, "roads", roads, source="overpass")
#
#       weather = await get_cached_area_data(lat, lng, "weather")
#       if weather is None:
#           weather = fetch_weather(lat, lng)
#           await set_cached_area_data(lat, lng, "weather", weather,
#                                      source="open-meteo", ttl_seconds=3600 * 12)
#
#       competitors = await get_cached_area_data(lat, lng, "competitors")
#       if competitors is None:
#           competitors = fetch_competitors(lat, lng, data.category)
#           await set_cached_area_data(lat, lng, "competitors", competitors,
#                                      source="ola-maps", ttl_seconds=3600 * 2)
#
#       # 2. Compute score as before …
#       result = compute_score(roads, weather, competitors, ...)
#
#       # 3. Record search so frequent areas can be highlighted in UI
#       await record_location_history(data.user_id, lat, lng, data.name,
#                                     result["total_score"])
#       return result
#
# ─────────────────────────────────────────────