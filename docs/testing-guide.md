# Testing Studyflow

I use three checks for different jobs. Pytest covers rules and isolation against PostgreSQL. Swagger and Postman let me inspect real requests and cookie behavior. A browser walkthrough catches interactions the API cannot see, such as keyboard focus, draft recovery, and whether the next action is obvious on a phone.

## Prepare the test database

Use a PostgreSQL database dedicated to tests. **The database fixtures migrate it and truncate application tables.** Use a separate login with access only to the test database.

In a PostgreSQL administrator's `psql` session, create the role and database.

```sql
CREATE ROLE studyflow_test LOGIN;
\password studyflow_test
CREATE DATABASE studyflow_test OWNER studyflow_test;
```

From `backend/`, install the development dependencies and copy the example if you do not have a test configuration.

```powershell
.\.venv\Scripts\python.exe -m pip install -e ".[dev]"
if (-not (Test-Path -LiteralPath .env.test)) {
    Copy-Item .env.test.example .env.test
}
```

Fill in the URL-encoded test password on the `TEST_DATABASE_URL` line. [The fixture](../backend/tests/conftest.py) checks the configured target, confirms the connected database name, and takes an advisory lock before cleanup. The name must end in `_test`, and the target must differ from the development database. Compose's default database is for running the app. It stays separate from this suite.

## Commands I use

From `backend/`:

```powershell
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m pytest tests -m unit -q
.\.venv\Scripts\python.exe -m pytest tests --require-db -q
.\.venv\Scripts\python.exe -m pytest tests -m performance --require-db --performance-report .test-artifacts/performance.json -q
```

`--require-db` fails fast when the database configuration is missing. The full suite also checks that the migrated database agrees with the models. The performance run writes local evidence for inspecting query behavior. Its wall-clock timings depend on the database and machine.

From `frontend/`:

```powershell
npm run lint
npx tsc --noEmit --incremental false
npm run build
```

The production build checks compilation and prerendering in addition to the normal type check. Compose runs the dev frontend, so a successful Compose startup exercises a different path.

## Walk through the actual product

Use a disposable account for manual API and browser checks.

1. **First use.** Add a course from Today, confirm it is selected in Planner, and save the first block. Return to Today and check that the onboarding guide is complete.
2. **Planning.** Add two blocks for a deadline. Move one to the next week and check both weeks. Schedule a weekly repeat, then edit one occurrence and confirm the others keep their dates.
3. **Focus and progress.** Use the shortest Focus duration in Settings to make the check practical. Start a planned block, pause, resume, and verify that earned time is preserved. At the planned duration, the block completes and the goal bar updates. Run a standalone Pomodoro or a break and verify the planned totals stay the same.
4. **Notes.** Save a note and reopen it. Edit without saving, leave the page, and check draft recovery. For a stale write, edit the same saved version through two clients and verify that the second save gets a conflict.
5. **Data and layout.** Delete and restore a note, download the JSON export, then check a narrow viewport and keyboard navigation in light and dark mode. If testing reset, use the disposable account because reset permanently clears its study records.

## Swagger and Postman

For Swagger, open `/api/v1/docs` on the API origin. Register via `POST /users`, sign in via `POST /sessions`, then call `GET /users/me` to confirm the cookie. Keep the same API hostname through those requests.

For Postman, import the [collection](postman/studyflow.collection.json) and [local environment](postman/local.environment.json). Select the environment, enter a fresh account's email and password, and set `base_url` if the API uses a different port. Start at the first request and run in order with cookie handling enabled. The collection creates sample records, tests stale note edits and invalid pagination, starts a linked timer, exports data, and checks that protected access fails after logout. It does not wait for a timer to finish. Use the browser walkthrough or the automated timer tests for completion.

The collection uses fixed resource IDs and a new account per run. A second registration with the same email is expected to conflict. Keep credentials local to the selected environment.
