# Datasets

This document records the source audit and cleaning protocol. Archive counts are historical inventory counts, not final split sizes. Retained source D images were used only for the [independent evaluation](../ml/reports/independent-test.json). Raw datasets are not needed to run the app.

## Audit results (M01 and M03)
### M01 — approved source roles (2026-12-06)

This release uses A/C/D only for breeds, a separate negative source, and D as the independent test evaluated once at the end. The negative test set still requires ≥100 images.

| Kaggle metadata record | Version | Publisher license field | Owner decision and restrictions |
|---|---:|---|---|
| [A: vedant0dusane](https://api.kaggle.com/v1/datasets/view/vedant0dusane/cattle-breed-classification-dataset) | 1 | Attribution 4.0 International (CC BY 4.0) | Publisher lists 15 breeds and 11 upstream sources. Retain attribution and check upstream provenance before including images. |
| [C: atharvadarpude](https://api.kaggle.com/v1/datasets/view/atharvadarpude/indian-buffalo-dataset) | 1 | CC0: Public Domain | Description restricts use to research and education. Approved for buffalo training in this personal, non-commercial educational project. Credit the publisher on About; do not redistribute raw images or use them as public UI assets. |
| [D: lukex9442](https://api.kaggle.com/v1/datasets/view/lukex9442/indian-bovine-breeds) | 5 | CC0: Public Domain | Google Images provenance. Independent test source only; never train, tune, calibrate, or select classes on D. After grouping near-duplicates, exclude D clusters overlapping A/C and duplicates within D. Report remaining supported/unsupported coverage separately. |

Approved negative source: [Open Images V7](https://storage.googleapis.com/openimages/web/download_v7.html), [license terms](https://storage.googleapis.com/openimages/web/factsfigures_v7.html#licenses). Annotations CC BY 4.0. Filter individual image metadata for CC BY 2.0, author and original landing page. Exclude IDs with positive cattle/cow/buffalo or related labels across human, machine and box annotations. Lack of a label is not proof of absence; review selected candidates and keep train, validation and ≥100 test negatives disjoint.

Local archive inventories count image-like entries, not clean, independent or correctly labeled animals. Pixel dimensions come from image headers, not a full decode. Keep the per-image inventories in ignored local storage. No additional team collection is required.

### Measured inventory

Source | Image entries | Breed folders | Width × height ranges (px)
---|---:|---:|---
A | 14,443 | 15 | 50–6000 × 50–5713
C | 2,785 | 17 | 50–4032 × 46–3024
D (test only) | 5,948 | 41 | 125–6016 × 83–5713

- **A** (14443): ayrshire 631, brown-swiss 611, gir 993, holstein-friesian 1085, jaffarabadi 606, jersey 768, kankrej 600, nagori 608, nili-ravi 610, rathi 853, red-sindhi 926, sahiwal 3300, tharparkar 1428, umblachery 618, vechur 806
- **C** (2785): banni 127, bargur 122, bhadwari 148, Chhattisgarhi 131, chilika 144, gojri 177, Jaffarabadi 357, kalahandi 67, luit 129, marathwada 172, mehsana 68, murrah 326, nagpuri 156, nili-ravi 189, pandharpuri 141, surti 170, toda 161
- **D** (5948): Alambadi 99, Amritmahal 94, Ayrshire 234, Banni 109, Bargur 94, Bhadawari 86, Brown_Swiss 225, Dangi 82, Deoni 99, Gir 372, Guernsey 119, Hallikar 186, Hariana 129, Holstein_Friesian 328, Jaffrabadi 102, Jersey 203, Kangayam 91, Kankrej 179, Kasargod 95, Kenkatha 55, Kherigarh 36, Khillari 113, Krishna_Valley 136, Malnad_gidda 107, Mehsana 95, Murrah 173, Nagori 89, Nagpuri 187, Nili_Ravi 89, Nimari 84, Ongole 191, Pulikulam 125, Rathi 149, Red_Dane 167, Red_Sindhi 166, Sahiwal 439, Surti 64, Tharparkar 217, Toda 124, Umblachery 76, Vechur 140

A's central train/val/test directories contain 11,531 / 1,460 / 1,452 image entries. Excluded 11,532 additional image-like entries under clients/ to avoid double-counting. All counted entries had readable headers. These are not post-cleaning counts. D overlap removal is pending M03.

Open Images: 42 excluded label IDs, 520 flagged images, 40,902 credited license-filtered candidate IDs. Downloaded 500 candidate JPEGs; matched all IDs to credit records. Visual review and disjoint splits are pending. Do not present these as 500 verified negatives.

Reproduce from the project root: `python ml/scripts/inventory.py A C D --download` and `python ml/scripts/negative_candidates.py --fetch-metadata --download-count 500`. Raw files and per-image records remain ignored by Git.

### M03 local cleaning protocol

Run `python ml/scripts/clean.py` from the repository root. The manifest is non-destructive: retain raw inputs locally and select rows by status. For this data pass, exclude GIFs, failed full decodes, and images below 64 pixels on either side (not the future API upload threshold). Use 64-bit pHash with Hamming distance ≤4 and transitive groups across all sources. Quarantine conflicting development labels. Keep D out of development decisions; discard D matches to development clusters and deduplicate D internally. Unresolved D labels are ineligible. Preserve original A augmentation roles and cluster keys for train-only handling at split time.

Review sheets contain deterministic samples of up to 10 retained candidates per development label, including the negative class. Tile numbers map back to source paths in the local review index. These are private review assets, not UI photos. Approval and final class selection are separate checkpoints.
