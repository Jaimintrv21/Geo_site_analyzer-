"""
db_routes.py – Extra DB-backed API routes included by api.py.
Provides: /auth/register, /auth/login, /auth/me,
          /history (GET/POST/DELETE),
          /saved   (GET/POST/DELETE),
          /compare/history (GET), /compare/save (POST)
"""
from datetime import datetime, timezone
from fastapi import Depends, HTTPException, Query
from bson import ObjectId

def _make_db_id(raw):
    try:
        return ObjectId(raw)
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid id format")


def register_db_routes(app, get_db, get_current_user,
                       COL_USERS, COL_LOCATION_HISTORY,
                       record_location_history, fetch_location_history,
                       RegisterRequest, LoginRequest,
                       _hash_password, _verify_password, _create_token,
                       secrets):

    COL_SAVED    = "saved_locations"
    COL_COMPARES = "compare_history"

    # ── AUTH ─────────────────────────────────────────────────────────────

    @app.post("/auth/register", tags=["auth"])
    async def auth_register(body: RegisterRequest):
        db  = await get_db()
        col = db[COL_USERS]
        if await col.find_one({"email": body.email.lower()}):
            raise HTTPException(status_code=409, detail="Email already registered")
        uid = secrets.token_hex(12)
        doc = {
            "_id":           uid,
            "name":          body.name.strip(),
            "email":         body.email.lower().strip(),
            "password_hash": _hash_password(body.password),
            "role":          body.role,
            "created_at":    datetime.now(timezone.utc).isoformat(),
        }
        await col.insert_one(doc)
        token = _create_token(uid, doc["email"], doc["role"], doc["name"])
        return {"user_id": uid, "name": doc["name"], "email": doc["email"],
                "role": doc["role"], "token": token}

    @app.post("/auth/login", tags=["auth"])
    async def auth_login(body: LoginRequest):
        db  = await get_db()
        col = db[COL_USERS]
        user = await col.find_one({"email": body.email.lower().strip()})
        if not user or not _verify_password(body.password, user["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid email or password")
        uid   = str(user["_id"])
        token = _create_token(uid, user["email"], user.get("role", "analyst"), user.get("name", ""))
        return {"user_id": uid, "name": user.get("name", ""), "email": user["email"],
                "role": user.get("role", "analyst"), "token": token}

    @app.get("/auth/me", tags=["auth"])
    async def auth_me(cu: dict = Depends(get_current_user)):
        return {"user_id": cu["sub"], "name": cu.get("name", ""),
                "email": cu.get("email", ""), "role": cu.get("role", "analyst")}

    # ── HISTORY ───────────────────────────────────────────────────────────

    @app.get("/history", tags=["history"])
    async def get_history_ep(
        limit: int = Query(50, ge=1, le=200),
        cu: dict = Depends(get_current_user),
    ):
        return await fetch_location_history(cu["sub"], limit=limit)

    @app.post("/history", tags=["history"])
    async def post_history_ep(body: dict, cu: dict = Depends(get_current_user)):
        await record_location_history(
            user_id=cu["sub"],
            lat=body.get("lat", 0),
            lon=body.get("lon", 0),
            label=body.get("label", ""),
            score=body.get("score"),
            meta=body.get("meta", {}),
        )
        return {"status": "ok"}

    @app.delete("/history/{record_id}", tags=["history"])
    async def delete_history_ep(record_id: str, cu: dict = Depends(get_current_user)):
        db  = await get_db()
        oid = _make_db_id(record_id)
        res = await db[COL_LOCATION_HISTORY].delete_one({"_id": oid, "user_id": cu["sub"]})
        if res.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Record not found")
        return {"status": "deleted"}

    # ── SAVED ─────────────────────────────────────────────────────────────

    @app.get("/saved", tags=["saved"])
    async def get_saved_ep(cu: dict = Depends(get_current_user)):
        db   = await get_db()
        docs = await db[COL_SAVED].find({"user_id": cu["sub"]}).sort("saved_at", -1).to_list(200)
        return [{"id": str(d["_id"]), "name": d.get("name", ""), "lat": d.get("lat", 0),
                 "lng": d.get("lng", 0), "score": d.get("score"), "tag": d.get("tag", ""),
                 "saved_at": d.get("saved_at", "")} for d in docs]

    @app.post("/saved", tags=["saved"])
    async def post_saved_ep(body: dict, cu: dict = Depends(get_current_user)):
        db  = await get_db()
        doc = {"user_id": cu["sub"], "name": body.get("name", ""),
               "lat": body.get("lat", 0), "lng": body.get("lng", 0),
               "score": body.get("score"), "tag": body.get("tag", "Commercial"),
               "saved_at": datetime.now(timezone.utc).isoformat()}
        res = await db[COL_SAVED].insert_one(doc)
        return {"status": "ok", "id": str(res.inserted_id)}

    @app.delete("/saved/{doc_id}", tags=["saved"])
    async def delete_saved_ep(doc_id: str, cu: dict = Depends(get_current_user)):
        db  = await get_db()
        oid = _make_db_id(doc_id)
        res = await db[COL_SAVED].delete_one({"_id": oid, "user_id": cu["sub"]})
        if res.deleted_count == 0:
            raise HTTPException(status_code=404, detail="Not found")
        return {"status": "deleted"}

    # ── COMPARE HISTORY ────────────────────────────────────────────────────

    @app.get("/compare/history", tags=["compare"])
    async def get_compare_hist(
        limit: int = Query(20, ge=1, le=100),
        cu: dict = Depends(get_current_user),
    ):
        db   = await get_db()
        docs = await db[COL_COMPARES].find({"user_id": cu["sub"]}).sort("created_at", -1).to_list(limit)
        return [{"id": str(d["_id"]), "zone_a": d.get("zone_a", {}), "zone_b": d.get("zone_b", {}),
                 "score_a": d.get("score_a"), "score_b": d.get("score_b"),
                 "created_at": d.get("created_at", "")} for d in docs]

    @app.post("/compare/save", tags=["compare"])
    async def save_compare_ep(body: dict, cu: dict = Depends(get_current_user)):
        db  = await get_db()
        doc = {"user_id": cu["sub"], "zone_a": body.get("zone_a", {}),
               "zone_b": body.get("zone_b", {}), "score_a": body.get("score_a"),
               "score_b": body.get("score_b"), "created_at": datetime.now(timezone.utc).isoformat()}
        res = await db[COL_COMPARES].insert_one(doc)
        return {"status": "ok", "id": str(res.inserted_id)}
