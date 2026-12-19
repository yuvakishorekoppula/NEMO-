# NEMO — Production Deployment & PWABuilder Android Packaging Guide

This guide covers deploying the full-stack NEMO app (React PWA + Express API) over HTTPS on **Google Cloud Run**, configuring **Firebase**, and packaging an **Android APK / AAB** with **PWABuilder**.

---

## 1. Prerequisites

- Google Cloud project with billing enabled and `gcloud` CLI authenticated
- Existing Firebase project: `solid-league-x6t0w`
- Firestore database ID: `ai-studio-c92b87ba-9275-431e-8b89-bf40e357832e`
- Gemini API key (`GEMINI_API_KEY`)

---

## 2. Environment Variables

Set these on your Cloud Run service (never commit secrets or prefix `GEMINI_API_KEY` with `VITE_`):

| Variable | Required | Description |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | Yes | Server-side key for `/api/ai/*` routes (use Cloud Run Secret Manager) |
| `NODE_ENV` | Yes | Set to `production` (already set in `Dockerfile`) |
| `PORT` | Auto | Cloud Run injects `PORT=8080` automatically |
| `APP_URL` | Recommended | Your final HTTPS Cloud Run URL (used for CORS allowlist) |
| `ALLOWED_ORIGINS` | Optional | Comma-separated extra origins if hosting frontend/API separately |
| `VITE_API_BASE_URL` | Optional (build-time) | Leave empty for single-service Cloud Run hosting (same-origin `/api/*`) |

---

## 3. Deploy to Google Cloud Run (HTTPS)

From the project root:

```bash
# 1. Authenticate and choose your GCP project
gcloud auth login
gcloud config set project YOUR_GCP_PROJECT_ID

# 2. Deploy straight from source using the included Dockerfile
gcloud run deploy nemo-app \
  --source . \
  --region asia-east1 \
  --allow-unauthenticated \
  --port 8080 \
  --set-env-vars "NODE_ENV=production" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

After deployment, grab the service URL (`https://nemo-app-xxxx.a.run.app`) and set `APP_URL`:

```bash
gcloud run services update nemo-app \
  --region asia-east1 \
  --update-env-vars "APP_URL=https://YOUR_SERVICE_URL.a.run.app"
```

Verify the live deployment:
- `GET https://YOUR_SERVICE_URL.a.run.app/api/health` → `{ "ok": true, "service": "nemo-api", "environment": "production", "aiConfigured": true, ... }`
- `GET https://YOUR_SERVICE_URL.a.run.app/manifest.webmanifest` → valid JSON manifest
- `GET https://YOUR_SERVICE_URL.a.run.app/sw.js` → compiled service worker

---

## 4. Firebase Console Post-Deploy Setup

1. Open **Firebase Console** → project `solid-league-x6t0w` → **Authentication** → **Settings** → **Authorized domains**.
2. Click **Add domain** and add your exact Cloud Run hostname (without `https://`), e.g. `nemo-app-xxxx.a.run.app`, plus any custom domain.
3. Verify **Google** sign-in provider is enabled under **Authentication → Sign-in method**.
4. Review and deploy `firestore.rules` before launching broadly to users.

---

## 5. Package as Android APK / AAB with PWABuilder

1. Go to [https://www.pwabuilder.com](https://www.pwabuilder.com).
2. Enter your deployed HTTPS URL (must be publicly reachable — **do not** use `localhost` or an authenticated preview URL).
3. Run the audit and confirm:
   - Manifest valid (`NEMO — Money Companion`, `short_name: NEMO`, `display: standalone`, `id: /`, `start_url: /`, `scope: /`)
   - Icons valid (`192×192` any, `512×512` any, `512×512` maskable)
   - Service worker detected with offline fallback & `/api/*` bypass
   - Served over HTTPS
4. Click **Package for stores** → **Android** → **Generate Package**:
   - **Package ID**: e.g. `com.nemo.moneycompanion`
   - **App name**: `NEMO`
   - **Signing key**: Create a new signing key in PWABuilder (recommended for first release) and **back up `signing.keystore`, passwords, and key alias securely**.
5. Download the generated ZIP:
   - Use the **`.apk`** for direct sideload testing on an Android phone.
   - Use the **`.aab`** (Android App Bundle) for uploading to **Google Play Console**.

---

## 6. Remove the Browser Address Bar (Digital Asset Links)

To run NEMO as a full-screen Trusted Web Activity (TWA) with no Chrome URL bar, host `assetlinks.json` at:

`https://YOUR_SERVICE_URL.a.run.app/.well-known/assetlinks.json`

Use the **exact SHA-256 fingerprint** from `assetlinks.json` inside your PWABuilder download ZIP (and later from Google Play Console → App integrity → App signing key certificate):

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.nemo.moneycompanion",
      "sha256_cert_fingerprints": [
        "REPLACE_WITH_YOUR_REAL_SHA256_FINGERPRINT"
      ]
    }
  }
]
```

Save it at `public/.well-known/assetlinks.json`, rebuild, and redeploy. Never commit or publish a placeholder fingerprint.
