import json
import sqlite3
from uuid import uuid4

from fastapi.testclient import TestClient

from app.main import app


def test_registered_details_are_account_scoped_and_retry_safe(auth_database, signed_in_client, create_worker):
    path = "/api/registrations/" + str(uuid4())
    details = {
        "animalId": "A-12", "sex": "Female", "age": "65", "owner": "Test Owner",
        "mobile": "9000000000", "earTag": "", "village": "Test Village",
        "state": "Maharashtra", "district": "Mumbai City", "notes": "",
    }
    payload = {"breed_id": "gir", "details": details}
    with TestClient(app) as other:
        assert other.put(path, json=payload).status_code == 401
        first = signed_in_client.put(path, json=payload)
        assert first.status_code == 200
        details["notes"] = "Updated"
        assert signed_in_client.put(path, json=payload).json() == first.json()

        create_worker("other", "test password")
        assert other.post("/api/auth/login", json={"username": "other", "password": "test password"}).status_code == 200
        second = other.put(path, json=payload)
        assert second.status_code == 200
        assert second.json()["id"] != first.json()["id"]

    with sqlite3.connect(auth_database) as db:
        rows = db.execute("SELECT id, details_json FROM animal_registrations").fetchall()
    assert len(rows) == 2
    assert all(json.loads(value) == details for _, value in rows)
