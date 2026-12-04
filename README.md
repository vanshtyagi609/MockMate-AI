# MockMate AI

A MERN job-search and application-management SaaS MVP with a provider-based job discovery engine.

## Features

- JWT registration and login
- Responsive premium dashboard
- PDF resume upload and AI-powered resume analysis (local demo analysis without a provider key)
- Demo and provider-ready job discovery
- Saved jobs and application Kanban
- Application status history
- Gemini or OpenAI career assistant, job matching, and application drafts (clearly labeled demo fallback without a provider key)
- SmartRecruiters public posting feeds managed from an administrator-only company directory
- Per-user resume-based match ranking, search preferences, source status, and high-match notifications
- Analytics and settings

## Deploy

The repository includes a Render Blueprint for the API (`render.yaml`) and a Vercel SPA fallback (`frontend/vercel.json`).

1. Import this repository into Vercel and set **Root Directory** to `frontend`. Deploy once to get the production site URL.
2. In Render, create a new Blueprint from this repository. When prompted, set `MONGODB_URI` to your MongoDB Atlas connection string and `CORS_ORIGIN` to the Vercel production URL. Keep both values private. Render generates `JWT_SECRET`; add `GEMINI_API_KEY` if you want provider-powered resume analysis and chat.
3. After the Render API is live, set Vercel's `VITE_API_URL` environment variable to `https://<your-render-service>.onrender.com/api`, then redeploy the frontend.
4. Verify the API at `https://<your-render-service>.onrender.com/api/health`, then test registration, resume upload, and job matching on the Vercel site.

The Render free instance may sleep when idle, so the first API request can take longer. Ensure your Atlas network access rules allow connections from the Render service; avoid exposing database credentials or API keys in source control.

## Run locally

1. Install MongoDB or provide a reachable MongoDB instance.
2. Copy `backend/.env.example` to `backend/.env` and set `JWT_SECRET` and `MONGODB_URI`. To use Gemini, set `GEMINI_API_KEY`; `AI_PROVIDER` defaults to `gemini`, `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`, and `GEMINI_EMBEDDING_MODEL` defaults to `gemini-embedding-001`. Alternatively, set `AI_PROVIDER=openai` and configure `OPENAI_API_KEY`. OpenAI is never selected implicitly.
3. The sample environment configures three public SmartRecruiters company boards and syncs up to 25 postings per board per run. Administrators can add or manage more sources from **Company sources**. Set `JOB_SYNC_INTERVAL_MINUTES=30` to control background refreshes.

   The job feed uses the official SmartRecruiters Posting API. It does not scrape Naukri, Wellfound, or other job boards.

   Demo listings are disabled by default. To show clearly labeled development-only sample listings, set `JOBS_DEMO_MODE=true` while `NODE_ENV` is not `production`.
4. Install dependencies:

   ```powershell
   npm run install:all
   ```

5. Start both applications:

   ```powershell
   npm run dev
   ```

- Frontend: http://localhost:5173
- API: http://localhost:5000

Without an AI provider key, resume analysis and job matching use a local, transparent rules-based fallback and AI chat/drafts are labeled demo responses. If the selected provider returns HTTP 429 due to rate limiting or quota, chat falls back to a clearly labeled demo response. With Gemini or OpenAI configured, resume text is sent to the selected provider for analysis and embeddings used by the deterministic weighted match score; raw model-generated match percentages are not used. Embeddings are regenerated when switching providers so vectors from different models are never compared. AI output is advisory and applications/messages are never sent automatically.

The server refreshes configured boards on startup and periodically in-process. Use the job discovery page's **Refresh sources** action for a manual refresh. The sync interval has a 5-minute minimum and a 30-minute default. For multi-instance production deployments, run the scheduler as a single worker or add a distributed queue/lock before scaling the API horizontally.

### SmartRecruiters admin directory setup

SmartRecruiters does not provide a global public company search index. After signing in as an administrator, open **Company sources** in the sidebar to validate and add SmartRecruiters career-page URLs or company identifiers. The connector checks the official Posting API and saves only identifiers that return a valid postings response. Administrators can edit, deactivate, manually sync, and inspect per-company synchronization status. Active registered boards are also synchronized by the existing periodic background scheduler.

The `CompanySource` MongoDB collection and its unique provider/identifier index are created automatically by Mongoose when the server starts; no separate schema migration command is required. Existing `SMARTRECRUITERS_COMPANIES` and prior `SmartRecruitersCompany` records remain supported as legacy sources during transition. Add those identifiers in the admin directory before removing the legacy environment entries. Once the matching directory records exist, they take precedence over legacy configuration, including when a managed company is deactivated.

To grant administrator access, register a normal user account, then promote that account using MongoDB shell with the account's email:

```javascript
db.getSiblingDB("mockmate").users.updateOne(
  { email: "admin@example.com" },
  { $set: { role: "admin" } }
)
```

Replace `mockmate` with the database name in your `MONGODB_URI` if different. Sign out and back in (or reload the session) to refresh the role displayed in the dashboard. Never expose the admin role as a public registration option.

The company discovery panel accepts career-page URLs collected from permitted public sources, validates them through SmartRecruiters, and requires admin approval before registration. It does not claim to search the web or invent companies: SmartRecruiters has no documented global company-discovery endpoint. Enter the company name only when it is available from a trusted source or the API response.

The connector uses the official [Posting API](https://developers.smartrecruiters.com/docs/posting-api) and [endpoints reference](https://developers.smartrecruiters.com/docs/endpoints):

- `GET /v1/companies/{companyIdentifier}/postings` with `q`, `offset`, `limit`, and supported `city`, `region`, `country`, and `department` filters.
- `GET /v1/companies/{companyIdentifier}/postings/{postingId}` to enrich listing data such as description and the original application URL.

Public postings work without credentials where permitted. If your SmartRecruiters access requires a credential, put an authorized API key in `SMARTRECRUITERS_API_KEY`; it is sent only as `X-SmartToken` by the backend. SmartRecruiters notes API keys can grant broad access to an organization's resources, so do not use a key unless authorized, keep it out of source control, and prefer the least-privileged supported credential. No application submissions are performed by this connector.

Set `SMARTRECRUITERS_PAGE_LIMIT` (maximum 100) and `SMARTRECRUITERS_MAX_PAGES` to control request size and the per-company sync cap. If a sync reaches its page cap, it keeps the fetched postings, reports a partial sync, and leaves unseen jobs unchanged. If a company endpoint fails, its error is reported and unseen jobs are not marked expired.

Run provider tests with:

```powershell
npm test --prefix backend
```
