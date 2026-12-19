# NEMO — Everyday Money & AI Financial Companion

NEMO is a personal finance companion that helps you understand your monthly cash flow, track income and expenses, manage category budgets and savings goals, and get grounded everyday spending guidance from **Nemo**, your AI companion.

## Features

- **Dashboard & Daily Safe-to-Spend**: Real-time summary of effective monthly income, actual vs. estimated baseline provenance, spending breakdown donut chart, recurring subscriptions, savings coin jar progress, and daily briefing insights.
- **Activity Ledger (Income & Expenses)**:
  - Add, edit, and delete expenses and income entries with strict client- and database-side validation (`parseMoneyInput`, ISO dates, IDs, bounds).
  - Natural-language quick entry (e.g. `"$14.50 iced coffee"`) parsed automatically via server-side Gemini AI.
  - Database-first persistence: UI state, modals, and success feedback only update after Firestore or local browser storage writes succeed.
  - Time period (`week`, `month`, `last_month`, `all`) and category filters.
- **Nemo AI Companion (Streaming Chat)**:
  - Server-sent events (SSE) streaming chat grounded directly in your recorded income, expenses, budgets, subscriptions, and goals.
  - Multi-turn conversation threads with history management and one-tap suggested ledger actions (`add_expense`, `add_income`, `add_goal_saving`).
  - Clean inline text formatting and persistent error visibility above the composer.
- **"Should I Buy This?" Purchase Check**: Evaluates a prospective purchase against your remaining balance and daily safe-to-spend with the option to log it or skip and deposit the amount into a savings goal.
- **Budgets & Savings Goals**: Overall monthly spending cap, per-category budget limits with pacing indicators, and savings goal jars with quick coin-boost actions.
- **Guided Onboarding (Manual & Voice)**:
  - Resumable multi-step setup covering goals, monthly income, recurring bills, optional bank statement upload (PDF, CSV, or image), and savings targets.
  - Voice onboarding flow with audio transcription, structured extraction, and optional spoken replies.
- **Authentication & Sample Profile**:
  - Firebase Authentication with Google sign-in and email verification checks enforced in both app logic and Firestore security rules.
  - Local Sample Profile mode persisted to browser `localStorage` for trying the app offline without signing in.
- **Notifications, Settings & PWA**:
  - Spending limit, budget, goal, and summary alerts with browser notifications and haptics support.
  - Light and dark themes, multi-currency support (`USD`, `EUR`, `GBP`, `INR`, `CAD`, `AUD`), JSON export, conversation management, and installable PWA manifest.

## Tech Stack

- **Frontend**: React 19, TypeScript, React Native Web, Expo modules (`expo-document-picker`, `expo-haptics`, `expo-notifications`), Tailwind CSS v4, Lucide icons, Vite 8 (`vite-plugin-pwa`)
- **Backend**: Express + TypeScript (`server.ts`) mounting Vite middlewares in development and serving static assets in production
- **AI**: `@google/genai` (Interactions API) called exclusively server-side with automatic rate-limit fallback (`gemini-4-hydrogen` → `gemini-3.5-flash-lite`) and transient-error retry
- **Auth & Database**: Firebase Authentication & Cloud Firestore (`firestore.rules`)

## Project Structure

```text
├── server.ts                          # Express server + Gemini AI API routes + Vite dev middleware
├── vite.config.ts                     # Vite, React Native Web shims, Tailwind v4, and PWA config
├── firestore.rules                    # Verified-owner Firestore security rules & schema checks
├── firebase-blueprint.json            # Firestore data model blueprint
├── index.html                         # HTML entry point & fonts
├── public/                            # Static icons, PWA assets, notification service worker
└── src/
    ├── App.tsx                        # App shell, auth gates, database-first workspace state
    ├── main.tsx                       # React root mount
    ├── index.css                      # Tailwind CSS entry & animations
    ├── types.ts                       # Shared domain types & financial summary calculations
    ├── shims/
    │   └── react-native-web.ts        # TurboModuleRegistry compatibility shim
    ├── utils/
    │   └── financeValidation.ts       # Money/date/ID parsers, draft validators & readable errors
    ├── services/
    │   ├── firebase.ts                # Firebase app, Auth, and Firestore initialization
    │   ├── storage.ts                 # Firestore CRUD & localStorage demo persistence
    │   ├── sampleData.ts              # Sample profile dataset
    │   └── hapticsAndNotifications.ts # Haptic feedback & web notification helpers
    └── components/
        ├── WelcomeScreen.tsx          # Landing screen
        ├── AuthScreen.tsx             # Sign-in / Sample Profile screen
        ├── OnboardingFlow.tsx         # Manual, voice, and statement-parsing onboarding
        ├── DashboardView.tsx          # Main dashboard, donut chart, goals & briefings
        ├── ActivityView.tsx           # Expense & income ledger with quick-add & modals
        ├── NemoChatView.tsx           # Streaming AI companion & conversation history
        ├── BudgetsView.tsx            # Category budgets & savings goal jars
        ├── ModalsAndSettings.tsx      # Quick log, purchase check, alerts & settings modals
        └── NemoCharacter.tsx          # Animated Nemo companion character
```

## API Routes

All AI routes run server-side in `server.ts`:

| Method | Route | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health check |
| `POST` | `/api/ai/chat` | Streaming SSE financial companion chat |
| `POST` | `/api/ai/parse-expense` | Parse plain-English expense or income entry |
| `POST` | `/api/ai/parse-statement` | Extract transactions from PDF, CSV, or image statements |
| `POST` | `/api/ai/voice-onboard` | Transcribe voice input, extract onboarding fields & synthesize reply |
| `POST` | `/api/ai/purchase-check` | Evaluate affordability of a prospective purchase |
| `POST` | `/api/ai/insights` | Generate daily briefing and spending insights |

## Environment Variables

Copy `.env.example` to `.env` for local development (never commit real secrets):

```env
GEMINI_API_KEY="MY_GEMINI_API_KEY"
APP_URL="MY_APP_URL"
```

## Local Development

```bash
# Install dependencies
npm install

# Run the Express + Vite development server on port 3000
npm run dev

# Type-check with TypeScript
npm run lint

# Build the production frontend bundle
npm run build
```

## Security Notes

- Gemini API requests are strictly handled on the server via `process.env.GEMINI_API_KEY`.
- Firestore access in `firestore.rules` is locked down to authenticated, email-verified document owners (`request.auth.uid == userId && request.auth.token.email_verified == true`) with strict field, type, enum, length, and timestamp validation.
