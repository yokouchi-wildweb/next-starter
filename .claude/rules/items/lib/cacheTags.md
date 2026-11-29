---
paths:
  - "src/lib/cacheTags/**"
---
# lib/cacheTags
what: collects the cache tags a write makes stale within a request and revalidates them once at its end (revalidateTag with expire 0) | entry @/lib/cacheTags/server (markCacheTags, runWithCacheTags, cacheTagOf, cacheRowsTagOf, readThrough, defineCachedRead, provideCacheRules, markTablesWritten, runCrudWrite), @/lib/cacheTags (cacheTagOf, cacheRowsTagOf, the rule types)
use: always
change: none → /order <direct parent>
rules:
using:
- ct_tag_names: build every tag with cacheTagOf (registration tag "<registration>", row tag "<registration>:<id>"), never by hand | the read side's cacheTag uses the same names
- ct_mark_after_write: a write that changes cached data is marked as markCacheTags(registration, ids?) (crud, the db entry and executeWrite do it) | over-marking is harmless, a missed mark leaves stale reads
- ct_entry_scope: runWithCacheTags wraps a whole request at its entry (routeFactory createApiRoute / createDeviceRoute and the cron route already do) | outside a scope (tasks, startup) a mark is logged once and not revalidated | await inside runWithCacheTags (an unawaited builder runs outside the scope)
- ct_crud_write: every crud write marks its registration (no option) | a raw execute write goes through executeWrite(db | tx, sql, { registration, ids? }) of @/lib/drizzle (no ids = every row)
- ct_shared_read: a shared read = service.cached or cachedReadsOf(\<own domain\>).define of a declared read (defineCachedRead underneath), never a hand-written "use cache: remote" | args and results serializable | one name per read
- ct_rows_tag: get reads carry the row tag and cacheRowsTagOf(registration); writes with unknown rows clear the rows tag
editing:
- ct_never_throw: a failed revalidate never fails the request (the write is committed): log one JSON line and go on
- ct_expire_zero: revalidate with { expire: 0 } (the next read waits for fresh data), never "max" (serves the stale value after a write)
read: wiring an entry, marking writes → Usage | functions, log lines → API | scope, why expire 0, limits → Internals | userDirty, requestMemo → Related
