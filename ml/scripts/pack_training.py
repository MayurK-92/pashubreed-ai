"""Build a private Colab archive from the frozen train and validation rows only."""
import csv
import hashlib
import json
import subprocess
from contextlib import ExitStack
from pathlib import Path
from zipfile import ZipFile

ROOT = Path("data/processed/m04")
HASHES = {
    "train": "180c72593518e4f8128832c9873612da0e4914e42b86f7c259a5eda11e635c0f",
    "val": "33ac326a4ef0edfc51965a0fba1d0f83a29ff37af9ba5e4f9c533b47929a35d3",
}


def main():
    info = {"hashes": HASHES, "commit": subprocess.check_output(
        ["git", "rev-parse", "HEAD"], text=True).strip(), "counts": {}}
    dest = ROOT / "pashubreed-m05.zip"
    tmp = dest.with_suffix(".tmp")
    with ExitStack() as stack:
        archives = {s: stack.enter_context(ZipFile(f"data/raw/{s}.zip")) for s in "AC"}
        output = stack.enter_context(ZipFile(tmp, "w"))
        for split, digest in HASHES.items():
            path = ROOT / f"{split}.csv"
            if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
                raise ValueError(f"{split}: unexpected manifest")
            with path.open(encoding="utf8", newline="") as stream:
                rows = list(csv.DictReader(stream))
            info["counts"][split] = len(rows)
            for i, row in enumerate(rows):
                source, name = row["source"], row["path"]
                if source == "OI":
                    pixels = (Path("data/raw") / name).read_bytes()
                else:
                    pixels = archives[source].read(name)
                output.writestr(f"{split}/{row['label']}/{i:05d}{Path(name).suffix.lower()}", pixels)
        output.writestr("metadata.json", json.dumps(info))
    tmp.replace(dest)
    print(info, dest.stat().st_size)


if __name__ == "__main__":
    main()
