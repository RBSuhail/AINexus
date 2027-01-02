# AI Nexus

AI Nexus is an in-progress, multi-tenant LLM gateway and observability platform. It includes FastAPI authentication, organization roles, and a React/Mantine workspace for managing organizations and projects.

## Run locally

Requirements: Python 3.12+, uv 0.14+, Bun 1.5.0, package registry access, and the dedicated AI Nexus PostgreSQL instance on `127.0.0.1:5433`. Keep its credentials in `~/.config/ai-nexus/db.env` with `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB`; the backend reads this file through Pydantic Settings. Copy `.env.example` to `backend/.env` and replace `JWT_SECRET` with a local random value of at least 32 characters. No database password belongs in the repository.

```bash
cp .env.example backend/.env
docker compose up -d redis
cd backend
uv sync --locked
uv run alembic upgrade head
uv run uvicorn app.main:app --reload
```

In another terminal:

```bash
cd frontend
bun install --frozen-lockfile
bun run dev
```

Open `http://localhost:5173` to register and join a team with an invitation code. To provision the first organization, follow [Employee onboarding](#employee-onboarding). Sign in again or reload the page to return to saved organizations and projects. API docs are at `http://localhost:8000/docs`.

## Verify

```bash
cd backend
uv run ruff check .
uv run mypy app
cd ../frontend
bun run lint
bun run build
```

### Audit the frontend with Lighthouse

Keep the backend running and use the built frontend for performance audits:

```bash
cd frontend
bun run build
bun run preview
```

Use the preview URL printed by Vite, sign in, and open the screen you want to audit. Compare runs with the same page, device profile, and throttling. The development server includes source and tooling that are absent from the production build.

## Frontend structure

- `src/components/` holds shared tables, page headers, dialogs, and feedback UI.
- `src/hooks/useApi.js` owns the SuperAgent request handler, HTTP methods, API groups, and in-memory session refresh. Use `useApi` for form actions and TanStack Query for shared server data. The same-origin base path defaults to `/api/v1` and can be configured with `VITE_API_BASE_URL`.
- `src/workspace/` holds the authenticated shell. Gateway, prompt, and evaluation code lives in its corresponding feature folder.

## Backend structure

| Package | Responsibility |
| --- | --- |
| `app/api` | Route handlers and router registration |
| `app/http` | Cookies, HTTP authentication, error handlers, and response formatting |
| `app/dependencies` | FastAPI providers for services, repositories, and request-scoped sessions |
| `app/schemas` | SQLModel request and response schemas |
| `app/services` | Service classes for business rules, authorization, and transaction boundaries |
| `app/repositories` | Repository classes for async SQLAlchemy queries and tenant-scoped writes |
| `app/models` | SQLModel table mappings registered with Alembic |
| `app/database` | PostgreSQL connection configuration, async sessions, and the transaction interface |
| `app/core` and `app/utils` | Settings, shared roles and errors, and security and time helpers |

SQLModel is the shared modeling API for database tables and HTTP schemas. Alembic revisions apply database changes. The SQLModel table names and constraints describe the target schema for ORM queries and Alembic comparisons. Organization and project models declare their fields directly. Public schemas expose the fields each endpoint returns. Routes receive their services through FastAPI dependency providers. Constructors make the service and repository dependencies explicit. Each request shares one async session across its repositories. Services decide when to commit or roll back. Project and invitation queries include the caller's identity when authorizing writes.

## Current API

- `POST /api/v1/auth/register` and `/auth/login` return a 15-minute bearer access token and set an HttpOnly refresh cookie.
- `POST /api/v1/auth/refresh` rotates the cookie. Refresh sessions expire after 30 days, and reuse of a rotated token revokes its session.
- `POST /api/v1/auth/logout` revokes the refresh session and clears the cookie. Issued access tokens expire on their normal schedule.
- `POST/GET /api/v1/organizations` creates or lists the caller's organizations and includes the caller's role.
- `POST/GET /api/v1/organizations/{organization_id}/projects` allows members to list projects. Owners, admins, and developers can create them.
- `POST /api/v1/organizations/{organization_id}/invitations` allows owners and admins to create a single-use code tied to an email. Owners can invite admins, developers, and viewers. Admins can invite developers and viewers. Share the code privately with the recipient, who can sign in and redeem it at `POST /api/v1/invitations/accept` within seven days.
- `GET /health/live` and `GET /health/ready` report process liveness and database readiness.

Login allows up to five attempts per email and 30 per client address in a five-minute window. Behind a reverse proxy, configure Uvicorn to trust forwarded addresses only from that proxy. Serve the UI and API from the same HTTPS origin and keep `REFRESH_COOKIE_SECURE=true` outside local HTTP development.


## Offline gateway

Organization owners and admins can issue, list, and revoke project keys in the workspace. A key secret is displayed once. Use it in the playground or pass it as the bearer credential to the gateway. The key determines the organization and project for the request.

`POST /api/v1/organizations/{organization_id}/projects/{project_id}/api-keys` issues a key. `GET` on the same path lists key metadata. `DELETE /api/v1/organizations/{organization_id}/projects/{project_id}/api-keys/{key_id}` revokes a key.

The local `nexus-mock` model returns deterministic text without a network provider. It supports text chat and server-sent events through `POST /v1/chat/completions`. Mock usage counts whitespace-separated tokens for development purposes.

```bash
curl --no-buffer http://localhost:8000/v1/chat/completions \
  -H "Authorization: Bearer $NEXUS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"nexus-mock","messages":[{"role":"user","content":"Hello"}],"stream":true}'
```


## Opt-in live providers

The gateway defaults to `nexus-mock`. To configure a live provider, first set a persistent Fernet key as `PROVIDER_ENCRYPTION_KEY` in the backend's secret configuration. Generate it once and keep it with your other deployment secrets. For a local shell, run this from `backend` before starting the server.

```bash
export PROVIDER_ENCRYPTION_KEY="$(uv run python -c 'from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())')"
```

An organization owner or admin can enter an OpenAI, Anthropic, Gemini, or Groq API key and upstream model under **Live providers**. Saving a new configuration leaves live calls disabled unless **Enable** is selected. Provider credentials are encrypted before storage and excluded from HTTP responses. To change the configuration without replacing the key, leave the key field blank.

`GET /v1/models` lists `nexus-mock` and the enabled model IDs for the organization that owns the bearer project key. Live aliases are `openai/<model>`, `anthropic/<model>`, `gemini/<model>`, and `groq/<model>`. Use one of those aliases in a chat request or select it after **Load models** in the playground. Live requests send the conversation to the selected provider and use the configured provider account.

Owners and admins can also list configurations with `GET /api/v1/organizations/{organization_id}/providers` and save them with `PUT /api/v1/organizations/{organization_id}/providers/{provider}`. Submit the upstream `model`, the `enabled` flag, and an `api_key` when creating or rotating a credential.

For OpenAI, Gemini, and Groq, select individual models in **Providers → Configure**. The drawer shows backend text prices in USD per million tokens or **Price not configured**. Select **Enable provider requests** to make those choices available to that organization's project keys. The API accepts `selected_models`, a list of upstream model IDs from the provider's catalog and the configured custom model. An empty list enables no models. Existing configurations keep their previous selections until edited. The backend adds any missing default price records for selected catalog models and preserves rates already saved under **Billing → Model pricing**. Anthropic continues to use its configured model.

## Project routing and rate limits

Organization owners and admins can choose a primary model and an optional fallback under **Project routing**. In the playground, reload the model list and select `nexus-auto`. API clients can send `"model": "nexus-auto"` to the chat endpoint. The gateway tries the fallback once on network errors, timeouts, upstream rate limits, provider quota or billing errors, or upstream server errors before the first response event. Successful routed responses use the `nexus-auto` alias.

Organization owners and admins can set a project's **Chat rate limit** under **Project routing**. Enter a positive requests-per-minute limit, enter `0` to turn it off for the project, or leave it empty to inherit the server default. Set the optional server default with `GATEWAY_REQUESTS_PER_MINUTE` in `backend/.env`. Project changes take effect on subsequent requests.

To enforce limits locally, start Redis with `docker compose up -d redis`. Set `REDIS_URL` if Redis is hosted elsewhere. All gateway instances must use the same Redis database and server default. All project keys share a 60-second window, and a fallback counts as part of the original request. Requests over the limit return HTTP 429 with `Retry-After`. If Redis is unavailable while a limit is enabled, chat requests return HTTP 503.

## Response cache and retries

Organization owners and admins can enable **Response cache** under **Project routing**. It is off by default. Set a retention time from 1 to 3,600 seconds to reuse successful replies for identical requests from the same gateway key. The cache supports JSON and streaming when a model is selected directly. It stores replies in Redis without storing the request prompt as a separate record. Responses replay the original token counts. Cache hits still count toward the project request limit.

API responses include `X-Nexus-Cache: HIT` or `MISS` when caching applies. Changing the cache settings, updating the provider configuration, or using a different project key prevents old entries from being reused. Existing entries expire according to their original retention time. The gateway continues to the provider if Redis cannot serve a cache entry.

If no fallback is available, the gateway retries a provider once for a failed connection or a connection timeout. It retries only before sending output and only when the HTTP client reports that it could not establish the connection.

## Project usage and organization budgets

Organization owners and admins can open **Project usage** after sending a chat request. Refresh the panel to see request status, latency, reported token counts, cache hits, and provider attempts. Token totals include cached replies. The history stores request metadata, model IDs, and sanitized error codes. It does not store prompts, replies, or API keys. The dashboard shows admitted chat requests, including budget rejections. **Usage & traces** searches recorded requests by model or request ID, filters by status, and paginates the selected period of up to 30 days. The timeline shows recorded provider attempts.

In **Organization billing**, save input and output prices in USD per million tokens for a configured live model. Each update creates a new price version. An attempt retains the price version that applied when it started. The dashboard calculates estimates from reported token counts and those configured rates. Mock and cached replies contribute no provider charges.

An optional monthly budget is shared across the organization's projects and resets at the start of each UTC month. Set a per-attempt reservation that covers the expected worst-case provider cost. The gateway reserves that amount atomically before contacting a live provider, including when it retries or falls back. With a budget enabled, the gateway blocks unpriced models and attempts that cannot be reserved. If usage is reported, the estimated charge replaces the reservation. If the charge is unknown, the reservation stays in the monthly total. Definite connection failures release the reservation.

The budget limits gateway authorizations based on configured prices and reservations. Actual provider invoices can differ because of missing usage, differences in billing rules, or an undersized reservation. Usage before pricing was configured may have no estimate. Set provider-side caps where an invoice ceiling is required.

## Employee onboarding

Employees sign in and use **Join an organization** with an invitation code. Organization owners and admins can open **Members** to see the roster, generate invitation codes, and revoke pending member invitations. Owners can also revoke pending admin invitations. The platform admin can only create organizations and issue first-owner invitations in the separate **Organization setup** portal. They have no organization membership or access to projects, keys, providers, billing, or usage. The invitee signs in with the invited email and accepts the code under **Join an organization**. An organization role does not grant permission to create another organization.

To set up the single platform administrator, run this from `backend` after applying migrations:

```bash
uv run python -m app.cli.bootstrap_platform_admin --email your-admin-login@example.com
```

Choose a new email and enter the password at the private prompt. The command will refuse to replace an existing administrator or elevate an existing login. For local setup with a generated password, pass `--credentials-file /path/to/new-private-file.json`. The file contains the login email, UUID, and password, and is created with owner-only permissions.

Sign in as that account to open **Organization setup**. Create a pending organization and generate its first owner invitation. Reissuing a code invalidates the previous one. When the recipient accepts, they become the first owner and setup closes. Existing organization owners keep their roles. Legacy platform memberships are removed by migration `0012`.

## Project prompts

Select a project and open **Prompts**. Owners, admins, and developers can create and edit drafts. Viewers can read templates and published versions. Use placeholders such as `{{customer_name}}` and enter sample values in **Template preview**. Preview renders in the browser without calling a provider.

Save a draft before publishing. Each changed publication creates a new version and preserves the earlier versions. Use **Compare with** to view two versions side by side. To reuse an older template, choose **Copy into draft**, then save and publish it as needed.

## Evaluation datasets

Open **Evaluations** in a project and create a dataset, then add test cases. Use variable names from your prompt template, such as `customer_name` for `{{customer_name}}`, and enter a sample value for each. Choose **Exact match** for an entire response, **Contains text** for a required passage, or **Valid JSON** for a response that must parse as JSON. Text checks preserve the exact case and whitespace you enter.

Owners, admins, and developers can manage datasets and cases. Viewers can read them. Use the Datasets tab to store cases and their expected responses.


### Run with the offline mock

Publish a template under **Prompts**. Then open **Evaluations → Runs**, select a dataset and the published version, and click **Run with mock**. For example, publish `Hello {{customer_name}}!` and run a case with `customer_name = Taylor`. The mock returns `Mock response: Hello Taylor!`, which passes a **Contains text** check for `Hello Taylor`.

Runs accept up to 50 cases. Recent runs show per-case pass, fail, or error results, token counts, and the mock output. Missing variables appear as case errors. Each saved run keeps the case inputs and expected results it used, so editing or deleting the dataset does not alter the run. Compare saved runs for the same prompt and dataset to inspect per-case verdicts and outputs. The comparison marks cases whose input or check changed. The mock exercises the workflow without measuring live model quality.

### Run with an enabled model

Under **Evaluations → Runs**, choose **Live model**. Enter a gateway key for the selected project, click **Load live models**, and select a model before running. Live runs follow project gateway rate limits and organization budgets. They skip the response cache so each run measures a fresh model response. A run can evaluate up to 10 cases within 45 seconds, with up to 1,024 output tokens per case. Model calls can incur charges.

For a worked example, use [the support ticket triage example](examples/evaluation-support-triage.json). Publish the prompt and enter the cases under **Datasets**. Use the same published version and unchanged dataset for each model. The exact-match cases include formatting in the score, and the valid-JSON case checks syntax only.

### Grade open-ended answers with a rubric

Choose **Rubric** when creating a case. Add one criterion per behavior to check, set the passing score, and mark any essential criteria as required. Each criterion is worth one point. A case passes only when it reaches the passing score and meets every required criterion.

Run the dataset with **Live model** and select a **Judge model**. The judge scores each criterion and returns a short reason. A malformed judgment is reported as an error. Keep the dataset, prompt version, and judge fixed when comparing candidate models. Judges can disagree and each judgment uses an additional provider call under the project's rate limit and organization budget.

Use the [beginner AI explanation example](examples/evaluation-ai-rubric.json) for a case that accepts equivalent wording and requires a correct definition.
