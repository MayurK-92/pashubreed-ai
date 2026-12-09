# Contributing

Follow the [local setup guide](docs/LOCAL_SETUP.md) to build the app and try a scan before making changes. Keep pull requests focused and describe what you verified, including checks you could not run.

## Checks

- Frontend: run `npm --prefix frontend test` and `npm --prefix frontend run build` from the repository root.
- Backend: install the `dev` dependencies listed in [pyproject.toml](backend/pyproject.toml) into the same virtual environment, then run `python -m pytest` from the `backend` directory with that environment active. The real-inference tests use local model and validation artifacts; see [test_real_inference.py](backend/tests/test_real_inference.py) for the prerequisites.

## Data and model changes

- Cite sources for changes to [breed metadata](data/breeds/breeds.json). Leave unknown facts unset rather than guessing, and verify photo reuse rights and attribution.
- Keep held-out examples out of training and tuning. Record which split and model produced each result, and report class-level performance and known failure cases. See the [ML plan](docs/ML_PLAN.md).
- Do not commit credentials, local databases, raw datasets, or model binaries.
