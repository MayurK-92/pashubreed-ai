"""Integration checks when local M09 artifacts are present (not git-tracked)."""
import csv
import tempfile
from zipfile import ZipFile

import pytest

from app.inference import ROOT


@pytest.mark.skipif(
    not all((ROOT / path).is_file() for path in (
        "backend/models/model.onnx",
        "data/raw/A.zip",
        "data/processed/m04/val.csv",
    )),
    reason="requires the local ONNX model, source archive, and validation manifest",
)
def test_real_uploads_stay_in_memory(monkeypatch, signed_in_client):
    def forbid_disk(*args, **kwargs):
        pytest.fail("Upload unexpectedly spooled to disk")

    monkeypatch.setattr(tempfile, "TemporaryFile", forbid_disk)
    client = signed_in_client
    with client, ZipFile(ROOT/"data/raw/A.zip") as archive:
        with (ROOT/"data/processed/m04/val.csv").open(encoding="utf8",newline="") as f:
            rows = [r for r in csv.DictReader(f) if r["source"]=="A" and r["path"].lower().endswith(".jpg")]
        seen = 0
        for row in rows[::max(1,len(rows)//5)][:5]:
            result = client.post("/api/predict", files={"image":("cow.jpg",archive.read(row["path"]),"image/jpeg")})
            assert result.status_code == 200
            data = result.json()
            assert data["model_version"] == client.get("/api/health").json()["model_version"]
            assert data["species"] in {"cattle","buffalo"} and data["status"] in {"unsure","ok"}
            assert len(data["predictions"]) == 3
            assert all(p["breed_id"] != "other" for p in data["predictions"])
            seen += 1
        assert seen == 5
        print("Real ONNX endpoint: 5/5 validation uploads returned breed top-3 without disk spooling.")
