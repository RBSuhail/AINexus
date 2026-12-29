# AI Nexus

AI Nexus is an in-progress, multi-tenant LLM gateway and observability platform. The first checkpoint contains a FastAPI identity and tenancy foundation, PostgreSQL migration, and a React/Mantine onboarding shell. Gateway inference and observability are not yet implemented.

## Run the current checkpoint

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

Open `http://localhost:5173` to register, create an organization, and create a project. API docs are at `http://localhost:8000/docs`.

## Verify

```bash
cd backend
uv run ruff check .
cd ../frontend
bun run lint
bun run build
```

Both lockfiles are present and frozen installs passed. The AI Nexus database on port 5433 accepted a direct asyncpg connection, and Alembic revision `0001` was applied and verified. Docker CLI inspection remains denied from this execution environment, so container health status was not verified through Docker. Port 5432 belongs to the separate `demo-api` service and was not changed.

## Current API

- `POST /api/v1/auth/register` and `/auth/login`: short-lived JWT access token.
- `POST/GET /api/v1/organizations`: authenticated organization creation and listing.
- `POST/GET /api/v1/organizations/{organization_id}/projects`: membership-gated project access.
- `GET /health/live`: process liveness.
- `GET /health/ready`: database readiness.

The current authentication slice does not include refresh tokens, invitations, login rate limiting, or gateway API keys. These are pending requirements, not production-ready behavior.
