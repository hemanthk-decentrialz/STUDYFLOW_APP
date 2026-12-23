# Studyflow

I built Studyflow to answer two questions during a study session. What should I work on next, and how much time have I already put into it?

Today shows the next study block and upcoming deadlines. I can add a database midterm, split revision into several blocks, and start the next block from Today. The timer records time against that block, and Goals shows how much of the revision plan is done. I keep notes with their course so they are easy to find when I sit down to study.

## Try the workflow

1. Sign in and use **Today → Add your first course**. After saving the course, the planner opens with it selected.
2. Add a study block, or use **Today → Add a deadline** to plan several blocks for an exam or assignment.
3. Open the block in Focus. A 45-minute block can accumulate 25 minutes now and 20 minutes later. The block completes when the recorded time reaches 45 minutes.
4. Open **Planner → View a sample week** to see a filled-in agenda with fictional courses, deadlines, and focus history. It is a read-only preview.

The weekly agenda shows deadlines alongside timed blocks, with an inline **Move** action for unfinished sessions. The session form can schedule the same time each week for up to 12 weeks. I treat goal progress as time spent on the linked study plan. A finished revision plan still leaves the exam on the calendar.

## Run in Docker

Open Docker Desktop and run these PowerShell commands from the repository root. The first command block creates a local password once and preserves an existing environment file.

```powershell
if (-not (Test-Path -LiteralPath .env.docker)) {
    $password = (New-Guid).ToString("N")
    (Get-Content -LiteralPath .env.docker.example) -replace '^STUDYFLOW_DB_PASSWORD=.*$', "STUDYFLOW_DB_PASSWORD=$password" |
        Set-Content -LiteralPath .env.docker -Encoding ascii
}
```

```powershell
docker compose --env-file .env.docker up --build
```

| Service | Default address |
| --- | --- |
| Studyflow | [localhost:3000](http://localhost:3000) |
| Swagger | [localhost:8000/api/v1/docs](http://localhost:8000/api/v1/docs) |
| API readiness | [localhost:8000/api/v1/health](http://localhost:8000/api/v1/health) |

The Compose stack runs Next.js and Uvicorn in development mode. It watches the mounted source directories, so most edits appear without an image rebuild. Rebuild after changing dependencies or Dockerfile inputs. A production frontend build can be checked separately with `npm run build` from `frontend/`.

PostgreSQL runs inside Compose. On startup, the API waits for the database and runs Alembic through the current head, `0011`. The `postgres_data` volume gives this stack its own database. To change a host port, set `STUDYFLOW_WEB_PORT` or `STUDYFLOW_API_PORT` in `.env.docker` before starting Compose.

```powershell
docker compose --env-file .env.docker logs -f backend
docker compose --env-file .env.docker down
```

`down` preserves the database volume. Keep the original password with that volume. PostgreSQL uses `POSTGRES_PASSWORD` during database initialization.

## Run directly on Windows

The Docker images use Node.js 22, Python 3.14, and PostgreSQL 18. The backend declares Python 3.12 or newer. For the direct setup, start PostgreSQL and create a local database owned by an application login. Here is one way to do that in an administrator's `psql` session.

```sql
CREATE ROLE studyflow_app LOGIN;
\password studyflow_app
CREATE DATABASE studyflow OWNER studyflow_app;
```

From the root, copy the local configuration examples.

```powershell
if (-not (Test-Path -LiteralPath backend/.env)) {
    Copy-Item backend/.env.example backend/.env
}
if (-not (Test-Path -LiteralPath frontend/.env.local)) {
    Copy-Item frontend/.env.example frontend/.env.local
}
```

Set `DATABASE_URL` in `backend/.env` to your PostgreSQL connection string, including the URL-encoded password. The frontend example points the proxy at port 8000. If you change ports, keep `BACKEND_URL`, `API_ORIGIN`, and `ALLOWED_ORIGINS` aligned. Use the same browser hostname throughout a sign-in flow.

Start the API from the root.

```powershell
Set-Location backend
if (-not (Test-Path -LiteralPath .venv/Scripts/python.exe)) {
    python -m venv .venv
}
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In another terminal at the root, start Next.js.

```powershell
Set-Location frontend
npm ci
npm run dev -- --port 3000
```

## Where I look when something breaks

- **The page works but saving fails.** Check port 8000's health endpoint first, then check the Next.js proxy target and API logs.
- **The login works in Swagger but the website opens at sign-in.** The website uses a tab-scoped marker to decide when to recheck its session. Sign in through the website in that tab.
- **A progress number looks wrong.** Check that Focus started from the specific planner block. A timer started for a course on its own appears in focus history without contributing to a planned block.
- **A note opens with a recovered draft.** The editor keeps unsaved text on the device. The last saved note remains available through the conflict and recovery flow.

## Code and verification

The browser calls the Next.js same-origin proxy. FastAPI handles validation and session authentication, and SQLAlchemy talks to PostgreSQL through asyncpg. The frontend keeps the study planner, note editor, and timer in separate components. I used shared palette and control styles so each view behaves consistently in light and dark mode.

- [Backend architecture and API map](docs/backend_architecture.md)
- [Database schema and ER diagram](docs/database_schema.md)
- [Frontend routes and state](docs/frontend_state.md)
- [Testing guide and manual walkthrough](docs/testing-guide.md)
- [Postman collection](docs/postman/studyflow.collection.json) and [local environment template](docs/postman/local.environment.json)
