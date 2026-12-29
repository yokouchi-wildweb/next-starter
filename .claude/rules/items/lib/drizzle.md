---
paths:
  - "src/lib/drizzle/**"
  - "src/config/lib/drizzle.config.ts"
---
# lib/drizzle
what: the PostgreSQL (Neon) client `db`, transaction helpers (runWithTransaction, TransactionClient) and the not-configured check (isDatabaseConfigured, DatabaseNotConfiguredError extends BackendNotConfiguredError of @/lib/errors, port "database"); closed lib, server-only, entry @/lib/drizzle
- write freeze: runWithWriteFreeze, allowFrozenWrites, isWriteFrozen, runLossyWrite, WriteFrozenError
- after commit: the one after-commit queue withAfterCommit, queueAfterCommit, afterCommitScopeActive, runInSavepoint, runInAfterCommitScope
- entry kick: runWithEntryKicks (entries wrap their body), queueEntryKick
use: always
change: counterpart = src/config/lib/drizzle.config.ts (pool values, @lib-config/drizzle)
rules:
using:
- entry_only: read only through @/lib/drizzle, from server code only
- pool_values: pool values (max, idleTimeout, connectTimeout) are positive integers
- execute_write: an execute that writes goes through executeWrite(db | tx, sql, { registration, ids? }) (marks the cache) | a non-writing execute stays direct | in development an unmarked write throws UnmarkedWriteError | transaction-control statements (savepoint, release, rollback, begin, commit) run unwrapped
- write_freeze: the maintenance stage reaches the lib only through runWithWriteFreeze({ strict }, fn), wrapped by an entry that read the stage once | strict refuses db writes before SQL (WriteFrozenError, routeFactory → 503) | no other way to skip the refusal
- frozen_writers: allowFrozenWrites only for its 4 writers (always-route, switch-command, maintenance-lift, manual-unlock), wrapped outside the transaction (a tx opened while frozen stays read only)
- after_commit_queue: work that must wait for the outermost commit goes to queueAfterCommit inside a withAfterCommit scope | outside a scope it throws (never lost silently) | work queued inside runInSavepoint is dropped when the savepoint rolls back
- entry_kick: signals that may repeat or meet rolled-back rows (a tx-path send, an outbox row) → queueEntryKick, run after the entry body even on a throw | never work that must wait for a commit (→ queueAfterCommit) | a new entry wraps its body with runWithEntryKicks
- lossy_write: a write that may be lost (read marks, device last seen, view records, rate-limit records) → runLossyWrite(label, fn) | undefined = skipped, the caller decides what that means | nothing else skips writes
editing:
- no_process_env: → core/lib.md closed_lib_env | this lib reads only DATABASE_URL
- prepare_fixed: prepare: false stays fixed, never a setting
read: change the pool → Extension | exports, transactions → API | tests → Verification
