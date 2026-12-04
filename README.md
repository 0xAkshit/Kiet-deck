# KIET Deck · CyberVidya Companion

A mobile-responsive full-stack web companion for KIET Group of Institutions students to track CyberVidya ERP attendance, check today's class-by-class bunk advice, simulate trips, and view timetables, exam datesheets, results, and hall tickets.

## Deploying Live (Vercel or Render)

### Option A: Vercel (Serverless + Static)
`vercel.json` and `api/index.js` are already configured with stateless encrypted cookie sessions:
1. Push this project to GitHub (`.env` is gitignored).
2. Import the repository in [Vercel](https://vercel.com) (Build Command: `npm run build`, Output Directory: `dist`).
3. Add Environment Variables: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and optionally `SESSION_SECRET`.
4. Add `https://<your-vercel-app>.vercel.app/api/auth/google/callback` to Google Cloud **Authorized redirect URIs**.

### Option B: Render / Railway (Node Web Service)

Because CyberVidya requires server-side proxying (`Origin`/`Referer` headers + AES credential encryption) and optional Google OAuth callbacks, deploy as a **Node Web Service** (free tier on [Render](https://render.com) or [Railway](https://railway.app)):

1. Push this project to a GitHub repository (`.env` is gitignored).
2. Create a new **Web Service** on Render (or use `render.yaml` Blueprint):
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
3. Add Environment Variables:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
   - *(Optional)* `GOOGLE_REDIRECT_URI=https://<your-domain>/api/auth/google/callback` (auto-detected from request host if omitted)
4. In **Google Cloud Console → Google Auth Platform**:
   - **Clients:** Add `https://<your-domain>/api/auth/google/callback` to Authorized Redirect URIs.
   - **Branding:** Add your live homepage (`https://<your-domain>/`), Privacy Policy (`https://<your-domain>/privacy`), and Terms (`https://<your-domain>/terms`).
   - **Verification Center:** Submit for verification (note: `gmail.readonly` is a Restricted Scope, so public verification requires domain ownership + privacy policy + demo video + CASA security assessment; unverified apps work up to the 100-user cap).
