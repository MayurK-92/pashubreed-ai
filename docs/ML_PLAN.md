# Model training and evaluation

The shipped model is ConvNeXt-Tiny with 16 breed labels and an `other` class. The backend runs the exported ONNX model on CPU; training is not needed to run the app.

## Pipeline

1. Inventory and clean the sources described in the [dataset audit](DATASETS.md). Group near-duplicates, quarantine conflicting labels, and keep synthetic images in training only.
2. Use group-aware development splits. Keep source D separate from training, calibration, threshold selection, and class selection.
3. Train using the [ConvNeXt notebook](../ml/notebooks/M05-convnext.ipynb). Choose temperature and rejection/abstention thresholds on validation data.
4. Export ONNX with the matching [label order](../backend/models/labels.json) and [model card](../backend/models/model_card.json). Check PyTorch/ONNX parity before using the export.

## Results

- [Internal evaluation](../ml/reports/internal-test.json): held-out breed accuracy, abstention, and negative-image gate results.
- [Independent evaluation](../ml/reports/independent-test.json): 2,313 retained source D images, of which 135 carried supported labels. The model answered 100 of those 135 and got 62 right; it also returned breed answers for 1,328 unsupported images.
- [ONNX parity](../ml/reports/parity.json): comparison against the PyTorch export source.

The independent test is imbalanced and web-sourced, not field validation. The EfficientNet comparison was deferred.
