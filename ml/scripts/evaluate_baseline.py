"""Evaluate the frozen internal split. No D archive or independent-test input."""
import csv
import hashlib
import json
from collections import Counter
from contextlib import ExitStack
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import timm
import torch
from PIL import Image, ImageOps
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from torchvision import transforms as T

RUN = Path("ml/pashubreed-results")
REPORT = Path("ml/reports")
MODEL = Path("backend/models")
SPLITS = Path("data/processed/m04")
TEST_HASH = "cdcb4c641c33edf8e67eaf4fedef391df0642c55c0cf79d307933a144ad6d59c"
transform = T.Compose([T.Resize(256), T.CenterCrop(224), T.ToTensor(),
                       T.Normalize((.485, .456, .406), (.229, .224, .225))])


def dump(path, data):
    path.write_text(json.dumps(data, indent=2, allow_nan=False), encoding="utf8")


def manifest(split, digest):
    path = SPLITS / f"{split}.csv"
    assert hashlib.sha256(path.read_bytes()).hexdigest() == digest
    with path.open(encoding="utf8", newline="") as stream:
        return list(csv.DictReader(stream))


def tensors(rows):
    with ExitStack() as stack:
        archives = {s: stack.enter_context(ZipFile(f"data/raw/{s}.zip")) for s in "AC"}
        for r in rows:
            src, path = r["source"], r["path"]
            stream = (Path("data/raw") / path).open("rb") if src == "OI" else archives[src].open(path)
            with stream, Image.open(stream) as image:
                yield transform(ImageOps.exif_transpose(image).convert("RGB"))


def reliability(p, y):
    conf, pred = p.max(1)
    bins = (conf*10).long().clamp(max=9)
    return sum(float(mask.float().mean() * (conf[mask].mean() -
               (pred[mask] == y[mask]).float().mean()).abs())
               for i in range(10) if (mask := bins == i).any())


def tune(z, y, other):
    # Fit on validation only; identity is a candidate.
    temperatures = np.geomspace(.25, 4., 201)
    temp = float(min(temperatures, key=lambda t: torch.nn.functional.cross_entropy(z/t, y).item()))
    p = (z/temp).softmax(1)
    bovine = y != other
    # Minimize false accepts subject to the validation false-reject budget.
    gate = min((t for t in sorted(set(p[:, other].tolist()) | {1.})
                if (p[bovine, other] >= t).float().mean() <= .03),
               key=lambda t: ((p[~bovine, other] < t).sum().item(),
                              (p[bovine, other] >= t).sum().item(), t))
    breed_p = z.clone()
    breed_p[:, other] = -torch.inf
    conf, pred = (breed_p/temp).softmax(1).max(1)
    ok = bovine & (p[:, other] < gate)
    # Maximize validation coverage at >=95% selective accuracy if attainable.
    thresholds = sorted(set(conf[ok].tolist()) | {0.})
    unsure = next((t for t in thresholds if (pred[ok & (conf >= t)] ==
                  y[ok & (conf >= t)]).float().mean() >= .95), 0.)
    return temp, gate, unsure


def main():
    torch.set_num_threads(4)
    meta = json.loads((RUN/'run.json').read_text())
    labels = meta['labels']
    other = labels.index('other')
    with torch.serialization.safe_globals([torch.torch_version.TorchVersion]):
        ck = torch.load(RUN/'best.pt', weights_only=True, map_location='cpu')
    assert ck['metadata'] == meta
    model = timm.create_model(meta['model'], pretrained=False, num_classes=len(labels)).eval()
    model.load_state_dict(ck['state_dict'], strict=True)
    v = torch.load(RUN/'validation.pt', weights_only=True, map_location='cpu')
    val, vy = v['logits'], v['targets']
    vrows = sorted(manifest('val', meta['hashes']['val']), key=lambda r: r['label'])
    assert vy.tolist() == [labels.index(r['label']) for r in vrows]
    history = json.loads((RUN/'history.json').read_text())
    assert ck['epoch'] == max(history, key=lambda r: r['val_macro_f1'])['epoch']
    assert abs(f1_score(vy, val.argmax(1), average='macro') - history[ck['epoch']-1]['val_macro_f1']) < 1e-6
    temp, gate, unsure = tune(val, vy, other)
    rows = manifest('test', TEST_HASH)
    y = torch.tensor([labels.index(r['label']) for r in rows])
    with torch.inference_mode():
        batch = []
        logits = []
        for i, x in enumerate(tensors(rows), 1):
            batch.append(x)
            if len(batch) == 8 or i == len(rows):
                logits.append(model(torch.stack(batch)))
                batch.clear()
        z = torch.cat(logits)
    pred = z.argmax(1)
    p = (z/temp).softmax(1)
    reject = p[:, other] >= gate
    bov = y != other
    breed = z.clone()
    breed[:, other] = -torch.inf
    conf, top = (breed/temp).softmax(1).max(1)
    answered = bov & ~reject & (conf >= unsure)
    pairs = Counter((labels[a], labels[b]) for a,b in zip(y.tolist(), pred.tolist()) if a != b)
    metrics = dict(epoch=ck['epoch'], internal_test_hash=TEST_HASH, n=len(rows),
                   bovine=int(bov.sum()), negatives=int((~bov).sum()),
                   breed_top1=float((top[bov]==y[bov]).float().mean()),
                   breed_top3=float((breed[bov].topk(3).indices==y[bov,None]).any(1).float().mean()),
                   all_class_report=classification_report(y,pred,target_names=labels,output_dict=True,zero_division=0),
                   confusion_labels=labels, confusion=confusion_matrix(y,pred).tolist(),
                   confused_pairs=pairs.most_common(10), ece_before=reliability(z.softmax(1),y),
                   ece_after=reliability(p,y), false_accept=float((~reject[~bov]).float().mean()),
                   false_reject=float(reject[bov].float().mean()), answered=int(answered.sum()),
                   bovine_coverage=float(answered.sum()/bov.sum()),
                   accuracy_when_answered=float((top[answered]==y[answered]).float().mean()))
    card = dict(data_manifest_hash=meta['hashes']['train'],metrics=metrics,date=__import__('datetime').date.today().isoformat(),
                temperature=temp,gate_threshold=gate,unsure_threshold=unsure,model_version="convnext-m05-epoch8")
    dump(REPORT/'internal-test.json',metrics)
    dump(MODEL/'model_card.json',card)
    dump(MODEL/'labels.json',labels)
    from PIL import ImageDraw
    chart = Image.new("RGB",(880,780),"white")
    draw = ImageDraw.Draw(chart)
    draw.text((10,5),"Internal test: true label (rows) vs predicted index (columns)",fill="black")
    for i,label in enumerate(labels):
        draw.text((4,62+i*40),f"{i}: {label}",fill="black")
        draw.text((156+i*41,35),str(i),fill="black")
        for j,count in enumerate(metrics['confusion'][i]):
            x0,y0=150+j*41,52+i*40
            shade=round(235-150*count/max(metrics['confusion'][i]))
            draw.rectangle((x0,y0,x0+39,y0+38),fill=(shade, min(shade+16,255),shade))
            draw.text((x0+5,y0+10),str(count),fill="black")
    chart.save(REPORT/'internal-confusion.png')
    print({k:v for k,v in metrics.items() if not isinstance(v,(list,dict))},flush=True)


if __name__ == '__main__':
    main()
