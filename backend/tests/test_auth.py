from fastapi.testclient import TestClient

from app.main import app
from app.routes.auth import COOKIE, database


def test_account_lifecycle(create_worker):
    credentials = {"username": "New.User", "password": "a long test password"}
    with TestClient(app, base_url="https://testserver") as client:
        assert client.get("/api/breeds").status_code == 401
        assert client.post("/api/predict").status_code == 401
        assert client.get("/api/auth/session").status_code == 401

        assert client.post("/api/auth/register", json=credentials).status_code in {404, 405}
        assert client.put("/api/admin/users/new", json=credentials).status_code == 401
        create_worker(credentials["username"], credentials["password"])
        created = client.post("/api/auth/login", json=credentials)
        assert created.status_code == 200
        cookie = created.headers["set-cookie"]
        assert "HttpOnly" in cookie and "Secure" in cookie and "Max-Age" not in cookie
        account = created.json()
        assert account["username"] == "new.user"
        assert client.get("/api/auth/session").json() == account
        assert client.get("/api/breeds").status_code == 200
        assert client.put("/api/admin/users/new", json=credentials).status_code == 403

        old_token = client.cookies[COOKIE]
        assert client.post("/api/auth/logout").status_code == 415
        assert client.post("/api/auth/logout", json={}).status_code == 204
        assert client.get("/api/auth/session", headers={"Cookie": f"{COOKIE}={old_token}"}).status_code == 401
        assert client.post("/api/auth/login", json={**credentials, "password": "wrong"}).status_code == 401

    with TestClient(app, base_url="https://testserver") as client:
        logged_in = client.post("/api/auth/login", json={**credentials, "remember": True})
        assert logged_in.status_code == 200
        assert "Max-Age=2592000" in logged_in.headers["set-cookie"]
        assert logged_in.json() == account


def test_session_expiration(signed_in_client):
    with database() as db:
        db.execute("UPDATE sessions SET expires = 0")
    assert signed_in_client.get("/api/auth/session").status_code == 401
