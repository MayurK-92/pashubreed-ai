# Tech stack

| Layer | Tools |
|---|---|
| Frontend | React, TypeScript, Vite, Tailwind CSS, Lucide icons |
| Browser storage | Dexie over IndexedDB |
| Backend | Python 3.11+, FastAPI, Uvicorn, Pydantic, Pillow |
| Server storage | SQLite by default; optional PostgreSQL via psycopg |
| Inference | ONNX Runtime on CPU |
| Training and export | PyTorch, timm, ONNX |
| Tests | Vitest and Playwright tooling on the frontend; pytest and HTTPX on the backend |

Use the [backend dependency manifest](../backend/pyproject.toml) and [frontend lockfile](../frontend/package-lock.json) for dependency details. See [local setup](LOCAL_SETUP.md) to run the app.
