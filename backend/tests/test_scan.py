from io import BytesIO

import pytest
from PIL import Image

def jpeg(size: int) -> bytes:
    buf = BytesIO()
    Image.new("RGB", (size,size)).save(buf, "JPEG")
    return buf.getvalue()


@pytest.mark.parametrize("files,status,code", [
    (None,400,"INVALID_FILE"),
    ({"image":("bad.jpg",b"bad","image/jpeg")},400,"INVALID_FILE"),
    ({"image":("small.jpg",jpeg(16),"image/jpeg")},422,"LOW_QUALITY"),
    ({"image":("bad.png",jpeg(128),"image/png")},400,"INVALID_FILE"),
    ({"image":("large.jpg",b"x"*(8*1024**2+1),"image/jpeg")},413,"FILE_TOO_LARGE"),
])
def test_invalid_uploads(files, status, code, signed_in_client):
    resp = signed_in_client.post("/api/predict", files=files)
    assert resp.status_code == status
    assert resp.json()["error"]["code"] == code
    assert resp.json()["error"]["request_id"]


def test_catalog(signed_in_client):
    client = signed_in_client
    breeds = client.get("/api/breeds").json()["breeds"]
    assert len(breeds) == 16 and all(b["breed_id"] != "other" for b in breeds)
    assert client.get("/api/breeds/other").status_code == 404
    assert client.get("/api/breeds/gir").json()["source"]
