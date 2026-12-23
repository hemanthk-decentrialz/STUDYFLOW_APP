# Backend architecture

I keep request handling, study rules, and database access in separate layers. A planner request enters through [the planner router](../backend/app/api/v1/planner.py). Pydantic parses the request, the service decides whether the operation is allowed, and the repository reads or writes through the request's SQLAlchemy session. [The database dependency](../backend/app/db/session.py) owns the transaction. With function-scoped dependencies, it commits before FastAPI sends the response.

## Ownership and sessions

The [database schema and ER diagram](database_schema.md) show the persisted tables, keys and relationships behind account ownership and study resources.

The account ID comes from the authenticated cookie session. Repositories include that owner ID in resource lookups, and foreign keys enforce ownership for course and goal links. A session can link to a goal only when both belong to the same course. Requests for another account's resources receive the same 404 as missing items.

Passwords are hashed with Argon2. Sign-in creates an opaque session token, sets an HttpOnly cookie, and stores the token's digest in PostgreSQL. Sign-out revokes the current session. Trusted hosts and allowed origins are explicit. For local development, Swagger and the browser app may run on different ports. The Next.js proxy forwards allowed application traffic to FastAPI while the browser stays on the frontend origin.

The owner write lock serializes related updates, including timer changes and data resets. A weekly schedule creates each occurrence inside one transaction. If a later occurrence conflicts, the earlier inserts in that request roll back with it.

## Study time is recorded against the block

The planner stores the scheduled date, local start time, and planned duration. Focus records each continuous interval with server timestamps. Starting Focus from a planner block sends its ID and the current timer revision. The server checks ownership and derives the course from the block. It caps the final interval at the remaining study time.

Pausing closes the current interval. Resuming the linked block opens a new one and keeps the time already earned. Standalone Pomodoros still appear in course focus history. Breaks contribute no study time. The timer stays at zero after a block ends until the next action.

I kept Alembic at `0011` by storing per-user block totals and the timer's block association under an internal key in the existing settings JSON. That key is excluded from the public preferences response. Preference edits preserve it, and a study-data reset clears it. Legacy manual flags and percentages do not contribute to the calculated totals.

The planner compares credited time with planned time. Goals sums the planned and credited time across active linked blocks, capping each block's contribution at its planned duration. A goal without any linked blocks has no study plan to measure. A completed plan still leaves upcoming deadlines on the calendar.

## Notes, deletion, and export

Each note has a version that changes on save. The editor sends the version it last read. If another write has already moved that version forward, the API returns a conflict so the editor can offer recovery.

Resource deletion is soft by default and reversible from Recently deleted. Deleting a goal unlinks its planner blocks. Courses with active dependencies must be emptied first. Account-level study-data reset is a separate background job with status polling. It permanently removes study records and history while preserving the account and its preferences.

The JSON download includes stored study records, including deleted items, and excludes authentication sessions and credentials. It is an export format without a corresponding import flow.

## API map

All paths below are relative to `/api/v1`.

| Area | Paths |
| --- | --- |
| Account and auth | `/users`, `/users/me`, `/sessions`, `/sessions/current` |
| Study resources | `/courses`, `/study-sessions`, `/goals`, `/notes` |
| Today and Focus | `/dashboards/summary`, `/timers/current`, `/focus-sessions`, `/focus-sessions/summary` |
| Preferences and data | `/preferences`, `/reminders`, `/deleted-resources`, `/data-exports`, `/data-resets`, `/data-resets/current` |
| Readiness | `/health` |

Study resource routes support owner-scoped listing, item operations under `/{id}`, and restore under `/{id}/restore`. Server-side list filters and pagination are defined in [the resource schemas](../backend/app/schemas/resources.py). Use Swagger for the method and payload details when `DOCS_ENABLED=true`. Standard JSON responses use an `ok` envelope. Deletes can return an empty 204, export returns a file, and readiness has its own response body.

## Running and maintaining the API

Use `alembic upgrade head` before starting the API against a fresh or older local database. Compose handles that step at container startup. The [Alembic revisions](../backend/alembic/versions/) are the schema history, including local setups.

The local stack binds its web and API ports to loopback and leaves PostgreSQL on the Compose network. Production configuration requires HTTPS origins, explicit trusted hosts, and a secure `__Host-` session cookie. The API rate limiter runs per process. Reset jobs run through FastAPI background tasks with persisted job state. Reminders are delivered while Studyflow is open.
