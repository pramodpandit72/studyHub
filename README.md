# StudyHub — MERN Meeting, Learning & Assessment Platform

StudyHub is a full-stack, responsive online learning and virtual classroom platform built with **React 18**, **Vite**, **Tailwind CSS v4**, **Node.js**, **Express**, **MongoDB**, and **Socket.IO**. It brings together WebRTC video meetings, proctored CBT-style mock tests, automated attendance tracking, account-free temporary text sharing, and a LinkedIn/GFG-style learner profile in a single clean interface.

**Live Website:** [https://studyhub.online](https://studyhub.online)

---

## Features

### Video Meetings & Virtual Classrooms
- **Instant & Scheduled Meetings** with unique 6-character room codes, shareable join links (`/join/:code`), and live invite card previews.
- **Multi-Peer WebRTC Media Mesh** using Socket.IO signaling, dynamic `RTCRtpTransceiver` track substitution for camera/screen switching without tearing down peer connections, and a socket-based JPEG frame relay fallback for restrictive NATs.
- **In-Meeting Controls & Shortcuts:** Mic (`M`), camera (`V`), chat drawer (`C`), screen sharing, and real-time participant list.
- **Host Moderation:** Waiting room admission workflow, remote mute, participant removal, screen-share permissions, and end-meeting-for-all.
- **Real-Time Chat & File Sharing:** Timestamped messages with validated client + server upload allowlists (blocking SVG/HTML XSS; 5 MB limit).
- **Live Host Polling:** Create and publish multiple-choice polls during live sessions with instant participant notifications and vote tallies.

### Online Assessments & Proctored Mock Tests (`/mock-tests`)
- **CBT-Style Exam Interface:** Server-authoritative countdown timer, question palette (Answered / Unanswered / Marked for Review), fullscreen mode, `+marks / -negative` scoring badges, and incremental answer auto-saving.
- **Session Integrity & Resilience:** Anti-cheat telemetry (tab switches, window blurs, fullscreen exits), interruptible resume policy (up to 4 resumes, 7-day TTL), and automated grading.
- **Custom Test Builder (`/mock-tests/create`):** Create custom exams with configurable duration, difficulty, negative marking, multiple options, and explanations.
- **Performance Analytics:** Evaluation reports with circular SVG score gauge, answer-key review filters, inline SVG Score Trend chart, and Category Accuracy breakdown bars.

### Automated Attendance Tracking (`/attendance`)
- Automatic join/leave timestamping via Socket.IO lifecycle hooks with stale-socket deduplication and minimum dwell-time clamping.
- Host Session View with KPI summary (`Total Logged`, `Present`, `Late / Left Early`, `Avg Duration`), search, and **CSV export**.
- Personal attendance history tab for participants.

### Temporary Code-Based Text Sharing (`/share`)
- **No login and no database storage required** — share notes, paragraphs, and code snippets via volatile in-memory TTL storage using unique 4-character codes.
- Configurable expiration (`10m`, `30m`, `60m`, `120m`), **Burn After Reading** self-destruct toggle, **Copy Direct Link** (`/share?code=XXXX`), early sender deletion token, and XSS-safe plain-text rendering.
- Rate-limited and capped at 100 KB per share (configurable via env).

### LinkedIn / GFG-Style User Profile (`/profile`)
- **Interactive Profile Photo Upload & Crop Editor:** Drag-and-drop or browse (JPG/PNG/WebP up to 5 MB), circular preview, drag-to-pan, zoom slider (`100%–300%`), 90° rotate, reset framing, and client-side WebP/JPEG compression (`320×320`) synced immediately with the desktop & mobile navbar.
- **Custom Cover Banner Themes:** 5 curated gradients (`Emerald`, `Forest`, `Ocean Teal`, `Midnight Slate`, `Calm Sage`) persisted per account.
- **Rich Profile Sections:** Headline, Location, About (inline editor with counter), Skills & Subjects chips (up to 15, deduplicated, suggested topics), Social & Portfolio links (strict `http://`/`https://` validation), Personal & Academic details, and live Profile Strength progress bar.

### Authentication & Security
- **Multi-Step Signup with Email OTP Verification:** Password hashed immediately with `bcryptjs` in `SignupVerification` (never stored in plaintext); 6-digit SHA-256–hashed OTP sent via EmailJS with resend cooldown and 10-minute expiry.
- **Email + Password Login** with JWT authentication (7-day expiry) and strict string/type validation.
- **Secure Password Recovery** via EmailJS with expiring 6-digit reset codes (15-minute validity, attempt-limited).
- **Hardened API Middleware:** Helmet, strict CORS allowlist, `compression`, global NoSQL `$`/`.` key sanitizer, `200kb` JSON body limit, generic malformed JSON `400` responses, rate limiting across auth/write/share/feedback endpoints, and fatal startup validation for `JWT_SECRET` (`>= 32` chars) in production.

### Accessibility, Theme & Localization
- **Light, Dark & Eye-Comfort Reading Mode:** Toggleable Warm Ivory (`#F7F4EC`) and Soft Charcoal (`#191C20`) reading themes persisted in `localStorage` without applying distorting CSS filters to images, canvases, or PDFs.
- **Complementary Design System:** Emerald brand accents paired with refined slate/charcoal surfaces on workspace & profile screens, plus global `:-webkit-autofill` dark/light mode styling.
- **English & हिन्दी Localization:** Full switcher in the top accessibility strip alongside text-size controls (`A-`, `A`, `A+`).
- **Feedback Portal (`/feedback`):** Guests and logged-in users can submit ratings and messages (logged-in users can view their own submission history).

---

## Tech Stack

### Frontend
- **React 18** + **Vite 5** (lazy-loaded routes & manual vendor chunks)
- **Tailwind CSS v4** with semantic CSS variable tokens
- **React Router v6**
- **Axios** with JWT authorization interceptors
- **Socket.IO Client** & **WebRTC APIs**
- **EmailJS Browser SDK** (`@emailjs/browser`)
- **Lucide React** icons

### Backend
- **Node.js** (v18+) & **Express 4** (ES Modules `"type": "module"`)
- **MongoDB** with **Mongoose 8**
- **Socket.IO 4** (room signaling, chat, polls, waiting room, attendance)
- **bcryptjs** & **jsonwebtoken**
- **Helmet**, **CORS**, **compression**, **cookie-parser**, & **express-rate-limit**
- **EmailJS REST API** & **dotenv**

---

## Project Structure

```text
studyHub/
├── backend/
│   ├── src/
│   │   ├── config/          # db.js, env.js
│   │   ├── controllers/     # auth, user, meeting, attendance, feedback, mockTest, textShare
│   │   ├── middleware/      # auth, error, rateLimit
│   │   ├── models/          # User, SignupVerification, Meeting, Attendance,
│   │   │                    # Feedback, MockTest, MockTestAttempt
│   │   ├── routes/          # auth, user, meeting, attendance, feedback, mockTest, textShare
│   │   ├── services/        # email, meeting, attendance, textShare
│   │   ├── socket/          # meeting.socket.js
│   │   ├── utils/           # generateCode.js, response.js
│   │   ├── app.js           # Express app & security middleware
│   │   └── server.js        # HTTP + Socket.IO bootstrap
│   ├── test/                # Unit, security regression, TextShare, & RRB tests
│   ├── test-suite.js        # Integration test script
│   └── package.json
│
├── frontend/
│   ├── public/
│   │   ├── cards/           # Feature & dashboard WebP card backgrounds
│   │   └── illustrations/   # Transparent spot SVG illustrations
│   ├── src/
│   │   ├── components/      # common (UserAvatar, EmptyState, SEO, etc.),
│   │   │                    # layout (TopStrip, Navbar, Footer, AppLayout),
│   │   │                    # meeting (ChatPanel, PollPanel, etc.),
│   │   │                    # profile (AvatarCropModal)
│   │   ├── constants/       # profile.js
│   │   ├── context/         # AuthContext, LanguageContext, ThemeContext, ToastContext
│   │   ├── hooks/           # useWebRTC.js
│   │   ├── i18n/            # translations.js (EN / HI)
│   │   ├── pages/           # Landing, Login, Signup, ForgotPassword, Dashboard,
│   │   │                    # Meetings, CreateMeeting, JoinMeeting, MeetingRoom,
│   │   │                    # Attendance, MockTests, CreateMockTest, MockTestAttempt,
│   │   │                    # TextShare, Profile, Feedback, NotFound
│   │   ├── routes/          # ProtectedRoute, PublicRoute
│   │   ├── services/        # api, auth.api, meeting.api, mockTest.api, feedback.api,
│   │   │                    # textShare.api, socket.js
│   │   ├── tests/           # Frontend unit test suites
│   │   ├── App.jsx
│   │   ├── index.css
│   │   └── main.jsx
│   ├── vercel.json
│   └── package.json
│
├── render.yaml
└── README.md
```

---

## API Overview

| Group | Base Path | Highlights |
|---|---|---|
| **Auth** | `/api/auth` | Signup OTP (`/signup`, `/signup/verify`, `/signup/resend-otp`), `/login`, `/logout`, `/me`, password reset |
| **Users / Profile** | `/api/users` | `GET /profile`, `PUT /profile` (avatar, coverPreset, headline, bio, location, skills, socialLinks, personal/academic fields) |
| **Meetings** | `/api/meetings` | Create, list, `/upcoming`, `/history`, join by code, update, delete |
| **Attendance** | `/api/attendance` | `GET /my`, `GET /meeting/:id` |
| **Mock Tests** | `/api/mock-tests` | List, create, delete, attempt lifecycle, auto-save, submit, `/my-attempts` |
| **Text Share** | `/api/share` | `POST /create`, `POST /retrieve`, `DELETE /:code` (guest + authenticated, volatile RAM) |
| **Feedback** | `/api/feedback` | `POST /` (guest + authenticated), `GET /my` (user's own history) |
| **Health** | `/api/health` | Service status check |

---

## Environment Variables

### Backend (`backend/.env`)

```env
PORT=5000
MONGO_URI=mongodb+srv://<user>:<password>@cluster0.mongodb.net/studyhub
JWT_SECRET=replace_with_at_least_32_random_characters
CLIENT_URL=http://localhost:5173
NODE_ENV=development
ALLOW_DEV_OTP=false

# EmailJS Configuration
EMAILJS_SERVICE_ID=service_xxxxxxx
EMAILJS_TEMPLATE_ID=template_xxxxxxx
EMAILJS_PUBLIC_KEY=your_public_key
EMAILJS_PRIVATE_KEY=your_private_access_token

# Optional Temporary Text Share Limits
TEXT_SHARE_TTL_MINUTES=30
TEXT_SHARE_MAX_BYTES=102400
TEXT_SHARE_MAX_ITEMS=500
```

> **Note:** In `production`, the server fails fast on startup if `JWT_SECRET` is missing or shorter than 32 characters.

### Frontend (`frontend/.env`)

```env
VITE_API_URL=http://localhost:5000/api
VITE_SOCKET_URL=http://localhost:5000

# EmailJS Public Configuration
VITE_EMAILJS_SERVICE_ID=service_xxxxxxx
VITE_EMAILJS_TEMPLATE_ID=template_xxxxxxx
VITE_EMAILJS_PUBLIC_KEY=your_public_key
```

---

## Local Development Setup

### 1. Prerequisites
- **Node.js** v18 or higher
- **MongoDB** local instance or **MongoDB Atlas** URI

### 2. Backend
```bash
cd backend
npm install
npm run dev      # auto-reloads with nodemon on http://localhost:5000
```

### 3. Frontend
```bash
cd frontend
npm install
npm run dev      # Vite dev server on http://localhost:5173
```

---

## Testing & Verification

```bash
# Backend unit, security, Text Share & DB tests (67 tests)
cd backend
npm test

# Optional backend API audit (requires running backend + MongoDB)
npm run test:api-audit

# Frontend unit tests (103 tests across 15 suites)
cd frontend
npm test

# Frontend production build
npm run build
```

---

## Production Deployment

### Frontend (Vercel)
1. Import the repository and set the Root Directory to `frontend`.
2. Add `VITE_API_URL`, `VITE_SOCKET_URL`, and `VITE_EMAILJS_*` environment variables.
3. `frontend/vercel.json` handles SPA route rewrites automatically.

### Backend (Render)
1. Create a Web Service with Root Directory set to `backend` (or use `render.yaml`).
2. Build Command: `npm install` — Start Command: `npm start`.
3. Set `NODE_ENV=production`, `PORT=10000`, `MONGO_URI`, `JWT_SECRET` (`>= 32` chars), `CLIENT_URL`, and `EMAILJS_*`.
4. **Free-Tier Hosting Note:** On Render's free tier, instances sleep after inactivity, which clears volatile in-memory state (`activeRooms`, live polls, and active temporary text share codes).

---

## Technical SEO & Google Search Console

StudyHub includes:
- **`robots.txt`** allowing public pages and disallowing private dashboards and meeting rooms.
- **`sitemap.xml`** at `https://studyhub.online/sitemap.xml`.
- **Structured Data:** JSON-LD schema (`WebSite`, `Organization`, `SoftwareApplication`).
- **Open Graph & Twitter Cards** with `studyhub-og.png`.
- **Noindex Protection:** Protected routes automatically emit `<meta name="robots" content="noindex, nofollow" />`.

To verify in [Google Search Console](https://search.google.com/search-console):
1. Add the **Domain** property `studyhub.online` (or URL prefix `https://studyhub.online`).
2. Verify ownership via DNS TXT record (recommended) or HTML meta tag.
3. Submit `sitemap.xml` under **Indexing → Sitemaps**.
4. Inspect `https://studyhub.online` and monitor **Page Indexing** & **Core Web Vitals**.
