# Database schema

The Studyflow database has ten application tables in PostgreSQL. This diagram comes from the [SQLAlchemy model registry](../backend/app/db/base.py) and describes the schema through [Alembic revision `0011`](../backend/alembic/versions/0011_workspace_preferences.py).

## Entity-relationship diagram

```mermaid
erDiagram
    users ||..o{ auth_session : authenticates
    users ||--o{ course : owns
    users ||--o{ note : owns
    users ||--o{ goal : owns
    users ||--o{ study_session : owns
    users ||--o{ focus_session : records
    users ||--o| settings : configures
    users ||--o| timer : has
    users ||..o{ job : requests
    course ||..o{ note : contains
    course ||..o{ goal : has
    course ||..o{ study_session : schedules
    course |o..o{ focus_session : groups
    course |o..o| timer : selected_by
    goal |o..o{ study_session : planned_through
    focus_session |o..o| timer : tracked_by

    users {
        uuid id PK
        varchar(200) name
        varchar(320) email UK
        varchar(255) password_hash
        timestamptz created_at
        boolean reset_in_progress
    }
    auth_session {
        varchar(64) token_hash PK
        uuid user_id FK
        timestamptz expires_at
    }
    course {
        bigint id PK
        uuid user_id PK, FK
        varchar(200) title
        varchar(2000) description
        integer position
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "nullable"
    }
    note {
        bigint id PK
        uuid user_id PK, FK
        bigint course_id FK
        varchar(200) title
        varchar(200) subject
        integer version
        text content
        integer position
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "nullable"
    }
    goal {
        bigint id PK
        uuid user_id PK, FK
        bigint course_id FK
        varchar(200) title
        varchar(200) subject
        date deadline
        integer progress "legacy manual value"
        integer position
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "nullable"
    }
    study_session {
        bigint id PK
        uuid user_id PK, FK
        bigint course_id FK
        bigint goal_id FK "nullable"
        varchar(200) subject
        date scheduled_date "nullable"
        varchar(5) time
        integer duration_minutes
        varchar(6) priority
        boolean completed "legacy manual flag"
        integer position
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "nullable"
    }
    focus_session {
        uuid id PK
        uuid user_id PK, FK
        bigint course_id FK "nullable"
        timestamptz started_at
        timestamptz planned_end_at
        timestamptz ended_at "nullable"
        varchar(12) outcome
    }
    timer {
        uuid user_id PK, FK
        bigint course_id FK "nullable"
        uuid active_focus_id FK "nullable"
        integer revision
        integer block_duration
        varchar(20) mode
        integer time_left
        boolean is_running
        integer completed_sessions
        bigint end_at "nullable"
        bigint last_completed_at "nullable"
        varchar(20) last_completed_mode "nullable"
    }
    settings {
        uuid user_id PK, FK
        varchar(5) theme
        jsonb preferences
    }
    job {
        uuid id PK
        uuid user_id FK
        varchar(30) kind
        varchar(12) status
        timestamptz created_at
        timestamptz completed_at "nullable"
        varchar(200) error "nullable"
    }
```

`PK` denotes a primary key, `FK` a foreign key and `UK` a unique key. Multiple `PK` fields form a composite primary key. Columns are required unless marked nullable. The crow's foot indicates many records, a circle indicates optional participation and a bar indicates one record. Solid lines identify relationships where the parent's key forms part of the child's primary key.

The diagram contains the persisted columns. PostgreSQL indexes, composite unique constraints and application-calculated values are described below where they affect the relationships.

## Reading the relationships

| Relationship | Cardinality | Purpose |
| --- | --- | --- |
| User to courses, notes, goals, study blocks and focus intervals | One to zero or many | Every record belongs to exactly one account. |
| User to authentication sessions and jobs | One to zero or many | An account may sign in several times and request several background jobs. |
| User to settings and timer | One to zero or one each | The user's ID is the entire primary key for both tables. |
| Course to notes, goals and study blocks | One to zero or many | Each of these study resources requires a course. |
| Goal to study blocks | Optional one to many | A block can link to one goal or stand alone. A goal can have several blocks. |
| Course to focus intervals | Optional one to many | A standalone focus interval may be recorded without a course. |
| Course to timer | Zero or one at either end | A timer may select a course. The course belongs to the same owner, who can have only one timer. |
| Focus interval to timer | Zero or one at either end | The timer may reference its current recorded interval. Historical intervals remain after the timer releases them. |

### Account ownership and integrity

`course`, `note`, `goal`, `study_session` and `focus_session` use `(id, user_id)` as their primary key. For an owned resource to reference a course, PostgreSQL matches `(course_id, user_id)` against `course(id, user_id)`. A course ID belonging to another student cannot satisfy that foreign key.

The planner's optional goal reference uses `(goal_id, user_id, course_id)` against the unique key on `goal(id, user_id, course_id)`. This also ensures the goal belongs to the selected course. The timer's active interval reference uses `(active_focus_id, user_id)` against `focus_session(id, user_id)`.

All direct user foreign keys have `ON DELETE CASCADE`. The course, goal and focus-interval references above use `ON DELETE RESTRICT`. Studyflow normally soft-deletes courses, notes, goals and planned blocks by setting `deleted_at`. Partial unique indexes enforce normalized titles for active courses, notes and goals per owner, as well as the active planner slot keys. This allows deleted records to remain available for recovery.

### Planned time and actual focus time

For a Database Systems midterm, a student can create one course, one goal and two 45-minute study blocks linked to that goal. The planner stores a total of 90 planned minutes across the two `study_session` records. The `focus_session` table records continuous intervals with server timestamps. Pausing ends an interval, so later resumption creates another interval.

The planner-to-timer connection is stored in `settings.preferences.studyTracking`. The `sessionId` field holds the associated block ID and `milliseconds` stores credited totals by block ID for that user. This is an application-managed JSONB association. The database foreign keys shown in the ER diagram cover the relational columns.

The planner calculates completion by comparing credited time with the block's planned duration. Goals aggregates the credited and planned time of its active blocks, capping each block's credited contribution at its planned duration. If one 45-minute block is complete and the other has no recorded time, the goal shows 50% (45 of 90 minutes). The existing `study_session.completed` and `goal.progress` columns are legacy values. Current progress and completion are calculated through the model properties in [StudySession](../backend/app/models/study_session.py) and [Goal](../backend/app/models/goal.py).

### Authentication and background work

The `users` table stores password hashes, and `auth_session` stores session token digests with expiry timestamps. The `job` table stores the lifecycle of study-data reset requests, including their completion time or error. These records belong to the account independently of its courses.
