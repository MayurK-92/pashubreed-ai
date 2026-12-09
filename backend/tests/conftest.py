import pytest
import secrets
from uuid import uuid4
from fastapi.testclient import TestClient

from app.database import database
from app.main import app
from app.routes.auth import password_hash


@pytest.fixture
def auth_database(tmp_path, monkeypatch):
    path = tmp_path / "auth.sqlite3"
    monkeypatch.setenv("AUTH_DB_PATH", str(path))
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("AUTH_SECURE_COOKIE", raising=False)
    return path


@pytest.fixture
def create_worker(auth_database):
    def create(username, password):
        salt = secrets.token_bytes(16)
        with database() as db:
            db.execute("INSERT INTO accounts VALUES (?,?,?,?)",
                       (uuid4().hex, username.lower(), salt, password_hash(password, salt)))
    return create


@pytest.fixture
def signed_in_client(create_worker):
    client = TestClient(app)
    create_worker("tester", "test password")
    response = client.post("/api/auth/login", json={"username": "tester", "password": "test password"})
    assert response.status_code == 200
    return client
