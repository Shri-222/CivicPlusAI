# CivicPulse AI

AI-powered civic issue reporting, complaint generation, community mapping, and repair verification platform.

![Next.js](https://img.shields.io/badge/Next.js-16-black)
![Gemini API](https://img.shields.io/badge/Gemini-API-blue)
![Firebase Firestore](https://img.shields.io/badge/Firebase-Firestore-orange)
![Leaflet](https://img.shields.io/badge/Maps-Leaflet%20%2F%20OpenStreetMap-green)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-CSS-38bdf8)

CivicPulse AI is a working hackathon MVP for **Vibe2Ship** under the **Community Hero / Hyperlocal Problem Solver** problem statement. It helps citizens turn civic issue evidence into structured reports, community visibility, and repair verification.

**Live Demo:** https://civicplusai-cb.vercel.app/

**Demo Video:** https://drive.google.com/file/d/1GtoUoNmGM2rAcEoWD8Pib34y3a95V9gR/view?usp=sharing

## Problem

Citizens face difficulty reporting local civic issues like potholes, garbage overflow, water leakage, broken streetlights, and road damage. Reports are often unstructured, lack proper evidence, miss exact location context, and are difficult for authorities or communities to prioritize and verify.

## Solution

CivicPulse AI turns a citizen's photo and location into a structured civic complaint using Gemini AI. It identifies the issue, analyzes severity, suggests the responsible department, generates an official complaint report, maps community issues, calculates civic health, and verifies repairs using before/after image comparison.

## Key Features

### 1. AI Civic Issue Analysis

- Image-based issue detection using Gemini
- Category, severity, urgency, and department routing
- AI witness report with observed facts
- Risk summary and suggested action

### 2. Map-Based Location Selection

- Users can select the exact issue location on a map
- Avoids incorrect current GPS for old photos
- Uses Leaflet with OpenStreetMap tiles

### 3. Official Complaint Report

- Structured complaint generated from saved issue analysis
- English PDF download using jsPDF
- Marathi preview support
- Marathi PDF download remains disabled until Devanagari font embedding is added

### 4. Community Map

- Firestore issues displayed on an interactive map
- Severity and status-based markers
- Issue cards with location, impact, status, and community context

### 5. Health Score Dashboard

- Civic health calculated from reported issues
- Category-wise insights for roads, streetlights, water, and waste
- Resolved/open issue metrics
- Simple formula explanation for judges and users

### 6. Resolution Verification

- Original issue image and location context
- After-repair photo upload
- Gemini before/after comparison
- Same-location and same-issue checks
- Resolved, not resolved, or needs review decision

### 7. Duplicate Issue Detection

- Detects nearby similar unresolved issues with rule-based distance checks
- Lets users support existing reports instead of creating duplicates
- Saves Gemini quota by avoiding unnecessary AI analysis

### 8. Community Verification

- Citizens can confirm an issue
- Citizens can mark an issue as still unresolved
- Citizens can mark an issue as possibly fixed
- Community validation improves prioritization without requiring authentication in the MVP

### 9. Public Share Link

- Individual issue share page and copy-link action
- Useful for citizens, local groups, civic volunteers, and authorities

### 10. Safe Demo / Fallback Handling

- Live, mock, and fallback behavior for demos
- Helps avoid Gemini quota issues
- Keeps the core flow usable even when API credentials or network access are unavailable

## Screenshots

### 1. Home / Report Issue

![Home / Report Issue](public/demo/screenshots/01-home-report.png)

### 2. AI Analysis

![AI Analysis](public/demo/screenshots/02-ai-analysis.png)

### 3. Complaint Report

![Complaint Report](public/demo/screenshots/03-complaint-report.png)

### 4. Community Map

![Community Map](public/demo/screenshots/04-community-map.png)

### 5. Health Score

![Health Score](public/demo/screenshots/05-health-score.png)

### 6. Resolution Verification

![Resolution Verification](public/demo/screenshots/06-resolution-verification.png)

## Demo Video

Local demo video asset: https://drive.google.com/file/d/1GtoUoNmGM2rAcEoWD8Pib34y3a95V9gR/view?usp=sharing

## Tech Stack

| Area | Technology |
| --- | --- |
| Frontend | Next.js, React, TypeScript |
| Styling | Tailwind CSS |
| AI | Google Gemini API |
| Database | Firebase Firestore |
| Maps | Leaflet, OpenStreetMap |
| PDF | jsPDF |
| Deployment | Google Cloud Run recommended for final full-stack deployment |
| Package Manager | pnpm |

## System Architecture

CivicPulse AI keeps the hackathon flow simple: a citizen submits evidence and location, Gemini analyzes only when needed, Firestore stores structured reports, and the UI reuses saved issue data for the complaint, map, health score, sharing, and verification screens.

```text
Citizen Report
   |
   v
Image + Description + Location
   |
   v
Gemini AI Analysis
   |
   v
Structured Civic Issue
   |
   v
Firestore
   |
   v
Community Map + Health Score + Complaint Report
   |
   v
Repair Verification
```

## AI Workflow

Gemini is used for:

- Issue image analysis
- AI witness summary
- Severity and urgency classification
- Department suggestion
- Repair verification using before/after images

Quota-safe design:

- Gemini is not called automatically on every page
- Duplicate detection is rule-based using Firestore issue data and distance checks
- Complaint previews can use saved analysis and local report data
- Community map and health score use Firestore data
- Public share pages use existing issue data

## Data Model Overview

Main Firestore issue fields include:

- `id`
- `category`
- `description`
- `imageDataUrl`
- `location.address`
- `location.lat`
- `location.lng`
- `severity`
- `department`
- `status`
- `riskSummary`
- `witnessReport`
- `suggestedActions`
- `confirmations`
- `stillUnresolvedVotes`
- `fixedVotes`
- `verification`
- `createdAt`
- `updatedAt`

The MVP stores compressed image data URLs in Firestore for the free demo flow. Firebase Storage helper files may exist, but Firebase Storage is not required for the current MVP.

## Local Setup

### 1. Clone the repository

```bash
git clone PASTE_GITHUB_REPO_LINK_HERE
cd CivicPulseAI
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Create `.env.local`

```bash
cp .env.local.example .env.local
```

### 4. Add Gemini and Firebase configuration

Fill in the variables in `.env.local`. Gemini is server-side only; do not expose `GEMINI_API_KEY` to the browser.

### 5. Run the development server

```bash
pnpm dev
```

Open `http://localhost:3000`.

The current dev script uses `next dev --webpack`, which avoids Turbopack issues seen on some Windows setups.

## Environment Variables

```env
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=

GEMINI_API_KEY=
GEMINI_TEXT_MODEL=gemini-2.5-flash
GEMINI_VISION_MODEL=gemini-2.5-flash
```

`NEXT_PUBLIC_FIREBASE_*` values are public Firebase client configuration. `GEMINI_API_KEY` must stay server-side.

## Deployment

Hackathon submission needs a publicly accessible deployed app link. For the current Next.js full-stack app, **Google Cloud Run** is the recommended deployment target.

Build command:

```bash
pnpm build
```

Start command:

```bash
pnpm start
```

Deployment notes:

- Configure all required environment variables in the deployment platform
- Keep `GEMINI_API_KEY` server-side
- Add the final deployed app URL before submission
- Use `Live Demo: PASTE_DEPLOYED_LINK_HERE` until the deployed link is ready

## Why CivicPulse AI Fits Vibe2Ship

CivicPulse AI fits the Vibe2Ship Community Hero / Hyperlocal Problem Solver theme because it solves a real local civic reporting problem with a practical AI workflow. It improves citizen reporting, supports community validation, provides location-aware mapping, and verifies whether repairs actually happened instead of stopping at complaint generation.

It uses Google Gemini for image understanding and repair verification, Firebase Firestore for shared civic data, and OpenStreetMap for accessible map-based reporting without paid map APIs.

## Limitations

- Marathi PDF download is disabled because reliable Devanagari PDF output needs embedded font support
- No authentication in the MVP
- No official municipal authority integration yet
- Community verification is anonymous for demo simplicity
- Repair verification depends on image quality and user-provided evidence
- Gemini quota limits are handled with safe demo, mock, cached, and fallback behavior

## Future Improvements

- Municipal authority dashboard
- Role-based authentication
- Official complaint submission integration
- WhatsApp reporting
- Notification system
- Multilingual PDF support
- Stronger fraud detection with EXIF/GPS validation
- Analytics for local authorities

## Current Status

CivicPulse AI is a working hackathon MVP/prototype. It demonstrates the full citizen journey: report an issue, analyze it with AI, generate a complaint, view it on a community map, measure civic health, share the report, and verify repair outcomes.

Cloud Run deployment was prepared, but Google Cloud billing activation blocked final Cloud Run deployment. The public demo is hosted on Vercel for reliable evaluation access, while the project uses Google Gemini API and Firebase Firestore as core Google technologies.
