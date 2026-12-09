import hashlib
import os
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app.database import database as database

router = APIRouter(prefix="/api/auth")
COOKIE = "pashubreed_session"
REMEMBER_SECONDS = 30 * 24 * 60 * 60
SESSION_SECONDS = 12 * 60 * 60
ATTEMPT_WINDOW = 15 * 60



class Credentials(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)
    remember: bool = False


def password_hash(password: str, salt: bytes) -> bytes:
    return hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=64 * 1024**2)


def session_digest(token: str) -> bytes:
    return hashlib.sha256(token.encode()).digest()


def require_json(request: Request) -> None:
    if request.headers.get("content-type", "").split(";", 1)[0].lower() != "application/json":
        raise HTTPException(415, "Expected a JSON request.")


def limit_attempts(request: Request) -> None:
    address = request.client.host if request.client else "unknown"
    now = int(time.time())
    with database() as db:
        db.execute("DELETE FROM attempts WHERE expires <= ?", (now,))
        count = db.execute(
            "INSERT INTO attempts VALUES (?, ?, 1) ON CONFLICT(address) "
            "DO UPDATE SET count = attempts.count + 1 RETURNING count",
            (address, now + ATTEMPT_WINDOW),
        ).fetchone()["count"]
    if count > 30:
        raise HTTPException(429, "Too many attempts. Try again in 15 minutes.")


def secure_cookie(request: Request) -> bool:
    return request.url.scheme == "https" or os.environ.get("AUTH_SECURE_COOKIE") == "1"


def start_session(db, request: Request, response: Response, account_id: str, remember: bool) -> None:
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    db.execute("DELETE FROM sessions WHERE expires <= ?", (now,))
    previous = request.cookies.get(COOKIE)
    if previous:
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (session_digest(previous),))
    duration = REMEMBER_SECONDS if remember else SESSION_SECONDS
    db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (session_digest(token), account_id, now + duration))
    response.headers["Cache-Control"] = "no-store"
    response.set_cookie(
        COOKIE, token, max_age=duration if remember else None,
        httponly=True, secure=secure_cookie(request), samesite="lax", path="/",
    )


def current_account(request: Request):
    token = request.cookies.get(COOKIE)
    if token:
        with database() as db:
            account = db.execute(
                "SELECT accounts.id, accounts.username, COALESCE(p.role, 'worker') AS role "
                "FROM accounts JOIN sessions ON sessions.account_id = accounts.id "
                "LEFT JOIN account_profiles p ON p.account_id = accounts.id "
                "WHERE token_hash = ? AND expires > ? AND COALESCE(p.active, 1) = 1",
                (session_digest(token), int(time.time())),
            ).fetchone()
        if account is not None:
            return dict(account)
    raise HTTPException(401, "Sign in to continue.")


def administrator(account=Depends(current_account)):
    if account["role"] != "admin":
        raise HTTPException(403, "Administrator access required.")
    return account


@router.post("/login", dependencies=[Depends(require_json), Depends(limit_attempts)])
def login(credentials: Credentials, request: Request, response: Response):
    username = credentials.username.strip().lower()
    with database() as db:
        account = db.execute(
            "SELECT a.*, COALESCE(p.active,1) AS active, COALESCE(p.role,'worker') AS role "
            "FROM accounts a LEFT JOIN account_profiles p ON a.id=p.account_id WHERE username=?", (username,),
        ).fetchone()
        digest = password_hash(credentials.password, account["salt"] if account else bytes(16))
        if account is None or not secrets.compare_digest(account["password_hash"], digest) or not account["active"]:
            raise HTTPException(401, "Incorrect user ID or password.")
        start_session(db, request, response, account["id"], credentials.remember)
    return {"id": account["id"], "username": username, "role": account["role"]}


@router.get("/session")
def session(response: Response, account=Depends(current_account)):
    response.headers["Cache-Control"] = "no-store"
    return account


@router.post("/logout", status_code=204, dependencies=[Depends(require_json)])
def logout(request: Request):
    token = request.cookies.get(COOKIE)
    if token:
        with database() as db:
            db.execute("DELETE FROM sessions WHERE token_hash = ?", (session_digest(token),))
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    response.delete_cookie(COOKIE, path="/", httponly=True, secure=secure_cookie(request), samesite="lax")
    return response
