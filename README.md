<div align="center">

# 🌍 GeoSpatial Site Readiness Analyzer

**An AI-powered location intelligence platform for geo-strategic site selection.**

[![FastAPI](https://img.shields.io/badge/FastAPI-0.110-009688?style=flat&logo=fastapi)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=flat&logo=react)](https://react.dev/)
[![MongoDB](https://img.shields.io/badge/MongoDB-7-47A248?style=flat&logo=mongodb)](https://www.mongodb.com/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat&logo=typescript)](https://www.typescriptlang.org/)

</div>

---

## What It Does

Pick any point on an interactive map and get an instant **Site Readiness Score (0–100)** built from real data:

| Signal | Source |
|---|---|
| 🏙️ Population density & age groups | WorldPop / Data Portal |
| 🛣️ Road network quality | OpenStreetMap Overpass |
| 🌤️ Weather & air quality (AQI) | Open-Meteo |
| 🌊 Flood risk & elevation | Open-Elevation |
| 🏪 Competitor count & names | Ola Maps + OSM |
| 📡 Cell tower coverage | Unwired Labs |
| 🗺️ Land use / zoning | OSM Overpass |

Results are broken down by **Population · Accessibility · Competition · Risk**, visualised on a speedometer, exported as PDF, and stored per-user in MongoDB.

---

## Tech Stack

```
frontend/   React 18 + TypeScript + Vite + Framer Motion + Zustand
backend/    FastAPI + Python 3.11+ (async, ThreadPoolExecutor)
database/   MongoDB (motor async driver)
maps/       Leaflet + Ola Maps tiles
auth/       PBKDF2-HMAC-SHA256 passwords · JWT (HS256) sessions
```

---

## Quick Start

### Prerequisites

| Tool | Version |
|---|---|
| Python | 3.10+ |
| Node.js | 18+ |
| MongoDB | 6+ (running locally on `:27017`) |

### 1 — Clone & install

```bash
git clone https://github.com/Jaimintrv21/ttt26.git
cd ttt26

# Backend
cd backend
pip install -r requirements.txt

# Frontend
cd ../frontend
npm install
```

### 2 — Configure environment

Create `backend/.env` (copy the template below):

```env
# API Keys
OPENCAGE_API_KEY=your_key
OLA_MAPS_API_KEY=your_key
CELL_TOWER_API_KEY=your_key

# MongoDB
MONGO_URL=mongodb://localhost:27017
DB_NAME=geo_db

# JWT  ← change this before deploying!
JWT_SECRET=change_me_to_a_random_64_char_string
JWT_EXPIRE_HOURS=72
```

### 3 — Run everything

**One command** (Windows):

```bat
start.bat
```

Or manually in three terminals:

```bash
# Terminal 1 – MongoDB
mongod

# Terminal 2 – Backend
cd backend
uvicorn api:app --reload --port 8000

# Terminal 3 – Frontend
cd frontend
npm run dev
```

Then open **http://localhost:5173**

---

## Features

- **🔐 Auth** — Register / login with JWT sessions; `ProtectedRoute` guards the dashboard; `PublicOnlyRoute` prevents re-visiting login when already signed in.
- **🗺️ Map-first UI** — Floating pill header, dark glass search bar, 5-category filter bar, spring-animated side panels.
- **📊 Insights panel** — Live score breakdown, score-aware dynamic header ("✦ Prime Location"), coordinates badge, PDF export.
- **💾 Saved** — Bookmark any analysed location; persisted in MongoDB per user.
- **🕒 Recents / History** — All analyses auto-recorded to DB; shown with relative timestamps and real scores.
- **⚖️ Compare** — Side-by-side score comparison of two map pins; results saved to DB with a history drawer.
- **🤖 Ask AI** — Natural language queries about the analysed zone.
- **📐 Controls** — Distance threshold, strict mode, weight sliders per scoring dimension, radius picker.

---

## API Reference

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/auth/register` | — | Create account |
| POST | `/auth/login` | — | Get JWT token |
| GET | `/auth/me` | 🔒 | Current user |
| POST | `/analyze` | — | Full site analysis |
| GET | `/history` | 🔒 | Analysis history |
| DELETE | `/history/{id}` | 🔒 | Delete one record |
| GET | `/saved` | 🔒 | Bookmarked locations |
| POST | `/saved` | 🔒 | Save a location |
| DELETE | `/saved/{id}` | 🔒 | Remove bookmark |
| GET | `/compare/history` | 🔒 | Past comparisons |
| POST | `/compare/save` | 🔒 | Save comparison |
| GET | `/geocode/autocomplete` | — | Location search |

Interactive docs: **http://localhost:8000/docs**

---

## Project Structure

```
ttt26/
├── backend/
│   ├── api.py                  # FastAPI app + all routes
│   ├── db_routes.py            # Auth / history / saved / compare endpoints
│   ├── database.py             # MongoDB init, collections, helpers
│   ├── no_hardware_backend.py  # Data-fetching logic (roads, weather, …)
│   └── .env                    # Secrets (git-ignored)
├── frontend/
│   └── src/
│       ├── features/           # Map, Insights, Sidebar panels
│       ├── pages/              # Dashboard, Profile, Settings, Auth
│       ├── services/
│       │   ├── api.ts          # /analyze, /nearby, geocode
│       │   ├── authService.ts  # JWT storage + auth calls
│       │   └── dbService.ts    # history / saved / compare CRUD
│       └── store/
│           └── dashboardStore.ts   # Global Zustand state
├── database.py                 # Shared DB helpers
└── start.bat                   # One-click launcher (Windows)
```

---

## License

MIT — see [LICENSE](LICENSE).
