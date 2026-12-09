import json
import os
import re
import secrets
import time
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, HttpUrl

from app.inference import BREEDS, ROOT
from app.routes.auth import administrator, database, limit_attempts, password_hash, require_json
from app.routes.registrations import Registration

router = APIRouter(prefix="/api/admin", dependencies=[Depends(administrator)])


def audit(db, account, action, resource):
    db.execute("INSERT INTO admin_audit(actor,action,resource,created_at) VALUES (?,?,?,?)",
               (account["id"], action, resource, int(time.time())))


def breed_catalog(db, include_archived=False):
    breeds = {key: {**value, "archived": False} for key, value in BREEDS.items()}
    for row in db.execute("SELECT * FROM breed_overrides"):
        breeds[row["breed_id"]] = {**json.loads(row["data_json"]), "archived": bool(row["archived"])}
    return {key: value for key, value in breeds.items() if include_archived or not value["archived"]}


@router.get("/data")
def dashboard(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    with database() as db:
        users = [dict(row) for row in db.execute(
            "SELECT a.id,a.username,COALESCE(p.active,1) active,p.created_at FROM accounts a "
            "LEFT JOIN account_profiles p ON a.id=p.account_id WHERE COALESCE(p.role,'worker')='worker' ORDER BY username"
        )]
        records = [dict(row) for row in db.execute(
            "SELECT r.*, a.username, s.created_at, s.outcome, COALESCE(m.archived,0) archived "
            "FROM animal_registrations r JOIN accounts a ON r.account_id=a.id "
            "LEFT JOIN centralized_scans s ON r.account_id=s.account_id AND r.scan_id=s.scan_id "
            "LEFT JOIN registration_metadata m ON r.id=m.registration_id ORDER BY s.created_at DESC"
        )]
        scans = [dict(row) for row in db.execute(
            "SELECT s.account_id,s.scan_id,s.created_at,s.outcome,s.result_json,s.error_code,a.username,r.id registration_id,"
            "v.decision,v.breed_id reviewed_breed,v.notes,v.reviewed_at,reviewer.username reviewer "
            "FROM centralized_scans s JOIN accounts a ON a.id=s.account_id "
            "LEFT JOIN animal_registrations r ON r.account_id=s.account_id AND r.scan_id=s.scan_id "
            "LEFT JOIN prediction_reviews v ON v.account_id=s.account_id AND v.scan_id=s.scan_id "
            "LEFT JOIN accounts reviewer ON reviewer.id=v.reviewer ORDER BY s.created_at DESC"
        )]
        breeds = list(breed_catalog(db, True).values())
        audits = [dict(row) for row in db.execute(
            "SELECT l.id,l.action,l.resource,l.created_at,a.username FROM admin_audit l "
            "JOIN accounts a ON a.id=l.actor ORDER BY l.id DESC"
        )]
    for row in records:
        row["details"] = json.loads(row.pop("details_json"))
        row["details"].pop("mobile", None)
    for row in scans:
        row["result"] = json.loads(row.pop("result_json") or "null")
    active = getattr(request.app.state, "model", None)
    labels_path = ROOT / os.getenv("LABELS_PATH", "backend/models/labels.json")
    card_path = ROOT / os.getenv("MODEL_CARD_PATH", "backend/models/model_card.json")
    labels = active.labels if active else json.loads(labels_path.read_text(encoding="utf8")) if labels_path.is_file() else []
    model = active.card if active else json.loads(card_path.read_text(encoding="utf8")) if card_path.is_file() else {}
    return {"users": users, "records": records, "scans": scans, "breeds": breeds, "audit": audits,
            "classes": [label for label in labels if label != "other"], "model": model,
            "upload_mb": int(os.getenv("MAX_UPLOAD_MB", "8"))}


@router.get("/records/{record_id}")
def record_detail(record_id: str):
    with database() as db:
        row = db.execute("SELECT details_json FROM animal_registrations WHERE id=?", (record_id,)).fetchone()
    if not row:
        raise HTTPException(404, "Record not found.")
    return Response(row["details_json"], media_type="application/json", headers={"Cache-Control": "no-store"})


@router.get("/scans/{user_id}/{scan_id}/image")
def scan_image(user_id: str, scan_id: str):
    with database() as db:
        row = db.execute("SELECT image FROM centralized_scans WHERE account_id=? AND scan_id=?", (user_id, scan_id)).fetchone()
    if not row:
        raise HTTPException(404, "Image unavailable.")
    return Response(row["image"], media_type="image/jpeg", headers={"Cache-Control": "no-store"})


class Worker(BaseModel):
    username: str = Field(pattern=r"^[a-z0-9][a-z0-9_.-]{2,63}$")
    password: str | None = Field(default=None, min_length=8, max_length=128)
    active: bool = True


@router.put("/users/{user_id}", dependencies=[Depends(require_json)])
def update_worker(user_id: str, worker: Worker, account=Depends(administrator)):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        duplicate = db.execute("SELECT id FROM accounts WHERE username=?", (worker.username,)).fetchone()
        if duplicate and duplicate["id"] != user_id:
            raise HTTPException(409, "Username already in use.")
        if user_id == "new":
            if not worker.password:
                raise HTTPException(422, "A password is required.")
            user_id = uuid4().hex
            salt = secrets.token_bytes(16)
            db.execute("INSERT INTO accounts VALUES (?,?,?,?)",
                       (user_id, worker.username, salt, password_hash(worker.password, salt)))
            db.execute("INSERT INTO account_profiles VALUES (?,'worker',?,?)", (user_id, int(worker.active), int(time.time())))
            audit(db, account, "User created", user_id)
        else:
            old = db.execute(
                "SELECT COALESCE(p.active,1) active FROM accounts a LEFT JOIN account_profiles p ON a.id=p.account_id "
                "WHERE a.id=? AND COALESCE(p.role,'worker')='worker'", (user_id,),
            ).fetchone()
            if not old:
                raise HTTPException(404, "Field worker not found.")
            db.execute("UPDATE accounts SET username=? WHERE id=?", (worker.username, user_id))
            db.execute("INSERT INTO account_profiles(account_id,active) VALUES (?,?) "
                       "ON CONFLICT(account_id) DO UPDATE SET active=excluded.active", (user_id, int(worker.active)))
            if worker.password:
                salt = secrets.token_bytes(16)
                db.execute("UPDATE accounts SET salt=?,password_hash=? WHERE id=?",
                           (salt, password_hash(worker.password, salt), user_id))
                audit(db, account, "Worker password reset", user_id)
            if worker.password or not worker.active:
                db.execute("DELETE FROM sessions WHERE account_id=?", (user_id,))
            action = "User activated" if worker.active else "User deactivated"
            audit(db, account, action if old["active"] != worker.active else "User edited", user_id)
    return {"id": user_id}


class PasswordChange(BaseModel):
    current: str = Field(min_length=1, max_length=128)
    replacement: str = Field(min_length=12, max_length=128)


@router.post("/password", dependencies=[Depends(require_json), Depends(limit_attempts)])
def change_password(payload: PasswordChange, account=Depends(administrator)):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT salt,password_hash FROM accounts WHERE id=?", (account["id"],)).fetchone()
        if not secrets.compare_digest(row["password_hash"], password_hash(payload.current, row["salt"])):
            raise HTTPException(400, "Current password is incorrect.")
        salt = secrets.token_bytes(16)
        db.execute("UPDATE accounts SET salt=?,password_hash=? WHERE id=?",
                   (salt, password_hash(payload.replacement, salt), account["id"]))
        db.execute("DELETE FROM sessions WHERE account_id=?", (account["id"],))
        audit(db, account, "Administrator password changed", account["id"])
    return {"ok": True}


class AdminRegistration(Registration):
    archived: bool = False


@router.put("/records/{record_id}", dependencies=[Depends(require_json)])
def edit_record(record_id: str, record: AdminRegistration, account=Depends(administrator)):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        previous = db.execute("SELECT archived FROM registration_metadata WHERE registration_id=?", (record_id,)).fetchone()
        if record.breed_id not in breed_catalog(db, True):
            raise HTTPException(422, "Unknown breed.")
        result = db.execute("UPDATE animal_registrations SET breed_id=?,details_json=? WHERE id=?",
                            (record.breed_id, record.details.model_dump_json(), record_id))
        if not result.rowcount:
            raise HTTPException(404, "Record not found.")
        db.execute("INSERT INTO registration_metadata VALUES (?,?) "
                   "ON CONFLICT(registration_id) DO UPDATE SET archived=excluded.archived", (record_id, int(record.archived)))
        changed = bool(previous and previous["archived"]) != record.archived
        audit(db, account, ("Animal archived" if record.archived else "Animal restored") if changed else "Animal updated", record_id)
    return {"ok": True}


class Review(BaseModel):
    decision: Literal["confirmed", "corrected", "new_image", "unresolved"]
    breed_id: str | None = None
    notes: str = Field(default="", max_length=1000)


@router.put("/reviews/{user_id}/{scan_id}", dependencies=[Depends(require_json)])
def review_scan(user_id: str, scan_id: str, review: Review, account=Depends(administrator)):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        scan = db.execute("SELECT result_json FROM centralized_scans WHERE account_id=? AND scan_id=?", (user_id, scan_id)).fetchone()
        if not scan:
            raise HTTPException(404, "Scan not found.")
        breed_id = review.breed_id if review.decision == "corrected" else None
        if review.decision == "confirmed" and scan["result_json"]:
            breed_id = json.loads(scan["result_json"])["predictions"][0]["breed_id"]
        if review.decision in {"confirmed", "corrected"} and breed_id not in breed_catalog(db, True):
            raise HTTPException(422, "A valid breed is required for this decision.")
        values = (user_id, scan_id, review.decision, breed_id, review.notes, account["id"], int(time.time()))
        db.execute("INSERT INTO prediction_reviews VALUES (?,?,?,?,?,?,?) ON CONFLICT(account_id,scan_id) DO UPDATE SET "
                   "decision=excluded.decision,breed_id=excluded.breed_id,notes=excluded.notes,"
                   "reviewer=excluded.reviewer,reviewed_at=excluded.reviewed_at", values)
        db.execute("INSERT INTO prediction_review_history(account_id,scan_id,decision,breed_id,notes,reviewer,reviewed_at) "
                   "VALUES (?,?,?,?,?,?,?)", values)
        if breed_id:
            db.execute("UPDATE animal_registrations SET breed_id=? WHERE account_id=? AND scan_id=?", (breed_id, user_id, scan_id))
        audit(db, account, "Prediction review: " + review.decision + (f" ({breed_id})" if breed_id else ""), scan_id)
    return {"ok": True}


class BreedEdit(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    species: Literal["cattle", "buffalo"]
    origin: str | None = Field(default=None, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    primary_use: str | None = Field(default=None, max_length=200)
    traits: list[str] = Field(default_factory=list, max_length=30)
    source: HttpUrl | None = None
    photo_url: HttpUrl | None = None
    photo_credit: str = Field(default="", max_length=200)
    photo_license: str = Field(default="", max_length=200)
    archived: bool = False


@router.put("/breeds/{breed_id}", dependencies=[Depends(require_json)])
def edit_breed(breed_id: str, breed: BreedEdit, account=Depends(administrator)):
    with database() as db:
        existing = breed_catalog(db, True)
        if breed_id == "new":
            breed_id = re.sub(r"[^a-z0-9]+", "_", breed.name.lower()).strip("_") or uuid4().hex
            if breed_id in existing or breed_id == "other":
                raise HTTPException(409, "Breed already exists.")
        elif breed_id not in existing:
            raise HTTPException(404, "Breed not found.")
        original = existing.get(breed_id, {})
        item = breed.model_dump(mode="json", exclude={"archived", "photo_url", "photo_credit", "photo_license"})
        item.update(breed_id=breed_id, names=original.get("names", {"hi": None, "mr": None}), verified=bool(breed.source),
                    photo={"url": str(breed.photo_url), "credit": breed.photo_credit, "license": breed.photo_license}
                    if breed.photo_url else None)
        db.execute("INSERT INTO breed_overrides VALUES (?,?,?) ON CONFLICT(breed_id) DO UPDATE SET "
                   "data_json=excluded.data_json,archived=excluded.archived", (breed_id, json.dumps(item), int(breed.archived)))
        audit(db, account, "Breed archived" if breed.archived else "Breed guide updated", breed_id)
    return {"id": breed_id}
