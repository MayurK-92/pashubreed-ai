from fastapi.testclient import TestClient

from app.main import app


def test_health_without_model_artifacts(monkeypatch) -> None:
    monkeypatch.setattr(app.state, "model", None, raising=False)
    response = TestClient(app).get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "model_version": "not-loaded"}
