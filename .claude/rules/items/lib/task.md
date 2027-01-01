---
paths:
  - "src/lib/task/**"
---
# lib/task
what: the types of domain tasks and migrations run by `pnpm task <domain>:<name>` (OneShotTask, TaskNotStartedError, taskIncomplete, TaskRerunnableError) and the backup step (TaskBackup, @/lib/task/node) | entry @/lib/task
use: always
change: replace point taskBackup = src/lib/task/backup.replace.ts (point the 1-line switch backup.ts at it, e.g. a Neon branch snapshot) | the rest → /order <direct parent>
rules:
using:
- task_core_rules: placement, names, stopKeys, runAsSystem, records and .local.ts migrations follow core/scripts.md tasks / migrations / records
- task_lazy_deps: run() imports heavy dependencies dynamically inside
- task_service_writes: scripts/tasks/ writes through domain services, never @/lib/drizzle, table definitions, raw SQL or drivers (lint tools-no-db-write) | direct SQL only in scripts/migrations/
- task_shared_part: a part shared by tasks = lib.<name>.ts in the same folder (not counted as a task), tests beside it
- task_incomplete_idempotent: taskIncomplete and TaskRerunnableError only in idempotent tasks that resume when run again | a non-idempotent task just throws (unknown when it holds a stop key, else failed)
- task_local_dry_run: a .local.ts migration honors `--dry-run` itself (no writes) | once downstream needs it, drop `.local` and add `notice:`
- task_backup: a task that takes a backup calls taskBackup from @/lib/task/node (the switch backup.ts): check(input) before it writes anything (missing target or tool → TaskNotStartedError), run(input) for the copy, the result kept in the task's result | upstream default = pg_dump of the named tables to --backup-to=<path> (custom format, never overwrites)
- task_freeze: pnpm task runs every task body inside runWithWriteFreeze with the maintenance level it reads once (task_runs records stay outside)
  - in strict a body's writes stop with write_frozen except a cron task declared maintenance "always" (always-route)
  - two tasks open their own allowFrozenWrites: setting:maintenance-unlock (manual-unlock), auth:firebase-password-import --apply (firebase-password-import) | never open another allowance in a task
editing:
- task_no_deps: the lib reads no domains, @/components or @/wiring
read: add a task / migration, .local.ts → Usage | types and marks → API | stop checks, notice check, run records → Internals | taskRun, cron → Related
