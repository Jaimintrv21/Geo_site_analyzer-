@echo off
title GeoSpatial Site Readiness Analyzer - Launcher
color 0A

echo.
echo  ============================================================
echo   GeoSpatial Site Readiness Analyzer  ^|  Startup Script
echo  ============================================================
echo.

:: ── Resolve project root (folder this .bat lives in) ─────────────────────
set "ROOT=%~dp0"
set "BACKEND=%ROOT%backend"
set "FRONTEND=%ROOT%frontend"

:: ─────────────────────────────────────────────────────────────────────────
:: 1.  MONGODB  (skip if mongod not found — show warning instead of crash)
:: ─────────────────────────────────────────────────────────────────────────
echo  [1/3] Starting MongoDB...
where mongod >nul 2>&1
if %errorlevel% == 0 (
    start "MongoDB" cmd /k "title MongoDB ^| GeoApp && color 0B && echo Starting MongoDB on port 27017... && mongod --dbpath C:\data\db"
    echo       [OK] MongoDB window opened.
) else (
    echo       [WARN] mongod not found in PATH.
    echo             Make sure MongoDB is installed and running manually.
    echo             Download: https://www.mongodb.com/try/download/community
)
echo.

:: Give MongoDB 2 seconds to start before backend connects
timeout /t 2 /nobreak >nul

:: ─────────────────────────────────────────────────────────────────────────
:: 2.  FASTAPI BACKEND  (Python / Uvicorn)
:: ─────────────────────────────────────────────────────────────────────────
echo  [2/3] Starting FastAPI Backend...
if not exist "%BACKEND%\api.py" (
    echo       [ERROR] backend\api.py not found. Check project structure.
    pause
    exit /b 1
)

start "Backend - FastAPI" cmd /k ^
    "title Backend ^| FastAPI :8000 && color 0E && cd /d "%BACKEND%" && echo. && echo  Backend starting at http://localhost:8000 && echo  API Docs at http://localhost:8000/docs && echo. && python api.py"

echo       [OK] Backend window opened  -^>  http://localhost:8000
echo.

:: Give backend 3 seconds to initialise before opening frontend
timeout /t 3 /nobreak >nul

:: ─────────────────────────────────────────────────────────────────────────
:: 3.  VITE FRONTEND  (npm run dev)
:: ─────────────────────────────────────────────────────────────────────────
echo  [3/3] Starting Vite Frontend...
if not exist "%FRONTEND%\package.json" (
    echo       [ERROR] frontend\package.json not found. Check project structure.
    pause
    exit /b 1
)

start "Frontend - Vite" cmd /k ^
    "title Frontend ^| Vite :5173 && color 0D && cd /d "%FRONTEND%" && echo. && echo  Frontend starting at http://localhost:5173 && echo. && npm run dev"

echo       [OK] Frontend window opened  -^>  http://localhost:5173
echo.

:: ─────────────────────────────────────────────────────────────────────────
:: OPEN BROWSER  (after a short delay so Vite is ready)
:: ─────────────────────────────────────────────────────────────────────────
echo  Waiting 5 seconds for servers to boot, then opening browser...
timeout /t 5 /nobreak >nul
start "" "http://localhost:5173"

echo.
echo  ============================================================
echo   All services launched!
echo.
echo   Frontend  : http://localhost:5173
echo   Backend   : http://localhost:8000
echo   API Docs  : http://localhost:8000/docs
echo   MongoDB   : mongodb://localhost:27017  (db: geo_db)
echo  ============================================================
echo.
echo  Close this window or press any key to exit the launcher.
echo  (The 3 service windows will keep running independently.)
echo.
pause >nul
