# Product scope

PashuBreed-AI helps field workers use photos to suggest cattle and buffalo breeds and record animals. It is a portfolio project, not an official registry or a substitute for expert breed certification.

## Current workflows

- **Field workers:** Sign in, capture or upload a photo, review up to three likely breeds, register an animal, browse the breed guide, and export scan history.
- **Administrators:** Manage worker accounts and review synchronized scans and registrations.
- **Languages:** English, Hindi, and Marathi.

## Boundaries

Prediction requires a connection. Offline prediction, PWA installation, native mobile apps, live video inference, official registry integration, and health or individual-animal identification are outside the current scope.

The model covers only its trained labels. Usage analytics measure activity, not accuracy. See the [internal](../ml/reports/internal-test.json) and [independent](../ml/reports/independent-test.json) evaluations for measured performance; neither establishes field accuracy.
