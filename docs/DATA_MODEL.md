# API and data model

This page summarizes the API and storage. See the FastAPI API reference at `/docs` on a running instance.

## 1. `POST /api/predict`
Requires sign-in. Request: `multipart/form-data`, field `image` (file). No `lang` query parameter.
Backend messages are English-only and for debugging; the frontend translates by error `code`.

**200 OK**
```json
{
  "request_id": "string",
  "status": "ok",
  "species": "cattle",
  "predictions": [
    { "breed_id": "gir",       "breed_name": "Gir",       "confidence": 0.81 },
    { "breed_id": "sahiwal",   "breed_name": "Sahiwal",   "confidence": 0.11 },
    { "breed_id": "red_sindhi","breed_name": "Red Sindhi","confidence": 0.04 }
  ],
  "model_version": "string",
  "latency_ms": 412
}
```
- `status` is `"ok"` or `"unsure"` (top-1 below threshold; predictions still returned).
- `predictions` always has exactly 3 items sorted by confidence desc (fewer only if the model has fewer than 3 classes).
- `confidence` is a number in [0,1]. Names are canonical English; the UI translates by `breed_id`.
- `species` is `"cattle"` or `"buffalo"`, derived from the top-1 breed (lookup in breeds.json), not predicted separately.
- Apply temperature-scaled softmax over all classes. If `p(other) >= gate_threshold`, return `422 NOT_BOVINE`.
  Otherwise exclude `other`, renormalize probabilities over breed classes, and return their top-3.
  Apply `unsure_threshold` to the renormalized top-1 confidence. `other` is not a breed and never enters species lookup.
- Backend reads `temperature`, `gate_threshold`, and `unsure_threshold` from `model_card.json`.

## 2. `GET /api/breeds`
Requires sign-in. Returns the visible Breed Guide catalog, which can include breeds outside the model labels. Excludes `other`.
```json
{ "breeds": [ { "breed_id": "gir", "name": "Gir", "species": "cattle",
  "origin": null, "names": { "hi": null, "mr": null }, "photo": null } ] }
```

## 3. `GET /api/breeds/{breed_id}`
```json
{
  "breed_id": "gir",
  "name": "Gir",
  "species": "cattle",
  "origin": "string or null",
  "primary_use": "string or null",
  "traits": ["string"],
  "source": "URL or citation string, or null",
  "verified": false,
  "names": { "hi": null, "mr": null },
  "photo": null
}
```
Rules: if `source` is null, `verified` must be false and the UI shows "Information not yet verified".
No numeric facts (milk yield etc.) are shown unless they have a source.
For both list and detail responses, `origin` is the nullable home tract; `names` contains nullable translated names.
`names` contains only `hi` and `mr`, each nullable, matching the confirmed Hindi and Marathi UI languages.
`photo` is `{ "url": "string", "credit": "string", "license": "string" }` or null.
A photo with an unverified license is not allowed; use null until reuse rights are verified.

`GET /api/health` → `{ "status": "ok", "model_version": "string" }`

## 4. Errors
```json
{ "error": { "code": "LOW_QUALITY", "message": "string", "request_id": "string" } }
```
| HTTP | code | When |
|---|---|---|
| 400 | `INVALID_FILE` | Missing file, wrong type, cannot decode |
| 413 | `FILE_TOO_LARGE` | Over `MAX_UPLOAD_MB` |
| 422 | `LOW_QUALITY` | Fewer than 64 pixels on either side or aspect ratio above 32:1 |
| 422 | `NOT_BOVINE` | Gate says no cattle/buffalo |
| 404 | `BREED_NOT_FOUND` | Unknown breed_id |
| 500 | `INTERNAL` | Unexpected; message is generic, never a stack trace |
The frontend maps `code` to a translated message. Backend `message` is English only and for debugging.

## 5. `data/breeds/breeds.json` (source of breed info)
Array of objects matching §3, including `photo`. Guide entries are separate from the model label order; exclude `other`. Build this file from reliable sources
(e.g. ICAR-NBAGR breed registry, DAHD publications). Every filled field needs a `source`. Unknown → `null`.

## 6. Accounts, scans, and registrations

- `/api/auth`: sign-in, session lookup, and sign-out. Unauthenticated requests to protected routes return HTTP 401.
- `PUT /api/scans/{scan_id}`: saves a preview and result for the signed-in worker.
- `GET` and `PUT /api/registrations/{scan_id}`: read or save details for a worker's scan.
- `/api/admin`: administrator-only account management, reviews, registration updates, and breed guide changes.

The server stores accounts, registrations, synchronized previews and results, and review data in SQLite or PostgreSQL. Browser IndexedDB stores account-scoped history and unfinished registration drafts. It keeps the latest 200 prunable history entries; named animals, drafts, and unsynchronized account scans are exempt. Prediction does not have an offline queue.

## 7. CSV export columns

`scan_id, timestamp_iso, status, species, top1_breed, top1_confidence, top2_breed, top2_confidence, top3_breed, top3_confidence, model_version, animal_name, registered_species, confirmed_breed`
