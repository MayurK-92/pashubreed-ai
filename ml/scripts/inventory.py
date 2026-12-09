"""Inventory pinned source archives without extracting or redistributing their images."""

import argparse
import csv
from collections import Counter
from pathlib import Path, PurePosixPath
from shutil import copyfileobj
from urllib.request import urlopen
from zipfile import ZipFile

from PIL import Image

SOURCES = {
    "A": ("vedant0dusane/cattle-breed-classification-dataset", 1, "development"),
    "C": ("atharvadarpude/indian-buffalo-dataset", 1, "educational-development"),
    "D": ("lukex9442/indian-bovine-breeds", 5, "independent-test-only"),
}
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".gif", ".tif", ".tiff"}


def inventory(source: str, root: Path, download: bool) -> None:
    slug, version, role = SOURCES[source]
    archive = root / f"{source}.zip"
    if download and not archive.exists():
        url = f"https://api.kaggle.com/v1/datasets/download/{slug}?datasetVersionNumber={version}"
        partial = archive.with_suffix(".download")
        with urlopen(url, timeout=120) as response, partial.open("wb") as output:
            copyfileobj(response, output)
        with ZipFile(partial):
            pass  # Validate the central directory before publishing the archive.
        partial.replace(archive)

    counts: Counter[str] = Counter()
    errors = 0
    manifest = root / f"{source}-inventory.csv"
    temporary = manifest.with_suffix(".tmp")
    with ZipFile(archive) as dataset, temporary.open("w", newline="", encoding="utf-8") as output:
        writer = csv.writer(output)
        writer.writerow(["source", "version", "role", "path", "folder_label", "bytes",
                         "width", "height", "header_error"])
        for entry in dataset.infolist():
            path = PurePosixPath(entry.filename)
            if path.suffix.lower() not in IMAGE_SUFFIXES:
                continue
            # A also packages federated client views and a diagram under clients/.
            if source == "A" and path.parts[:2] == ("master_dataset", "clients"):
                continue
            error = ""
            width = height = None
            try:
                with dataset.open(entry) as raw, Image.open(raw) as image:
                    width, height = image.size
            except (OSError, ValueError, Image.DecompressionBombError) as exc:
                errors += 1
                error = type(exc).__name__
            counts[path.parent.name] += 1
            writer.writerow([source, version, role, str(path), path.parent.name,
                             entry.file_size, width, height, error])
    if not counts:
        raise ValueError(f"No image entries in {archive}")
    temporary.replace(manifest)
    print(f"{source}: {sum(counts.values())} image entries; {len(counts)} folder labels; "
          f"{errors} unreadable headers; role={role}")
    print(dict(sorted(counts.items())))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sources", choices=list(SOURCES), nargs="+")
    parser.add_argument("--download", action="store_true")
    parser.add_argument("--root", type=Path, default=Path("data/raw"))
    args = parser.parse_args()
    args.root.mkdir(parents=True, exist_ok=True)
    for source in args.sources:
        inventory(source, args.root, args.download)
