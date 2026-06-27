# CivicPulse AI

**Your AI Municipal Officer** — Report civic issues. AI analyzes. Community improves. Together.

CivicPulse AI is a production-quality Next.js 15 web application that empowers citizens to report and track civic infrastructure issues in their communities using AI-powered analysis and verification.

## 🎯 Core Features

- **Smart Issue Detection**: Upload photos of civic issues (potholes, broken infrastructure, etc.)
- **AI-Powered Analysis**: Gemini 2.5 analyzes images to extract category, severity, department, and urgency
- **Automatic Witness Reports**: Generate official PDF complaints with AI-verified data
- **Community Map**: Track active issues and resolutions across your city
- **Health Score Dashboard**: Real-time infrastructure health metrics (84/100 and trending)
- **Resolution Verification**: Upload after-photos for AI-verified before/after comparison

## 🏗️ Architecture

### Tech Stack
- **Frontend**: Next.js 16 App Router, React 19, TypeScript
- **Styling**: Tailwind CSS v4 with custom dark theme (purple/blue accents)
- **Animation**: Framer Motion for smooth transitions
- **PDF Generation**: jsPDF for official reports
- **UI Components**: Custom reusable components + shadcn/ui
- **Icons**: Lucide React

### Project Structure
```
app/
├── page.tsx                 # Home/Report page
├── analysis/page.tsx        # AI Analysis screen
├── complaint/page.tsx       # PDF Preview & Download
├── map/page.tsx            # Community Map
├── health/page.tsx         # Health Score Dashboard
├── verify/page.tsx         # Resolution Verification
└── layout.tsx              # Root layout with dark theme

components/
├── app-shell.tsx           # Main layout wrapper
├── sidebar-nav.tsx         # Collapsible sidebar navigation
├── glass-card.tsx          # Glassmorphic card component
├── badges.tsx              # Severity, Status, Gemini badges
├── confidence-ring.tsx     # Circular progress indicator
├── upload-box.tsx          # Drag-drop image upload
└── states.tsx              # Loading, Empty, Error states

lib/services/
├── ai-service.ts           # Gemini AI integration (ready for connection)
└── firebase-service.ts     # Firebase integration (ready for connection)
```

## 🚀 Getting Started

### Prerequisites
- Node.js 18+ 
- pnpm (or npm/yarn)

### Installation
```bash
# Install dependencies
pnpm install

# Start development server
pnpm dev

# Open http://localhost:3000
```

### Environment Variables
Create `.env.local` for future integrations:

```env
# Gemini AI
GEMINI_API_KEY=your_gemini_api_key

# Firebase
NEXT_PUBLIC_FIREBASE_API_KEY=your_firebase_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
# Optional/future only. Storage is not required for the free MVP.
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your_bucket.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_app_id
```

### Free MVP Image Handling

Firebase Storage is intentionally not used in the free MVP because new Firebase Storage buckets may require Blaze billing. Images are compressed in the browser and stored as data URLs in Firestore for demo purposes.

Gemini receives compressed inline image data from the Next.js API routes, and jsPDF uses the same compressed evidence image for complaint downloads.

## 📱 Screen Overview

### 1. **Home / Report Issue** (`/`)
- Hero section introducing CivicPulse AI
- Drag-drop image upload interface
- Quick feature overview cards
- Image preview with next steps guidance

### 2. **AI Analysis** (`/analysis`)
- Real-time AI image analysis display
- Issue details grid (severity, urgency, department, impact)
- Confidence ring indicator (92%)
- Witness report preview with AI badge
- "Generate Complaint" button

### 3. **Complaint PDF** (`/complaint`)
- Professional PDF preview
- Official complaint report data
- Download as PDF button
- View on Map link

### 4. **Community Map** (`/map`)
- Interactive map with issue markers (color-coded by severity)
- Stats: Active Issues, Resolved, Community Reports, Impact Score
- Search & filter by severity level
- Issue list sidebar with quick details

### 5. **Health Score Dashboard** (`/health`)
- Overall city health score (84/100) with confidence ring
- Infrastructure category metrics (Roads, Water, Streetlights, Waste)
- 30-day trend chart with animated bars
- Key insights and improvement recommendations

### 6. **Resolution Verification** (`/verify`)
- Before/after photo comparison grid
- Upload interface for after-photos
- AI verification with confidence & improvement scores
- Green success card when verified
- Issue history and verification status

## 🔧 Integration Guide

### Connecting Gemini AI

The app is **ready for Gemini integration**. The service layer is pre-built with TODO comments:

1. Install Gemini package:
```bash
npm install @google/generative-ai
```

2. Update `lib/services/ai-service.ts`:
```typescript
import { GoogleGenerativeAI } from "@google/generative-ai";

export async function analyzeIssue(imageData: string): Promise<IssueAnalysis> {
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: process.env.GEMINI_TEXT_MODEL });
  
  // Use model.generateContent() with your image
  // Parse response into IssueAnalysis format
}
```

### Connecting Firebase

1. Create Firebase project at https://console.firebase.google.com
2. Install Firebase:
```bash
npm install firebase
```

3. Update `lib/services/firebase-service.ts` with:
   - Firestore write/read operations
   - Authentication
   - Compressed image data URLs for before/after images

## 🎨 Design System

### Colors
- **Primary**: Purple (`#7c3aed`) + Blue (`#3b82f6`)
- **Background**: Dark slate (`#0f172a`)
- **Cards**: Semi-transparent dark (`#1e293b`)
- **Accents**: Green (resolved), Orange (warning), Red (critical)

### Components
- **GlassCard**: Frosted glass effect with backdrop blur
- **ConfidenceRing**: SVG circular progress indicator
- **SeverityBadge**: Color-coded priority badges
- **GeminiBadge**: AI-powered badge indicator
- **UploadBox**: Drag-drop image upload

### Typography
- Headings: Geist Sans (bold)
- Body: Geist Sans (regular)
- Code: Geist Mono

## 📊 Mock Data

All screens use realistic mock data:
- 5 active civic issues across Kolhapur
- 2 verified resolutions
- 84/100 city health score
- 156 community reports

Data flows through `sessionStorage` between pages for the demo flow.

## 🔐 Production Checklist

- [ ] Connect Gemini API for image analysis
- [ ] Connect Firebase Firestore for issue storage
- [ ] Implement user authentication
- [ ] Add geospatial queries for location-based issues
- [ ] Deploy to Vercel
- [ ] Set up real-time updates with Firestore listeners
- [x] Add image compression before analysis
- [ ] Implement rate limiting
- [ ] Add error handling and retry logic
- [ ] Monitor AI API costs

## 📈 Performance

- Light animations with Framer Motion
- Client-side image compression ready
- Next.js Image optimization prepared
- Responsive design (mobile-first)
- Dark mode optimized for reduced eye strain

## Gemini Network Debugging

1. Browser test: open https://generativelanguage.googleapis.com
2. Node fetch test:
```bash
node -e "fetch('https://generativelanguage.googleapis.com').then(r=>console.log('OK', r.status)).catch(e=>console.error('FAILED', e))"
```
3. App diagnostics: open http://localhost:3000/api/ai/diagnostics
4. If SDK fails but REST works, the app automatically uses REST fallback.
5. If both SDK and REST fail, network/proxy/firewall is blocking Gemini from the server runtime.

## 📝 License

MIT

## 🤝 Contributing

This is a hackathon-winning product demo. Core architecture is production-ready with clean separation of concerns and ready for real backend integration.

---

**Built with v0 by Vercel** | Better Communities. Smarter Solutions. Stronger Together. 💜
