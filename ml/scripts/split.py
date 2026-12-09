"""Prepare deterministic M04 manifests; never use D to select classes."""
import csv
import hashlib
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path("data/processed")


def grouped_split(rows):
    parent = {}

    def root(key):
        parent.setdefault(key, key)
        while parent[key] != key:
            parent[key] = parent[parent[key]]
            key = parent[key]
        return key

    for row in rows:
        if row["source"] == "A":
            parent[root(row["cluster"])] = root("A:" + row["upstream_cluster"])
    keep = [r for r in rows if r["status"] == "keep"]
    counts = Counter(r["label"] for r in keep if r["source"] in {"A", "C"}
                     and not r["role"].startswith("augmented"))
    eligible = {label for label, n in counts.items() if n >= 150}
    groups = defaultdict(list)
    result = defaultdict(list)
    for row in keep:
        row["group"] = root(row["cluster"])
        if row["source"] == "D":
            row["supported"] = row["label"] in eligible
            result["independent_test"].append(row)
        elif row["label"] in eligible or row["label"] == "other":
            groups[row["group"]].append(row)
    totals = Counter(r["label"] for group in groups.values() for r in group
                     if not r["role"].startswith("augmented"))
    assigned = defaultdict(Counter)
    for key in sorted(groups, key=lambda k: hashlib.sha256(k.encode()).digest()):
        group = groups[key]
        label = group[0]["label"]
        split = "train"
        real = [r for r in group if not r["role"].startswith("augmented")]
        if real:
            for candidate in ("test", "val"):
                target = round(totals[label] * 0.15)
                if label == "other" and candidate == "test":
                    target = max(100, target)
                if assigned[candidate][label] < target:
                    split = candidate
                    group = real  # Omit augmented siblings of held-out originals.
                    break
        result[split].extend(group)
        assigned[split].update(r["label"] for r in group)
    seen = set()
    for split, members in result.items():
        keys = {r["group"] for r in members}
        assert not keys & seen, split
        seen.update(keys)
        if split != "train":
            assert not any(r["role"].startswith("augmented") for r in members)
    for split in ("train", "val", "test"):
        assert set(assigned[split]) == eligible | {"other"}
    assert assigned["test"]["other"] >= 100
    return counts, eligible, result


def main():
    with (ROOT / "m03/manifest.csv").open(encoding="utf8", newline="") as stream:
        counts, eligible, result = grouped_split(list(csv.DictReader(stream)))
    directory = ROOT / "m04"
    directory.mkdir(exist_ok=True)
    for split, rows in sorted(result.items()):
        path = directory / f"{split}.csv"
        with path.open("w", newline="", encoding="utf8") as stream:
            writer = csv.DictWriter(stream, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
        print(split, len(rows), hashlib.sha256(path.read_bytes()).hexdigest())
    print("Eligible:", sorted((label, counts[label]) for label in eligible))
    print("Independent test supported:", sum(r["supported"] for r in result["independent_test"]))
    print("PASS: disjoint groups; augmentation train-only; >=100 test negatives")


if __name__ == "__main__":
    main()
