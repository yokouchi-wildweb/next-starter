---
paths:
  - "src/lib/scenes/**"
---
# lib/scenes
what: scenes: the types a raising domain declares in its own receptacle (name, stages, event type) and the item a plugging domain writes (required, enabled, when, tx stage, afterCommit stage), plus the one runner runSceneItems | closed lib: entry "." @/lib/scenes (types, defineScene), "./server" @/lib/scenes/server (runner, tx-stage mark, within)
use: always
change: none (/order next-starter) | scenes themselves are declared as receptacles of the raising domain (extensionPoints.ts) and items go to <domain>/plugs/<point>/
rules:
using:
- required_explicit: every scene item writes required true or false (no default) | the runner throws on a missing one
- stages_declared: an item has only the stages its scene declares | the runner throws on another
- tx_stage_writes: the tx stage writes with the passed tx only | external effects → enqueueOutbox(tx, …) or sendMessage({ …, tx }) | never a provider call in the tx stage
- after_commit_loseable: the afterCommit stage holds loseable work only (it runs after the outermost commit, failures are logged) | the outermost transaction is opened with withAfterCommit (@/lib/drizzle)
- nesting_by_within: scenes may nest | an item that must not run inside another scene filters on meta.within in when, never a runner switch
- lib_reads_no_domain: the runner gets its list passed in | it never imports a domain or a generated list
editing:
- optional_rollback_drops: a failed optional item's tx writes roll back in its savepoint and its queued after-commit work and afterCommit stage are dropped
read: declare a scene, write an item → Usage | types, runner → API | order, savepoints, within → Internals
