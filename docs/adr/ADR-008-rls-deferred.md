# ADR-008: Row-Level Security Deferred — pg.Pool Singleton Incompatibility

**Date:** 2026-05-07
**Status:** Accepted
**Deciders:** Engineering (Search Stage 8 implementation review)
**Task:** #477 — Search Stage 8: Defense-in-Depth Row-Level Security

---

## Context

Task #477 asked us to implement Postgres Row-Level Security (RLS) on
`saved_songs`, `folders`, `song_branches`, `song_snapshots`, and
`cover_art_assets`. The task specification explicitly allows skipping this
stage when "Drizzle's connection pooling pattern makes per-request session
variables impractical," and asks for this ADR in that case.

The canonical RLS design for this project would use:

```sql
current_setting('app.current_user_id', true)
```

in the RLS policy, with the application running:

```sql
SELECT set_config('app.current_user_id', $userId, true)  -- transaction-local
```

at the start of every authenticated request.

---

## Decision

**We are deferring RLS to a future task.** The current architecture makes a
correct, safe per-request session-variable approach impractical without a
substantial refactor.

---

## Technical Analysis

### How the database layer works today

`lib/db/src/index.ts` exports a single global `Pool` (from node-postgres) and a
single Drizzle `db` instance that wraps it:

```ts
export const pool = new Pool({ connectionString: process.env.DATABASE_URL });
export const db = drizzle(pool, { schema });
```

Every route and service module imports these module-level singletons directly.
When a route executes `db.select(…)`, node-postgres checks out a connection
from the pool, executes the query, and **immediately returns the connection
to the pool**. There is no per-request connection lifecycle.

### Why `set_config(…, true)` (transaction-local) does not work

The third argument `true` makes the config value transaction-local: it resets
when the transaction ends. For this to protect a subsequent query in the same
request, _all queries in that request must share a single explicit Postgres
transaction_ (BEGIN … COMMIT).

Implementing that would require:

1. Checking out a dedicated connection at the start of every request via
   `pool.connect()`.
2. Wrapping the entire request in an explicit `BEGIN` / `COMMIT`.
3. Threading that dedicated `PoolClient` through _every_ database call in every
   route, library, search layer, and background worker.

That is a cross-cutting architectural refactor touching ~40 files. It also
changes query-isolation semantics for every route (reads and writes from
unrelated sub-operations would be bundled in one long transaction, increasing
lock contention and the chance of accidental rollbacks).

### Why `set_config(…, false)` (session-level) is a security anti-pattern here

The third argument `false` makes the config value session-level. With a
connection pool:

1. Request R1 (user A) checks out connection C, sets
   `app.current_user_id = 'user-A'`, runs queries, and returns C to the pool.
2. Request R2 (user B) checks out the _same_ connection C — which still has
   `app.current_user_id = 'user-A'` set.
3. RLS now enforces _user A's_ policy for user B's queries, silently returning
   user A's data to user B.

This is categorically worse than no RLS at all: it gives a false sense of
security while introducing a data-leak race condition.

### The indexer role

Even if the above issues were resolved, creating a `lyric_loom_indexer` Postgres
role with `BYPASSRLS` requires:

- A separate `DATABASE_URL_INDEXER` credential in the environment.
- Provisioning that role on the managed Postgres instance (which may require
  manual DBA steps in Replit's environment).
- Updating the indexer's pool initialization to use the new credential.

This is straightforward in isolation but depends on the session-variable problem
being solved first.

---

## Consequences

### What we keep

The existing application-level user isolation is thorough and is the primary
security boundary:

- Every ORM query in routes uses `eq(table.userId, req.userId)` as an explicit
  predicate. Example (from `routes/songs.ts`, repeated ~18 times):
  ```ts
  .where(and(eq(savedSongs.id, id), eq(savedSongs.userId, req.userId)))
  ```
- Every raw-SQL search layer (FTS, tag, structured, vector) binds `userId` as
  `$1` — the **first** parameter — and includes it as the first `WHERE`
  predicate. The search-layer code includes explicit comments warning that
  this predicate must never be removed.
- The `requireAuth` middleware rejects any request without a valid Clerk session,
  so `req.userId` is always the authenticated Clerk user ID.

### Residual risk

| Scenario                                                    | Likelihood                               | Impact                 | Mitigation                                                |
| ----------------------------------------------------------- | ---------------------------------------- | ---------------------- | --------------------------------------------------------- |
| Developer omits `userId` WHERE clause in a new route        | Low (pattern is consistent and reviewed) | High (cross-user read) | Code review; linting rule possible                        |
| SQL injection bypasses WHERE clause                         | Very low (parameterised queries only)    | High                   | Existing parameterisation + input sanitisation middleware |
| Session fixation via pooled `set_config` (if naively added) | N/A (not implemented)                    | Critical               | This ADR prevents accidental implementation               |

### What would make RLS practical

RLS can be revisited when the architecture supports one of:

**Option A — Request-scoped client pattern**
Refactor routes to accept a `PoolClient` injected by middleware:

```ts
// middleware
req.db = await pool.connect();
await req.db.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
// ... route executes using req.db ...
// cleanup
res.on("finish", () => req.db.release());
```

This requires threading `req.db` through all query calls — a large but
mechanical refactor.

**Option B — PgBouncer in transaction-pooling mode + explicit transactions**
Transaction-pooling mode provides a fresh session context per transaction.
Combined with a request-level `BEGIN` / `COMMIT`, `set_config(…, true)` becomes
safe. This requires infrastructure changes (PgBouncer) and the same
transaction-wrapping refactor.

**Option C — Supabase/Neon RLS integration**
If the project ever moves to a platform that natively manages per-request
contexts (e.g., Supabase's row-level security with `auth.uid()`), RLS becomes
straightforward.

---

## References

- [PostgreSQL docs — `set_config`](https://www.postgresql.org/docs/current/functions-admin.html#FUNCTIONS-ADMIN-SET)
- [PostgreSQL docs — Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [node-postgres — pooling](https://node-postgres.com/apis/pool)
- Task #477 spec (`.local/tasks/task-477.md`)
