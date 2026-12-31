# DOWNSTREAM NOTICE id:20261230-010000-switch-pending-fk-guard
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261111-131531-backend-auth.1-s02 | commit:(this commit)
date: 2026-12-30T01:00:00+09:00
severity: breaking
checkpoint: switch-pending-fk-guard
fixes: 20261204-040000-legacy-drop
change: auth:switch checks, before deleting the pending users (users.status = pending), every foreign key to users.id whose ON DELETE is RESTRICT / NO ACTION (read from the pg catalog, every schema, so a fork's own tables are found); a pending user referenced through one stops the switch before any delete — at the start (nothing written) or right before the delete step (backed up and backfilled, nothing deleted, maintenance lowered) — with the tables (table.column, ON DELETE kind), the user ids (up to 20 + the total) and what to do; no success record, so the 503 auth_switch_pending gate stays closed; new `pnpm task auth:switch -- --dry-run` prints how many pending rows would be deleted and the same blocker list, writing nothing. Before, such a row made the delete fail in the middle of the maintenance. Upstream itself has no RESTRICT / NO ACTION FK to users.id, so a project without one runs as before
why: sheet 05 v4 of the backend-auth council (order 55, D153): a fork's production switch held 991 pending users, 22 of them referenced from user_items
required_actions:
0. the switch steps of this notice work only on a version BEFORE the segment legacy-drop-final (notice 20261231-140000-legacy-drop-final): that segment removes auth:switch, auth:identity-check, auth:identity-backfill and the 503 gate, and its db:push drops the old columns and tables. Not switched yet → merge up to a segment before it, never past it
1. a fork that has not run auth:switch yet: take this notice in before the maintenance, then run `pnpm task auth:switch -- --dry-run` first (needs DATABASE_URL like the switch; writes nothing)
2. the dry-run (or the switch) lists blockers → for each listed table.column either make that FK `ON DELETE CASCADE` in your own schema (then db:push) or delete those rows yourself (a one-off task, or `pnpm task user:hard-delete` for those users after clearing), then run the dry-run again until it lists none; a hardDeleting userLifecycle item that clears the table is not seen by this check (it reads the schema only); upstream never deletes your tables' rows
3. a switch stopped as blocked at the delete step is rerunnable: the maintenance level was lowered; rerun the same command with a new `--backup-to=<path>` after clearing
4. a fork that already switched (success record): nothing to do
verify: `pnpm task auth:switch -- --dry-run` prints the pending count and 「止める行はありません」-style no-blocker line (or the list); `pnpm test src/domains/core/auth/services/server/identity/pendingBlockers.test.ts src/domains/core/auth/services/server/identity/switchCommand.test.ts`
manual_steps: the clearing of listed rows (required_actions 2) on your own DB
refs: src/domains/core/auth/Internals.md 「切り替えの命令」, src/domains/core/auth/services/server/identity/pendingBlockers.ts, .notices/20261204-040000-legacy-drop.md (step c2), .notices/20261204-030000-cutover.md (6b), council 20261111-131531-backend-auth sheet 05 order 55
notes: env unchanged; no schema change upstream
