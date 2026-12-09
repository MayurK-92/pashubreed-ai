"""Select credited Open Images validation candidates, not certified visual negatives."""

import argparse
import csv
import hashlib
import re
from concurrent.futures import ThreadPoolExecutor
from collections.abc import Iterator
from pathlib import Path
from shutil import copyfileobj
from urllib.request import urlopen

from PIL import Image

ROOT = Path("data/raw/openimages")
LABEL_FILES = (
    "oidv7-val-annotations-human-imagelabels.csv",
    "oidv7-val-annotations-machine-imagelabels.csv",
    "validation-annotations-bbox.csv",
)


def rows(path: Path) -> Iterator[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def select(root: Path) -> None:
    # Conservative exclusions: related or ambiguous label names can also be dropped.
    pattern = re.compile(r"\b(cattle|cows?|buffalo\w*|bovine\w*|bulls?|calf|ox|oxen|bison|yak|zebu)\b", re.I)
    forbidden = {row["LabelName"] for row in rows(root / "oidv7-class-descriptions.csv")
                 if pattern.search(row["DisplayName"])}
    if not forbidden:
        raise ValueError("No bovine labels found in the class vocabulary")
    blocked = set()
    labeled = set()
    for filename in LABEL_FILES:
        for row in rows(root / filename):
            if float(row["Confidence"]) <= 0:
                continue
            if filename == LABEL_FILES[0]:
                labeled.add(row["ImageID"])
            if row["LabelName"] in forbidden:
                blocked.add(row["ImageID"])

    fields = ["ImageID", "Subset", "License", "Author", "OriginalLandingURL", "Title"]
    target = root / "other-candidates.csv"
    temporary = target.with_suffix(".tmp")
    count = 0
    with temporary.open("w", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        for row in rows(root / "validation-images-with-rotation.csv"):
            license_url = row["License"].removeprefix("https://").removeprefix("http://").rstrip("/")
            if (row["ImageID"] in labeled and row["ImageID"] not in blocked
                    and license_url == "creativecommons.org/licenses/by/2.0"
                    and row["Author"].strip() and row["OriginalLandingURL"].strip()):
                writer.writerow(row)
                count += 1
    if not count:
        raise ValueError("No eligible candidates")
    temporary.replace(target)
    print(f"Open Images: {len(forbidden)} excluded label IDs; {len(blocked)} flagged images; "
          f"{count} credited, license-filtered candidate IDs (not visually checked).")


def download_subset(root: Path, limit: int) -> None:
    candidates = sorted(rows(root / "other-candidates.csv"),
                        key=lambda row: hashlib.sha256(row["ImageID"].encode()).digest())
    folder = root / "other"
    folder.mkdir(exist_ok=True)

    def fetch(row: dict[str, str]) -> None:
        image_id = row["ImageID"]
        if not re.fullmatch("[0-9a-f]{16}", image_id):
            raise ValueError("Invalid Open Images ID")
        target = folder / f"{image_id}.jpg"
        if target.exists():
            return
        url = f"https://open-images-dataset.s3.amazonaws.com/validation/{image_id}.jpg"
        temporary = target.with_suffix(".part")
        with urlopen(url, timeout=60) as response, temporary.open("wb") as output:
            copyfileobj(response, output)
        with Image.open(temporary) as image:
            image.verify()
        temporary.replace(target)

    subset = candidates[:limit]
    with ThreadPoolExecutor(max_workers=6) as pool:
        list(pool.map(fetch, subset))
    with (root / "other-credits.csv").open("w", encoding="utf-8", newline="") as output:
        writer = csv.DictWriter(output, fieldnames=list(subset[0]))
        writer.writeheader()
        writer.writerows(subset)
    print(f"Downloaded subset: {len(subset)} candidates with attribution; review before splitting.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--download-count", type=int, default=0)
    parser.add_argument("--fetch-metadata", action="store_true")
    args = parser.parse_args()
    ROOT.mkdir(parents=True, exist_ok=True)
    if args.fetch_metadata:
        metadata = [
            "v7/oidv7-class-descriptions.csv",
            "2018_04/validation/validation-images-with-rotation.csv",
            "v7/" + LABEL_FILES[0], "v7/" + LABEL_FILES[1], "v5/" + LABEL_FILES[2],
        ]
        for path in metadata:
            target = ROOT / Path(path).name
            url = "https://storage.googleapis.com/openimages/" + path
            with urlopen(url, timeout=120) as response, target.with_suffix(".part").open("wb") as output:
                copyfileobj(response, output)
            target.with_suffix(".part").replace(target)
    select(ROOT)
    if args.download_count > 0:
        download_subset(ROOT, args.download_count)
