"""FP32 NCHW preprocessing matching the M05 torchvision validation pipeline."""
import numpy as np
from PIL import Image, ImageOps


def preprocess(image: Image.Image) -> np.ndarray:
    image = ImageOps.exif_transpose(image).convert("RGB")
    w, h = image.size
    short = min(w, h)
    w, h = w * 256 // short, h * 256 // short
    image = image.resize((w, h), Image.Resampling.BILINEAR)
    left, top = round((w - 224) / 2), round((h - 224) / 2)
    pixels = np.asarray(image.crop((left, top, left+224, top+224)), dtype=np.float32) / 255
    mean = np.array([.485, .456, .406], dtype=np.float32)
    std = np.array([.229, .224, .225], dtype=np.float32)
    return np.ascontiguousarray(((pixels-mean)/std).transpose(2, 0, 1)[None])
