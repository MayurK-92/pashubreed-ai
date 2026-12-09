# Architecture

The React frontend serves field workers and administrators. FastAPI serves the built frontend and the API on the same origin. ONNX Runtime runs breed inference on the server CPU.

## Data flow

1. A worker signs in, captures or uploads a photo, and submits it for prediction. The API validates and processes the image in memory.
2. The model rejects some non-bovine inputs or returns ranked breeds and confidence scores. The app shows **Not sure** when the leading score is below the configured threshold.
3. Scan history is saved in account-scoped IndexedDB. A separate authenticated request synchronizes previews and results for administrator review. Pending synchronization is not offline prediction.
4. Completed registrations are saved on the server; unfinished drafts stay in the browser. SQLite is the default server database; PostgreSQL can be selected with `DATABASE_URL`.

## Repository layout

| Area | Contents |
|---|---|
| [Frontend](../frontend/) | Worker and administrator screens, API clients, translations, browser history |
| [Backend](../backend/) | API, authentication, storage, and inference |
| [Breed metadata](../data/breeds/) | Canonical breed names and sourced guide entries |
| [ML](../ml/) | Dataset preparation, training, export, and evaluation |

See [API and data model](DATA_MODEL.md) for endpoint and storage details.
