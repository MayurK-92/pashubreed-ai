import csv
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

from inventory import inventory
from negative_candidates import LABEL_FILES, select


def test_test_source_and_bad_header(tmp_path: Path) -> None:
    photo = BytesIO()
    Image.new("RGB", (20, 15)).save(photo, format="JPEG")
    with ZipFile(tmp_path / "D.zip", "w") as archive:
        archive.writestr("breed/test.jpg", photo.getvalue())
        archive.writestr("breed/broken.png", b"broken")
        archive.writestr("breed/index.ini", b"ignore")
    inventory("D", tmp_path, False)
    with (tmp_path / "D-inventory.csv").open() as stream:
        good, bad = csv.DictReader(stream)
    assert good["role"] == bad["role"] == "independent-test-only"
    assert (good["width"], good["height"]) == ("20", "15")
    assert bad["header_error"] and not bad["width"]


def test_negative_filters_apply_to_whole_image(tmp_path: Path) -> None:
    (tmp_path / "oidv7-class-descriptions.csv").write_text(
        "LabelName,DisplayName\nc,Cat\nb,Water buffalo\n"
    )
    for name in LABEL_FILES:
        records = "ok,c,1\nmixed,c,1\nunlicensed,c,1" if name == LABEL_FILES[0] else "mixed,b,1"
        (tmp_path / name).write_text("ImageID,LabelName,Confidence\n" + records + "\n")
    license_url = "https://creativecommons.org/licenses/by/2.0/"
    (tmp_path / "validation-images-with-rotation.csv").write_text(
        "ImageID,License,Author,OriginalLandingURL\n"
        f"ok,{license_url},a,url\nmixed,{license_url},a,url\nunlicensed,,a,url\n"
    )
    select(tmp_path)
    with (tmp_path / "other-candidates.csv").open() as stream:
        assert [row["ImageID"] for row in csv.DictReader(stream)] == ["ok"]
