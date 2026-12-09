import json
import os
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image

from app.preprocess import preprocess

ROOT = Path(__file__).resolve().parents[2]
BREEDS = {b["breed_id"]: b for b in json.loads((ROOT/"data/breeds/breeds.json").read_text(encoding="utf8"))}


class Inference:
    def __init__(self) -> None:
        def path(key: str, name: str) -> Path:
            return ROOT / os.environ.get(key, f"backend/models/{name}")
        self.labels = json.loads(path("LABELS_PATH", "labels.json").read_text())
        self.card = json.loads(path("MODEL_CARD_PATH", "model_card.json").read_text())
        if set(self.labels) != set(BREEDS) | {"other"}:
            raise ValueError("Labels do not match breed records")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 4
        self.session = ort.InferenceSession(str(path("MODEL_PATH", "model.onnx")), options,
                                            providers=["CPUExecutionProvider"])

    def predict(self, image: Image.Image) -> dict | None:
        logits = self.session.run(None, {"image": preprocess(image)})[0][0].astype(float)
        logits /= self.card["temperature"]
        probs = np.exp(logits - logits.max())
        probs /= probs.sum()
        other = self.labels.index("other")
        if probs[other] >= self.card["gate_threshold"]:
            return None
        probs[other] = 0
        probs /= probs.sum()
        predictions = []
        for i in np.argsort(-probs)[:3]:
            breed = BREEDS[self.labels[i]]
            predictions.append(dict(breed_id=self.labels[i], breed_name=breed["name"], confidence=float(probs[i])))
        first = predictions[0]
        return dict(status="unsure" if first["confidence"] < self.card["unsure_threshold"] else "ok",
                    species=BREEDS[first["breed_id"]]["species"], predictions=predictions,
                    model_version=self.card["model_version"])
