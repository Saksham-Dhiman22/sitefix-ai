# SiteFix AI — AI Website Audit & Conversion Optimization Platform

SiteFix AI is a full-stack SaaS web application that audits any public website across **SEO**, **Performance**, **User Experience**, **Accessibility**, and **Conversion Optimization**, combining deterministic HTML diagnostics with server-side Gemini AI recommendations and branded PDF exports.

## Architecture & Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Query (`@tanstack/react-query`), React Router, `jsPDF`
- **Backend:** Express (`server.ts`), `cheerio` HTML parser, SSRF-protected `fetch` crawler, sliding-window rate limiter
- **AI Analysis:** `@google/genai` (default model `gemini-2.5-flash`, configurable with `GEMINI_MODEL`) with automatic fallback to clearly labeled deterministic analysis when `GEMINI_API_KEY` is omitted
- **Database & Auth:** Supabase Authentication & PostgreSQL with Row Level Security (`supabase/schema.sql`)
- **Billing:** Stripe Checkout, Customer Portal, and verified Stripe Webhook handler (`/api/webhooks/stripe`)

---

## 1. Environment Variables

Copy `.env.example` to `.env` and configure the variables for your deployment:

| Variable | Required | Exposure | Purpose |
| --- | --- | --- | --- |
| `SUPABASE_URL` | Yes (for auth/DB) | Server & `/api/config/public` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Yes (for auth/DB) | Server & `/api/config/public` | Supabase anonymous public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes (for auth/DB) | **Server-only** | Verifies JWTs, enforces quotas, updates Stripe subscriptions |
| `GEMINI_API_KEY` | Optional | **Server-only** | Enables AI summaries, title/meta rewrites, and roadmaps |
| `GEMINI_MODEL` | Optional | Server-only | Gemini model name; defaults to `gemini-2.5-flash` |
| `STRIPE_SECRET_KEY` | Optional | **Server-only** | Enables Pro ($19/mo) & Agency ($49/mo) checkout |
| `STRIPE_WEBHOOK_SECRET` | Optional | **Server-only** | Verifies `/api/webhooks/stripe` webhook signatures |
| `STRIPE_PRO_PRICE_ID` | Optional | **Server-only** | Stripe recurring Price ID for Pro plan |
| `STRIPE_AGENCY_PRICE_ID` | Optional | **Server-only** | Stripe recurring Price ID for Agency plan |
| `APP_URL` | Recommended | Server | Public base URL used for Stripe redirect URLs |

> **Security note:** Never prefix `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `STRIPE_SECRET_KEY`, or `STRIPE_WEBHOOK_SECRET` with `VITE_`.

---

## 2. Supabase Database Setup

1. Create a new Supabase project.
2. Open the **SQL Editor** in your Supabase dashboard and execute the entire contents of `supabase/schema.sql`.
3. This creates the following tables with **Row Level Security (RLS)** enabled:
   - `profiles` (linked to `auth.users`)
   - `websites` (user-scoped saved & client websites)
   - `audits` (persisted 5-category audit reports, findings, and resolved finding IDs)
   - `subscriptions` (read-only for authenticated users; updated exclusively server-side via Stripe webhooks)
   - `audit_usage` (monthly quota tracking; read-only for authenticated users; incremented server-side)
4. In Supabase **Authentication -> URL Configuration**, add your site URL and redirect URLs (e.g., `http://localhost:3000/app` and `http://localhost:3000/reset-password`).

---

## 3. Stripe Billing Setup (Optional)

1. Create two recurring monthly products/prices in Stripe: **Pro ($19/month)** and **Agency ($49/month)**.
2. Set `STRIPE_SECRET_KEY`, `STRIPE_PRO_PRICE_ID`, `STRIPE_AGENCY_PRICE_ID`, and `STRIPE_WEBHOOK_SECRET`.
3. Configure a Stripe webhook endpoint pointing to `https://<your-domain>/api/webhooks/stripe` listening for:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_failed`

---

## 4. Local Development & Production Build

```bash
# Install dependencies
npm install

# Run development server (Express + Vite middleware on port 3000)
npm run dev

# Type check
npm run lint

# Build production frontend bundle
npm run build

# Start production server
npm start
```

---

## 5. Security Safeguards Implemented

- **SSRF Protection (`server/security.ts`):** Enforces `http:` / `https:` schemes, blocks embedded credentials and non-standard ports, resolves DNS A/AAAA records before connecting, blocks loopback, RFC1918 private networks, link-local / cloud metadata (`169.254.169.254`), and CGNAT ranges, and re-validates every manual redirect hop (max 5 hops).
- **Resource Limits:** Enforces a 12-second fetch timeout, 2.5 MB HTML size cap, HTML content-type enforcement, and sliding-window IP/user rate limiting.
- **Prompt Injection Defense:** Strips control characters and HTML scripts/styles, truncates untrusted text excerpts, and isolates webpage content inside `<untrusted_website_data>` tags.
- **Authorization & Quotas:** Every `/api/*` workspace endpoint verifies the Supabase Bearer JWT, scopes queries to `auth.uid()` / `user_id`, and enforces monthly audit quotas server-side.

## 6. First-Run Feature Checklist

Before testing the app, configure the server environment variables (not just browser variables): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Add `GEMINI_API_KEY` for AI analysis. Stripe is optional until checkout is enabled; if Stripe values are missing, paid checkout should report that billing is not configured rather than silently changing a user's plan.

After deploying the Node/Express server, visit `/api/health`. Confirm `supabaseConfigured` and `supabaseTablesReady` are `true`. `geminiConfigured` and `stripeConfigured` are only true when their respective keys are set. If the tables check is false, run the full `supabase/schema.sql` in Supabase SQL Editor. In Supabase Auth URL Configuration, set the deployed site URL and allowed redirect URLs.

The application requires a persistent Node.js server (Express + Vite middleware / production static frontend). A static-only hosting configuration will not run the `/api/*` backend routes. Use a Node-compatible host or configure serverless adapters before deploying to static-only Netlify hosting.
