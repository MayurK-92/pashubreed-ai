# PashuBreed-AI

PashuBreed-AI is a web app that helps field workers identify supported Indian cattle and buffalo breeds from a photo.

## Features

- Take or upload a photo to see up to three likely breeds, or a **Not sure** result when the model abstains.
- Register animals, look up breed information, and export scan history as CSV.
- Administrators can manage field worker accounts and review submitted scans and registrations.
- The interface is available in English, Hindi, and Marathi.

## Tech stack

React and TypeScript for the interface, FastAPI for the API, ONNX Runtime for CPU inference, and SQLite for local storage.

## Model limitations

Predictions are suggestions, not breed certification. The model can misidentify animals, including those from unsupported breeds. See the [internal evaluation](ml/reports/internal-test.json) and [independent evaluation](ml/reports/independent-test.json). Neither establishes field accuracy.

## Run locally

See the [local setup guide](docs/LOCAL_SETUP.md).
