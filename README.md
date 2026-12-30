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

Open `http://localhost:5173` to register, create an organization, and create a project. Sign in again or reload the page to return to saved organizations and projects. API docs are at `http://localhost:8000/docs`.

## Verify

```bash
cd backend
uv run ruff check .
uv run mypy app
cd ../frontend
bun run lint
bun run build
```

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

SQLModel is the shared modeling API for database tables and HTTP schemas. Organization and project models declare their fields directly. Public schemas expose the fields each endpoint returns. Routes receive their services through FastAPI dependency providers. Constructors make the service and repository dependencies explicit. Each request shares one async session across its repositories. Services decide when to commit or roll back. Project and invitation queries include the caller's identity when authorizing writes.

## Current API

- `POST /api/v1/auth/register` and `/auth/login` return a 15-minute bearer access token and set an HttpOnly refresh cookie.
- `POST /api/v1/auth/refresh` rotates the cookie. Refresh sessions expire after 30 days, and reuse of a rotated token revokes its session.
- `POST /api/v1/auth/logout` revokes the refresh session and clears the cookie. Issued access tokens expire on their normal schedule.
- `POST/GET /api/v1/organizations` creates or lists the caller's organizations and includes the caller's role.
- `POST/GET /api/v1/organizations/{organization_id}/projects` allows members to list projects. Owners, admins, and developers can create them.
- `POST /api/v1/organizations/{organization_id}/invitations` allows owners and admins to create a single-use code tied to an email. Owners can invite admins, developers, and viewers. Admins can invite developers and viewers. Share the code privately with the recipient, who can sign in and redeem it at `POST /api/v1/invitations/accept` within seven days.
- `GET /health/live` and `GET /health/ready` report process liveness and database readiness.

Login allows up to five attempts per email and 30 per client address in a five-minute window. Behind a reverse proxy, configure Uvicorn to trust forwarded addresses only from that proxy. Serve the UI and API from the same HTTPS origin and keep `REFRESH_COOKIE_SECURE=true` outside local HTTP development.
