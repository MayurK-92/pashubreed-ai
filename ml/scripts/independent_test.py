"""One final evaluation of D. Resume interrupted inference without rescoring saved rows."""
import csv
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image
from sklearn.metrics import classification_report, confusion_matrix

sys.path.insert(0, str(Path("backend").resolve()))
from app.inference import Inference  # noqa: E402
from app.preprocess import preprocess  # noqa: E402


def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def main():
    report = Path("ml/reports/independent-test.json")
    if report.exists():
        raise SystemExit("H01 already recorded; do not re-evaluate D.")
    manifest = Path("data/processed/m04/independent_test.csv")
    assert digest(manifest) == "f6c4625e76f22e9706f4a5e63ea2805238706eb0df6615334c478fcb93172934"
    with manifest.open(encoding="utf8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    model = Inference()
    labels = model.labels
    other = labels.index("other")
    identity = {name:digest("backend/models/"+name) for name in ["model.onnx","labels.json","model_card.json"]}
    cache = Path("data/processed/h01") / identity["model.onnx"]
    cache.mkdir(parents=True,exist_ok=True)
    scores = []
    with ZipFile("data/raw/D.zip") as archive:
        for i, row in enumerate(rows):
            assert row["source"] == "D"
            path = cache / f"{i}.npy"
            if not path.exists():
                with archive.open(row["path"]) as source, Image.open(source) as img:
                    z = model.session.run(None, {"image":preprocess(img)})[0][0]
                tmp = cache/"row.tmp"
                with tmp.open("wb") as output:
                    np.save(output,z)
                tmp.replace(path)
            scores.append(np.load(path,allow_pickle=False))
    z = np.array(scores,dtype=float)/model.card["temperature"]
    exp = np.exp(z-z.max(1,keepdims=True))
    p = exp/exp.sum(1,keepdims=True)
    rejected = p[:,other]>=model.card["gate_threshold"]
    p[:,other]=0
    p/=p.sum(1,keepdims=True)
    ranking=np.argsort(-p,axis=1)
    y=np.array([labels.index(r["label"]) if r["label"] in labels else -1 for r in rows])
    known=y>=0
    answered=~rejected & (p.max(1)>=model.card["unsure_threshold"])
    top=ranking[:,0]
    ids=sorted(set(y[known])|set(top[known]))
    pairs=Counter((labels[a],labels[b]) for a,b in zip(y[known],top[known]) if a!=b)
    result=dict(source="D",manifest_sha256=digest(manifest),artifact_sha256=identity,
                total=len(rows),supported=int(known.sum()),unsupported=int((~known).sum()),
                supported_top1=float((top[known]==y[known]).mean()),
                supported_top3=float((ranking[known,:3]==y[known,None]).any(1).mean()),
                supported_answered=int((known & answered).sum()),
                supported_answered_correct=int((known & answered & (top==y)).sum()),
                unsupported_answered=int((~known & answered).sum()),
                all_bovine_gate_rejected=int(rejected.sum()),confused_pairs=pairs.most_common(10),
                per_class=classification_report(y[known],top[known],labels=ids,target_names=[labels[i] for i in ids],
                                                output_dict=True,zero_division=0),
                confusion_labels=[labels[i] for i in ids],confusion=confusion_matrix(y[known],top[known],labels=ids).tolist())
    report.write_text(json.dumps(result,indent=2),encoding="utf8")
    print({k:v for k,v in result.items() if isinstance(v,(int,float))})


if __name__ == "__main__":
    main()
