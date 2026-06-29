# Cloud Run Deployment Guide

This guide deploys CivicPulse AI as a production Next.js app on Google Cloud Run.

The app uses:

- Google Gemini API for AI analysis and repair verification
- Firebase Firestore for civic issue data
- Leaflet and OpenStreetMap for maps
- Compressed image data URLs in Firestore for the MVP flow

Firebase Storage is not required for the current MVP flow. Google Maps API is not required because the app uses Leaflet with OpenStreetMap tiles.

## Prerequisites

1. A Google Cloud project with billing enabled.
2. Google Cloud CLI installed and authenticated.
3. Artifact Registry and Cloud Run APIs enabled.
4. Gemini API key.
5. Firebase project configuration for Firestore.

## Required Environment Variables

Do not commit real secret values to the repository.

```env
GEMINI_API_KEY=
GEMINI_TEXT_MODEL=gemini-2.5-flash
GEMINI_VISION_MODEL=gemini-2.5-flash

NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
```

Notes:

- `GEMINI_API_KEY` is server-side only and must be configured as a Cloud Run environment variable or secret.
- `NEXT_PUBLIC_FIREBASE_*` values are Firebase client config values used by the browser.
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET` can be provided if it exists in your Firebase config, but Firebase Storage is not required by the MVP report flow.
- `GEMINI_TEXT_MODEL` and `GEMINI_VISION_MODEL` default to `gemini-2.5-flash` if omitted.

## Local Build Check

Run this before building the container:

```bash
npm run build
```

## Build Docker Image

Set your project and region:

```bash
gcloud config set project YOUR_GCP_PROJECT_ID
gcloud config set run/region asia-south1
```

Create an Artifact Registry repository if you do not already have one:

```bash
gcloud artifacts repositories create civicpulse \
  --repository-format=docker \
  --location=asia-south1 \
  --description="CivicPulse AI containers"
```

Build and push the image:

```bash
gcloud builds submit \
  --tag asia-south1-docker.pkg.dev/YOUR_GCP_PROJECT_ID/civicpulse/civicpulse-ai:latest
```

## Deploy to Cloud Run

Deploy the service:

```bash
gcloud run deploy civicpulse-ai \
  --image asia-south1-docker.pkg.dev/YOUR_GCP_PROJECT_ID/civicpulse/civicpulse-ai:latest \
  --platform managed \
  --region asia-south1 \
  --allow-unauthenticated \
  --port 8080 \
  --set-env-vars GEMINI_TEXT_MODEL=gemini-2.5-flash,GEMINI_VISION_MODEL=gemini-2.5-flash,NEXT_PUBLIC_FIREBASE_API_KEY=YOUR_VALUE,NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=YOUR_VALUE,NEXT_PUBLIC_FIREBASE_PROJECT_ID=YOUR_VALUE,NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=YOUR_VALUE,NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=YOUR_VALUE,NEXT_PUBLIC_FIREBASE_APP_ID=YOUR_VALUE \
  --set-secrets GEMINI_API_KEY=GEMINI_API_KEY:latest
```

If you are not using Secret Manager yet, you can temporarily set `GEMINI_API_KEY` with `--set-env-vars`, but Secret Manager is recommended.

## Configure Gemini API Key with Secret Manager

Create the secret:

```bash
printf "YOUR_GEMINI_API_KEY" | gcloud secrets create GEMINI_API_KEY --data-file=-
```

Grant Cloud Run access to the secret:

```bash
gcloud secrets add-iam-policy-binding GEMINI_API_KEY \
  --member="serviceAccount:YOUR_PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

Then deploy with:

```bash
--set-secrets GEMINI_API_KEY=GEMINI_API_KEY:latest
```

## Runtime Notes

- Cloud Run provides the `PORT` environment variable. The Dockerfile defaults to `8080`, and the standalone Next.js server reads `PORT`.
- The Docker image uses `next.config.mjs` with `output: "standalone"` to keep the production image smaller.
- Local `npm run start` remains available after `npm run build`.
- OpenStreetMap tiles do not require a Google Maps API key.

## Post-Deployment Checklist

1. Open the Cloud Run service URL.
2. Confirm the Home / Report screen loads.
3. Confirm Firestore-backed map and health pages load with your Firebase config.
4. Confirm Gemini analysis works only after `GEMINI_API_KEY` is configured.
5. Confirm no secrets are printed in logs or committed to the repo.
6. Add the Cloud Run URL to `README.md` as the live demo link.
