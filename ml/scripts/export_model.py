"""Export locally and publish the ONNX file only after end-to-end FP32 parity."""
import json
import sys
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import onnxruntime as ort
import timm
import torch
from PIL import Image

from evaluate_baseline import MODEL, REPORT, RUN, manifest, tensors

sys.path.insert(0, str(Path("backend").resolve()))
from app.preprocess import preprocess  # noqa: E402


def main():
    torch.set_num_threads(4)
    with torch.serialization.safe_globals([torch.torch_version.TorchVersion]):
        ck = torch.load(RUN/"best.pt", weights_only=True, map_location="cpu")
    meta = ck["metadata"]
    model = timm.create_model(meta["model"], pretrained=False, num_classes=len(meta["labels"])).eval()
    model.load_state_dict(ck["state_dict"])
    rows = manifest("val",meta["hashes"]["val"])[::72][:20]
    temporary = MODEL/"model.pending.onnx"
    worst = 0.
    with torch.inference_mode():
        torch.onnx.export(model, torch.zeros(1,3,224,224), str(temporary), dynamo=False,
                          opset_version=17,input_names=["image"], output_names=["logits"])
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 4
        session = ort.InferenceSession(str(temporary),opts,providers=["CPUExecutionProvider"])
        for r, tensor in zip(rows,tensors(rows),strict=True):
            if r["source"] == "OI":
                with Image.open(Path("data/raw")/r["path"]) as im:
                    x = preprocess(im)
            else:
                with ZipFile(f"data/raw/{r['source']}.zip") as z, z.open(r["path"]) as stream, Image.open(stream) as im:
                    x = preprocess(im)
            expected = model(tensor[None]).numpy()
            actual = session.run(None,{"image":x})[0]
            assert expected.argmax() == actual.argmax()
            worst = max(worst,float(np.max(np.abs(expected-actual))))
        assert len(rows)==20 and worst<=1e-3, worst
        del session
    temporary.replace(MODEL/"model.onnx")
    result = dict(images=len(rows),matching_top1=len(rows),max_absolute_logit_difference=worst)
    (REPORT/"parity.json").write_text(json.dumps(result,indent=2))
    print(result)


if __name__ == "__main__":
    main()
