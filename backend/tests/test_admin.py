import base64
from io import BytesIO
from uuid import uuid4

from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.provision_admin import main as provision


def test_admin_and_worker_workflows(auth_database, signed_in_client, monkeypatch, create_worker):
    monkeypatch.setenv("ADMIN_USERNAME", "administrator")
    monkeypatch.setenv("ADMIN_PASSWORD", "administrator test password")
    provision()
    monkeypatch.setenv("ADMIN_PASSWORD", "different ignored password")
    provision()
    worker = signed_in_client.get("/api/auth/session").json()
    assert worker["role"] == "worker"
    assert signed_in_client.get("/api/admin/data").status_code == 403
    scan_id = str(uuid4())
    photo = BytesIO()
    Image.new("RGB", (64, 64)).save(photo, format="JPEG")
    payload = {
        "accountId": worker["id"], "createdAt": 1700000000000, "status": "unsure",
        "image": base64.b64encode(photo.getvalue()).decode(),
        "result": {"status": "unsure", "request_id": scan_id, "latency_ms": 10,
                   "model_version": "test", "species": "cattle", "predictions":
                   [{"breed_id": "gir", "breed_name": "Gir", "confidence": 0.5}]},
    }
    with TestClient(app) as second:
        create_worker("second", "worker password")
        assert second.post("/api/auth/login", json={"username": "second", "password": "worker password"}).status_code == 200
        assert second.put("/api/scans/" + scan_id, json=payload).status_code == 403
        assert second.get(f"/api/admin/scans/{worker['id']}/{scan_id}/image").status_code == 403
    assert signed_in_client.put("/api/scans/" + scan_id, json=payload).status_code == 204
    assert signed_in_client.put("/api/scans/" + scan_id, json=payload).status_code == 204
    details = {"animalId": "A-1", "sex": "Female", "age": "2", "owner": "Test Owner",
               "mobile": "9000000000", "earTag": "", "village": "Pune",
               "state": "Maharashtra", "district": "Pune", "notes": ""}
    saved = signed_in_client.put("/api/registrations/" + scan_id, json={"breed_id": "gir", "details": details})
    assert saved.status_code == 200
    record_id = saved.json()["id"]
    before = signed_in_client.get("/api/registrations/" + scan_id).json()
    with TestClient(app) as admin:
        assert admin.get("/api/admin/data").status_code == 401
        login = admin.post("/api/auth/login", json={"username": "administrator", "password": "administrator test password"})
        assert login.json()["role"] == "admin"
        assert admin.put("/api/admin/users/new", json={"username": "field-user", "password": "worker password"}).status_code == 200
        with TestClient(app) as new_worker:
            assert new_worker.post("/api/auth/login", json={"username": "field-user", "password": "worker password"}).json()["role"] == "worker"
        data = admin.get("/api/admin/data").json()
        assert len(data["scans"]) == 1
        assert "mobile" not in data["records"][0]["details"]
        assert admin.get(f"/api/admin/records/{record_id}").json()["mobile"] == details["mobile"]
        assert admin.get(f"/api/admin/scans/{worker['id']}/{scan_id}/image").headers["content-type"] == "image/jpeg"
        review = f"/api/admin/reviews/{worker['id']}/{scan_id}"
        assert admin.put(review, json={"decision": "new_image", "notes": "Try a side view."}).status_code == 200
        assert signed_in_client.get("/api/scans/requests").json()[0]["scan_id"] == scan_id
        assert admin.put(review, json={"decision": "corrected", "breed_id": "murrah"}).status_code == 200
        data = admin.get("/api/admin/data").json()
        assert data["records"][0]["breed_id"] == "murrah"
        assert data["scans"][0]["result"]["predictions"][0]["breed_id"] == "gir"
        assert signed_in_client.put("/api/registrations/" + scan_id, json={
            "breed_id": "gir", "details": details, "version": before["version"],
        }).status_code == 409
        assert admin.put(f"/api/admin/records/{record_id}", json={"breed_id": "murrah", "details": details, "archived": True}).status_code == 200
        assert admin.put("/api/admin/breeds/new", json={"name": "Test guide breed", "species": "cattle"}).status_code == 200
        assert any(b["breed_id"] == "test_guide_breed" for b in signed_in_client.get("/api/breeds").json()["breeds"])
        assert "test_guide_breed" not in admin.get("/api/admin/data").json()["classes"]
        assert admin.put(f"/api/admin/users/{worker['id']}", json={"username": "tester", "active": False}).status_code == 200
        assert signed_in_client.get("/api/auth/session").status_code == 401
        assert len(admin.get("/api/admin/data").json()["audit"]) == 6
        assert admin.post("/api/admin/password", json={"current": "incorrect", "replacement": "replacement password"}).status_code == 400
        assert admin.post("/api/admin/password", json={"current": "administrator test password", "replacement": "replacement password"}).status_code == 200
        assert admin.get("/api/admin/data").status_code == 401
        assert admin.post("/api/auth/login", json={"username": "administrator", "password": "administrator test password"}).status_code == 401
        assert admin.post("/api/auth/login", json={"username": "administrator", "password": "replacement password"}).json()["role"] == "admin"
        assert admin.post("/api/auth/logout", json={}).status_code == 204
        assert admin.get("/api/admin/data").status_code == 401
