# Frontend routes and state

The main workspace starts on Today. I put the next actionable study block there and leave schedule changes to Planner. Notes and Goals stay reachable from their course or from the block they belong to.

| Route | What I use it for |
| --- | --- |
| `/` | Start the next block, check today's schedule, or add the first course and block. |
| `/courses` | Give a subject one place for its sessions, notes, and deadlines. |
| `/planner` | Scan the week, move a block, or work through the filterable session list. |
| `/goals` | Set deadlines, read study plan progress, and plan more time. |
| `/notes` | Draft and save course notes. |
| `/timer` | Run Focus or a break and review focus history. |
| `/settings`, `/profile` | Set preferences, manage study data, and update the account. |
| `/login`, `/signup` | Sign in or register. |

## Entry points worth knowing

[Dashboard](../frontend/components/dashboard/Dashboard.tsx) reads the first active course and session count to choose the onboarding step. The course form hands the saved course ID to Planner. Once the first block is saved, Today resumes its normal role as the launch point.

[WeeklyAgenda](../frontend/components/planner/WeeklyAgenda.tsx) fetches study blocks and deadlines for the visible date range. It takes its week start and display time format from Settings. The sample week uses the same rendering with fictional entries. It never writes to the account.

[StudyTimer](../frontend/components/timer/StudyTimer.tsx) receives the ID of a planned block when opened in that context. The timer shows time credited to that block. Goals uses a read-only bar based on the API's totals, and shows **No study blocks planned** when the student has yet to link sessions.

## Browser and server responsibilities

The browser calls relative `/api/v1` URLs through [the API client](../frontend/lib/api/client.ts). The Next.js route handler forwards requests to the backend origin set in `BACKEND_URL`. The proxy preserves the cookie response so the browser can authenticate subsequent requests. Local credentials stay in the API's environment.

The [auth context](../frontend/context/AuthContext.tsx) checks the session with `/users/me`. A tab-scoped marker lets a refresh resume that check. A fresh tab without the marker asks for sign-in. The backend cookie session remains the authority on every protected request.

[The resource list hook](../frontend/hooks/useResourceList.ts) handles paginated requests and mutations. The week view uses bounded date queries and refreshes after saves. Planner and Goals refresh their totals after timer changes so a pause or completed interval appears without a manual reload.

[The shared state module](../frontend/lib/api/state.ts) keeps timer and preference updates ordered in the current tab. Timer revisions let the API detect stale saves. The frontend counts down from a deadline for display and uses the server response to confirm transitions. Timed completion notices dismiss automatically. Deadline reminders depend on the app being open, and system notifications depend on browser support and permission.

## Editing notes

[NoteEditor](../frontend/components/notes/NoteEditor.tsx) stores unsaved edits as a device draft scoped to the account and note. **Save changes** is the action that writes to PostgreSQL. The version check catches stale saves. Cancel on a changed note asks whether to discard the draft, and the recovery flow lets the student compare their edits with the saved copy.

## UI conventions

I keep shared palette tokens, button surfaces, hover behavior, and dropdown styling in [globals.css](../frontend/app/globals.css). The peach and teal light palette and deep green dark palette both use the same roles for text, borders, sync feedback, and warnings. Course and goal selectors support searching, while short option lists share the same menu styling.

The header owns navigation and theme controls. On desktop the hamburger collapses the sidebar. On mobile it opens a drawer. The theme switch uses a circular reveal where supported and falls back to an immediate change with reduced motion.
