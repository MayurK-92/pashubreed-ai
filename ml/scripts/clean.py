"""M03: clean by manifest; never modify source archives or expose test photos."""
import csv
import io
import random
from collections import Counter, defaultdict
from contextlib import ExitStack
from pathlib import Path, PureWindowsPath
from zipfile import ZipFile

import imagehash
from PIL import Image, ImageDraw, ImageOps

RAW = Path("data/raw")
OUT = Path("data/processed/m03")


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)


def write_csv(path, rows):
    with path.open("w", encoding="utf8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def clusters(hashes):
    """Exact search for 64-bit hashes within distance 4 via five disjoint bands."""
    parent = list(range(len(hashes)))
    buckets = defaultdict(list)

    def root(i):
        while i != parent[i]:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i, value in enumerate(hashes):
        if value is None:
            continue
        for start in range(0, 64, 13):
            key = (start, (value >> start) & 8191)
            for j in buckets[key]:
                if (value ^ hashes[j]).bit_count() <= 4:
                    parent[root(i)] = root(j)
            buckets[key].append(i)
    return [root(i) for i in range(len(parent))]


def clean():
    OUT.mkdir(parents=True, exist_ok=True)
    sheets = OUT / "review"
    sheets.mkdir(exist_ok=True)
    labels = {alias: r["id"] if r["species"] != "unmapped" else "unmapped"
              for r in read_csv(Path("data/breeds/canonical_breeds.csv"))
              for alias in r["aliases"].split(";")}
    rows, hashes = [], []
    with ExitStack() as stack:
        archives = {s: stack.enter_context(ZipFile(RAW / f"{s}.zip")) for s in "ACD"}
        with archives["A"].open("master_dataset/split_manifest.csv") as stream:
            upstream = {tuple(PureWindowsPath(r["path"]).parts[-3:]): r
                        for r in csv.DictReader(io.TextIOWrapper(stream))}

        def open_photo(s, path):
            return archives[s].open(path) if s in archives else (RAW / path).open("rb")

        for s in ("A", "C", "D", "OI"):
            inputs = ((r["path"], labels[s + ":" + r["folder_label"]])
                      for r in read_csv(RAW / f"{s}-inventory.csv")) if s != "OI" else (
                          (f"openimages/other/{r['ImageID']}.jpg", "other")
                          for r in read_csv(RAW / "openimages/other-credits.csv"))
            for path, label in inputs:
                meta = upstream[Path(path).parts[-3:]] if s == "A" else {}
                status, h = "keep", None
                try:
                    with open_photo(s, path) as stream, Image.open(stream) as im:
                        im.load()
                        if im.format == "GIF":
                            status = "gif"
                        elif min(im.size) < 64:
                            status = "tiny"
                        else:
                            h = int(str(imagehash.phash(ImageOps.exif_transpose(im))), 16)
                except (OSError, ValueError, Image.DecompressionBombError):
                    status = "corrupt"
                rows.append(dict(source=s, path=path, label=label, role=meta.get("role", ""),
                                 upstream_cluster=meta.get("cluster_key", ""), cluster="", status=status))
                hashes.append(h)
        groups = defaultdict(list)
        for i, group in enumerate(clusters(hashes)):
            rows[i]["cluster"] = group
            if rows[i]["status"] == "keep":
                groups[group].append(rows[i])
        for members in groups.values():
            dev = [r for r in members if r["source"] != "D"]
            test = [r for r in members if r["source"] == "D"]
            if dev:
                for r in test:
                    r["status"] = "test_overlap"
            eligible = dev or test
            collision = len({r["label"] for r in eligible}) > 1
            for index, r in enumerate(sorted(eligible, key=lambda r: (r["role"].startswith("augmented"), r["path"]))):
                if collision:
                    r["status"] = "label_collision"
                elif r["label"] == "unmapped":
                    r["status"] = "unmapped"
                elif index:
                    r["status"] = "duplicate"
        write_csv(OUT / "manifest.csv", rows)
        by_label = defaultdict(list)
        for r in rows:
            if r["source"] != "D" and r["status"] == "keep":
                by_label[r["label"]].append(r)
        review = []
        for label, candidates in sorted(by_label.items()):
            sheet = Image.new("RGB", (1000, 360), "white")
            draw = ImageDraw.Draw(sheet)
            for i, r in enumerate(random.Random("M03:" + label).sample(candidates, min(10, len(candidates)))):
                with open_photo(r["source"], r["path"]) as stream, Image.open(stream) as im:
                    tile = ImageOps.exif_transpose(im).convert("RGB")
                    tile.thumbnail((196, 148))
                    x, y = (i % 5) * 200, (i // 5) * 180
                    sheet.paste(tile, (x, y))
                    draw.text((x, y+150), f"{i+1}: {label} ({r['source']})", fill="black")
                review.append(dict(sheet=label, tile=i+1, source=r["source"], path=r["path"]))
            sheet.save(sheets / f"{label}.jpg")
        write_csv(OUT / "review-index.csv", review)
    for s in ("A", "C", "D", "OI"):
        print(s, dict(Counter(r["status"] for r in rows if r["source"] == s)))
    print(f"Contact sheets: {len(by_label)}; indexed tiles: {len(review)}")


if __name__ == "__main__":
    clean()
