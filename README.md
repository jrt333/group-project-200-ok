# CS732 Group Project — Team 200 OK

> **ZenithNode** · AI-powered travel itinerary planner for New Zealand

---

## Team Members


| Name                | Email                                                         |
| ------------------- | ------------------------------------------------------------- |
| Yannes Nga Yin Chan | [ncha853@aucklanduni.ac.nz](mailto:ncha853@aucklanduni.ac.nz) |
| Hongwei Dong        | [hdon171@aucklanduni.ac.nz](mailto:hdon171@aucklanduni.ac.nz) |
| Jiale Liu           | [jilu119@aucklanduni.ac.nz](mailto:jilu119@aucklanduni.ac.nz) |
| Yichen Wang         | [nway081@aucklanduni.ac.nz](mailto:nway081@aucklanduni.ac.nz) |
| Dongqing Yang       | [dyan913@aucklanduni.ac.nz](mailto:dyan913@aucklanduni.ac.nz) |
| Xiang You           | [xyou612@aucklanduni.ac.nz](mailto:xyou612@aucklanduni.ac.nz) |
| Sizhe Zhang         | [szha564@aucklanduni.ac.nz](mailto:szha564@aucklanduni.ac.nz) |


---

## Table of Contents

- [Overview](#overview)
- [Tech Stack](#tech-stack)
- [Repository Structure](#repository-structure)
- [Environment Setup](#environment-setup)
- [Running the Project](#running-the-project)
- [API Reference](#api-reference)
- [Frontend Routes](#frontend-routes)
- [AI Planning Pipeline](#ai-planning-pipeline)
- [Testing](#testing)
- [Deployment](#deployment)
- [Branch Strategy](#branch-strategy)

---

## Overview

ZenithNode lets tourists generate personalised multi-day travel itineraries for New Zealand destinations(mainly on South Island) using Google Gemini AI. The platform also connects tourists with local tour guides through an invitation and review system.

**Live site:** [http://trip-planner-zenithnode.s3-website-ap-southeast-2.amazonaws.com](http://trip-planner-zenithnode.s3-website-ap-southeast-2.amazonaws.com)

**Core features:**

- AI-generated itineraries with budget, guide-fee estimation, and preference support
- Async planning pipeline with real-time polling and status updates
- Tour-guide marketplace — search, invite, accept, complete, and review
- JWT authentication with role-based access (tourist / guide)
- Activity browsing and trip history
- Responsive design — compatible with Android and iOS (Chrome)

**Highlights:**

**1. Itinerary AI architecture**

ZenithNode’s itinerary AI adopts a “five LLM roles + Pydantic‑validated JSON + tool orchestration” design:

Five LLM roles (*feasibility check*, *context summarisation*, *preference summarisation*, *main planning* and *red‑team review*) work together to first filter out clearly unrealistic requests, then compress information, generate candidate itineraries and iteratively refine them based on *red‑team scoring*, improving overall quality and stability.

In the main planning stage, the planner LLM invokes *Google Maps* through the model’s native *function-calling* (tool-use) API—structured tool calls the host executes and feeds back—rather than relying on prose alone, replacing “guessing in prompts” with verifiable geographic data and significantly reducing *hallucinations* in locations, distances, routes and photos, while using *context caching* to lower token usage and improve performance.

Across the whole pipeline, *Pydantic* strongly validates input and output JSON, and this is paired with fine‑grained logging and *trace‑ID* based request tracing, *metrics* and *alerts*, *concurrency limits* and *queue control*, so that itinerary data flows reliably between frontend and backend and every planning run—from request through AI calls, *red–blue review* to fallbacks—is traceable and auditable.

*Red–blue combat logs* are persisted for each planning round, enabling data analysis, human review, audit sampling, root‑cause investigation and ongoing strategy optimisation.

**2. Security and robustness**

A global sanitisation filter cleans all incoming requests to reduce *XSS* and *NoSQL‑injection* risks before they hit any business logic.

**3. Responsive and mobile‑friendly UI**

Responsive UI: one codebase, mobile breakpoints, touch‑friendly layout on phones through desktop.

**4. Testing — beyond the basics**

Frontend: Jest + React Testing Library for unit and integration tests on components and API behaviour; *Playwright* for E2E tests covering real user journeys in a browser — both go beyond what the course requires.

CI and deployment: *GitHub Actions* gates releases on automated tests first, then runs *Playwright smoke* against the live deployed URL after frontend and backend are up, catching regressions both before and after release.

**5. Development standards — beyond the basics**

TypeScript used for all frontend API utility and type files, catching interface mismatches at compile time.

Yup validates incoming requests at the controller entry so bad payloads get a structured 400 before any business logic runs.

## Tech Stack


| Layer     | Technology                                                                |
| --------- | ------------------------------------------------------------------------- |
| Frontend  | React 18, React Router v6, Reactstrap (Bootstrap 5), Axios                |
| Backend   | Node.js ≥ 14.20, Express 4, ES Modules (`"type": "module"`)               |
| Database  | MongoDB Atlas + Mongoose 7                                                |
| AI Engine | Python 3, Google Gemini (`gemini-2.5-flash`), DeepSeek (input validation) |
| Maps      | Google Maps Platform (Geocoding, Places, Distance Matrix)                 |
| Auth      | JWT + bcrypt                                                              |
| Testing   | Jest, React Testing Library, Playwright (E2E), Newman                     |
| CI / CD   | GitHub Actions → AWS EC2 (backend) + S3 (frontend)                        |


---

## Repository Structure

```
group-project-200-ok/
├── Backend-for-Itinerary/          # Express REST API  (port 4000)
│   ├── controllers/                # Route handler logic (9 files)
│   ├── models/                     # Mongoose schemas (10 models)
│   ├── route/                      # Express routers (8 files)
│   ├── utils/                      # Middleware, concurrency helpers, AI runner
│   ├── itineraryAI/                # Python AI subsystem
│   │   ├── run.py                  # Draft itinerary generator
│   │   ├── check_revise_loop.py    # Quality-check & revise loop
│   │   ├── userInputValidation/    # DeepSeek input validator
│   │   ├── schemas.py              # Pydantic data models
│   │   ├── maps_client.py          # Google Maps API client
│   │   └── requirements.txt
│   └── index.js                    # App entry point
│
├── Itinerary/                      # React frontend  (port 3000)
│   └── src/
│       ├── Pages/                  # Page components
│       ├── Components/             # Shared UI components
│       ├── context/                # AuthContext (useReducer + localStorage)
│       ├── Router/Routers.js       # All frontend routes
│       └── utils/                  # API helpers (.ts and .js)
│
└── .github/workflows/              # CI/CD (single workflow)
    └── workflows/
        └── deploy.yml              # Tests + deploy on push/PR to main
    └── frontend-tests.yml          # Jest on PRs to Test-Branch
```

---

## Environment Setup

### Prerequisites

- Node.js 18 LTS (matches CI) and npm; Node ≥ 14.20 may still work for local dev
- Python 3.9+
- A running MongoDB instance (MongoDB Atlas recommended)
- API keys: Google Maps Platform

---

### Backend — `Backend-for-Itinerary/.env`

> **The complete `.env` file (including all API keys) has been submitted privately via the Canvas assignment "Project - Private info / API key / etc submission".
> Markers and peer reviewers: please download it from Canvas and place it at `Backend-for-Itinerary/.env` before running the project.**

The file contains the following variables:

```env
# Server
PORT=4000

# Database
MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/<dbname>

# Authentication
JWT_SECRET=<your_jwt_secret>

# AI keys (values provided in Canvas submission)
GEMINI_API_KEY=<see Canvas>
DEEPSEEK_API_KEY=<see Canvas>

# AI model configuration
GEMINI_MODEL=gemini-2.5-flash
GEMINI_MAX_OUTPUT_TOKENS=8192
GEMINI_MAX_INPUT_CHARS=24000
GEMINI_MAX_TOOL_ROUNDS=16

# Google Maps (value provided in Canvas submission)
GOOGLE_MAPS_API_KEY=<see Canvas>
PLACES_NEARBY_RESULTS_PER_CATEGORY=2
PLACES_NEARBY_RADIUS_METERS=2500
MAX_GEOCODE_CALLS=30
MAX_NEARBY_SEARCH_CALLS=40
MAX_PLACE_DETAILS_CALLS=60
MAX_PLACE_PHOTO_URLS_RESOLVED=40
MAX_DISTANCE_MATRIX_ELEMENTS_TOTAL=200
PLACES_PHOTO_MAX_PX=800
DEFAULT_COUNTRY_CODE=NZ

# Tour guide hourly rate in NZD (used for guide fee estimation)
GUIDE_HOURLY_RATE=50

# Planning concurrency (optional)
PLANNING_MAX_CONCURRENT=3
PLANNING_MAX_QUEUE=10
```

---

### Frontend — `Itinerary/.env`

```env
REACT_APP_BASE_URL=http://localhost:4000/api/v1
```

---

### Python AI — virtual environment (one-time setup)

```bash
# Option A — via npm script (from Backend-for-Itinerary/)
npm run setup-itinerary-ai

# Option B — manually
cd Backend-for-Itinerary/itineraryAI
python -m venv .venv

# Windows
.venv\Scripts\pip install -r requirements.txt

# macOS / Linux
.venv/bin/pip install -r requirements.txt
```

**Python dependencies:**


| Package         | Purpose               |
| --------------- | --------------------- |
| `google-genai`  | Gemini API client     |
| `pydantic`      | Schema validation     |
| `python-dotenv` | Load `.env` variables |
| `httpx`         | Async HTTP client     |
| `tzdata`        | Timezone data         |


---

## Running the Project

### Backend

```bash
cd Backend-for-Itinerary
npm install
npm run dev        # nodemon — auto-restarts on file change
# or
npm start          # plain node
```

### Frontend

```bash
cd Itinerary
yarn               # or: npm install
yarn serve         # CRA dev server → http://localhost:3000
```

### Seed the database (optional)

```bash
cd Backend-for-Itinerary
npm run seed
```

---

## API Reference

All endpoints are prefixed with `/api/v1`. Protected routes require an `Authorization: Bearer <token>` header.

### Authentication — `/auth`


| Method | Path                | Description                     |
| ------ | ------------------- | ------------------------------- |
| POST   | `/auth/register`    | Register a new user             |
| POST   | `/auth/login`       | Login and receive a JWT         |
| POST   | `/auth/check-roles` | Check role(s) for a given email |


### Users — `/users`


| Method | Path                      | Description                 |
| ------ | ------------------------- | --------------------------- |
| GET    | `/users/me`               | Get current user profile    |
| PUT    | `/users/me`               | Update current user profile |
| PUT    | `/users/change-password`  | Change password             |
| GET    | `/users/me/guide-profile` | Get guide profile           |
| PUT    | `/users/me/guide-profile` | Update guide profile        |
| GET    | `/users/:id`              | Get user by ID              |


### Trips & AI Planning — `/trips`


| Method | Path                                      | Description                       |
| ------ | ----------------------------------------- | --------------------------------- |
| GET    | `/trips`                                  | List current user's trips         |
| POST   | `/trips/planning-tasks`                   | Create an async AI planning task  |
| GET    | `/trips/planning-tasks/running/count`     | Number of currently running tasks |
| GET    | `/trips/planning-tasks/:taskId`           | Poll task status / fetch result   |
| POST   | `/trips/planning-tasks/:taskId/terminate` | Cancel a running task             |
| PATCH  | `/trips/:tripId/favourite`                | Toggle favourite flag             |


**Task status codes returned by the polling endpoint:**


| `status` | Stage                                                    |
| -------- | -------------------------------------------------------- |
| `0`      | Idle / queued                                            |
| `1`      | Validating input                                         |
| `2`      | Generating draft plan                                    |
| `3`      | Refining plan                                            |
| `4`      | **Complete** — `result` array is present in the response |
| `5`      | Failed                                                   |
| `6`      | Cancelled by user                                        |


**Completed response shape (`status: 4`):**

```json
{
  "taskId": "...",
  "status": 4,
  "budget": 6000,
  "workingHours": 20,
  "salary": 1000,
  "result": [
    {
      "date": "YYYY-MM-DD",
      "events": [ { "sortId": 1, "type": "transportation", ... } ]
    }
  ]
}
```

### Guide Invitations — `/tourist` & `/guide/invitations`


| Method | Path                              | Role    | Description              |
| ------ | --------------------------------- | ------- | ------------------------ |
| GET    | `/tourist/invitations`            | Tourist | List invitations sent    |
| POST   | `/tourist/invitations`            | Tourist | Send a guide invitation  |
| DELETE | `/tourist/invitations/:id`        | Tourist | Revoke an invitation     |
| GET    | `/tourist/guides`                 | Tourist | Search available guides  |
| GET    | `/guide/invitations/pending`      | Guide   | View pending invitations |
| PATCH  | `/guide/invitations/:id/accept`   | Guide   | Accept an invitation     |
| GET    | `/guide/invitations/active`       | Guide   | View active trips        |
| PATCH  | `/guide/invitations/:id/complete` | Guide   | Mark a trip as complete  |
| GET    | `/guide/invitations/completed`    | Guide   | View completed trips     |


### Reviews — `/tasks` & `/guides`


| Method | Path                       | Description                 |
| ------ | -------------------------- | --------------------------- |
| POST   | `/tasks/:taskId/reviews`   | Submit a review for a task  |
| GET    | `/tasks/:taskId/review`    | Get the review for a task   |
| GET    | `/guides/:guideId/reviews` | Get all reviews for a guide |


### Activities — `/activities`


| Method | Path          | Description               |
| ------ | ------------- | ------------------------- |
| GET    | `/activities` | List available activities |


### Contact — `/contact`


| Method | Path           | Description                     |
| ------ | -------------- | ------------------------------- |
| POST   | `/contact`     | Submit a contact form message   |
| GET    | `/contact`     | List all submissions (admin)    |
| GET    | `/contact/:id` | Get a single submission (admin) |


---

## Frontend Routes


| Path                        | Component                  | Notes                                      |
| --------------------------- | -------------------------- | ------------------------------------------ |
| `/landing`                  | `LandingPage.jsx`          | Marketing landing (outside main app shell) |
| `/`                         | `Home.jsx`                 | Trip planner dashboard (tourist)           |
| `/about`                    | `About.jsx`                | About page                                 |
| `/itinerary`                | `Itinerary.jsx`            | Create itinerary                           |
| `/itinerary/result/:taskId` | `ItineraryResultPage.jsx`  | AI result viewer with polling              |
| `/itinerary/history`        | `ItineraryHistoryList.jsx` | Past trips                                 |
| `/tour-guide/pending`       | `PendingTaskList.jsx`      | Pending invitations (guide)                |
| `/tour-guide/in-progress`   | `InProgressTaskList.jsx`   | Active trips (guide)                       |
| `/tour-guide/completed`     | `CompletedTaskList.jsx`    | Completed trips (guide)                    |
| `/profile`                  | `Profile.jsx`              | Tourist profile settings                   |
| `/guide/profile`            | `GuideProfile.jsx`         | Guide profile settings                     |
| `/login`                    | `Login.jsx`                | Public                                     |
| `/register`                 | `Register.jsx`             | Public                                     |
| `/faq`                      | FAQ page                   | Public                                     |
| `/contact`                  | `Contact.jsx`              | Public                                     |


> There is no role-based redirect guard — the two personas (tourist / guide) are distinguished by which routes they access. `AuthContext` manages accounts and active role via `useReducer`, persisting to `localStorage` under keys `travel_accounts` and `travel_active_role` (JWT and profile data live inside the stored account objects).

---

## AI Planning Pipeline

Trip planning is fully asynchronous to accommodate long AI generation times.

```
POST /trips/planning-tasks
  │
  ├── Creates Trip document  (state: "generating")
  ├── Returns { taskId, status: 0 } immediately
  │
  └── Background pipeline (utils/runItineraryAI.js):
        1. userInputValidation/run_validate.py   →  state: "userInputValidation"
        2. run.py  (Gemini draft generation)     →  state: "draft"
        3. check_revise_loop.py  (refinement)    →  state: "completed"
        ✗  Any failure                           →  state: "failed"

Frontend polls GET /trips/planning-tasks/:taskId every 2 s (max 60 attempts)
```

**Guide fee estimation:**
When a trip is requested with guide service (`isNeedGuide: 1`), the AI estimates `workingHours` and the backend computes `salary = workingHours × GUIDE_HOURLY_RATE` (NZD). Both fields are returned at `status: 4` and displayed in the itinerary result summary.

**Budget encoding:**
Values 1–5 are treated as a legacy scale and multiplied by 1 000 (NZD). Values > 5 are used as direct NZD amounts.

**Python executable resolution order:**

1. `itineraryAI/.venv/Scripts/python.exe` (Windows) / `itineraryAI/.venv/bin/python3` (Unix)
2. `PYTHON_PATH` environment variable
3. System `python3`

---

## Testing

### What We Test


| Layer               | Tool                         | Coverage                                                                    |
| ------------------- | ---------------------------- | --------------------------------------------------------------------------- |
| Frontend components | Jest + React Testing Library | Login, Register, ItineraryResult, Guide features, Itinerary History         |
| Frontend E2E        | Playwright                   | Login flows, guide task list, activity selection, itinerary history filters |
| Backend unit        | Node.js `--test`             | Trip request parsing, error handling, budget mapping                        |
| Backend AI harness  | Node.js `--test`             | Python subprocess timeout and success handling                              |
| Backend API         | Newman (Postman)             | Live API endpoints post-deployment                                          |


---

### Run Tests Locally

**Backend**

```bash
cd Backend-for-Itinerary
npm run test:unit          # unit tests
npm run test:api           # API tests
npm run test:harness       # AI harness tests
npm run test:integration   # Newman integration tests (requires live server)
```

**Frontend**

```bash
cd Itinerary
npm test                        # Jest unit & component tests
npx playwright install chromium # first-time setup only
npm run test:e2e                # Playwright E2E tests
```

---

### CI/CD Pipeline

Automated via GitHub Actions (`deploy.yml`) — no manual steps needed.


| Trigger             | Jobs that run                                                                                                                                                                                                                                        |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PR to `Test-Branch` | Frontend Jest unit tests with coverage (`frontend-tests.yml`)                                                                                                                                                                                        |
| PR to `main`        | Backend unit + API tests, Python AI harness tests, frontend Jest with coverage, frontend production build check — all must pass before merge (`deploy.yml`)                                                                                          |
| Push to `main`      | Backend unit + API tests, Python AI harness tests, frontend Jest with coverage — then EC2 backend deploy, Newman integration tests against live API, S3 frontend build and sync, Playwright E2E smoke tests against the deployed site (`deploy.yml`) |


Test artifacts (coverage reports, Newman report, Playwright report) are uploaded automatically on failure for debugging.

---

## Deployment

Production is deployed via GitHub Actions on **push to `main`** (after the test jobs succeed).


| Component   | Platform                | URL                                                                                               |
| ----------- | ----------------------- | ------------------------------------------------------------------------------------------------- |
| Backend API | AWS EC2 + PM2           | `https://api.zenithnode.duckdns.org/api/v1`                                                       |
| Frontend    | AWS S3 (static website) | [trip-planner-zenithnode](http://trip-planner-zenithnode.s3-website-ap-southeast-2.amazonaws.com) |
| Database    | MongoDB Atlas           | Cloud-hosted                                                                                      |


**Pipeline (`deploy.yml`):** runs backend and frontend tests on every PR and push to `main`; on push only, deploys backend (EC2 `git reset` to `origin/main`, PM2 restart), runs Newman, builds the React app, syncs to S3, then runs Playwright against the live URL (requires repo secrets such as `ZENITHNODE_URL` and test credentials).

---

## Branch Strategy


| Branch           | Purpose                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------- |
| `main`           | Production — deploys automatically on push after all tests pass; PR + reviewer required |
| `Test-Branch`    | Integration — Jest runs on every PR via `frontend-tests.yml`                            |
| `develop-<name>` | Individual feature branches                                                             |


Changes flow from `develop-<name>` to `Test-Branch` to `main`. Direct pushes to `main` are blocked.