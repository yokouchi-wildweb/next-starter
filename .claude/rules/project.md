# project

## ROLE
type: upstream template (base for many forked projects)
direct_users: minimal — this repo itself has few end users
downstream_users: many derivative projects depend on this as their base

## IMPLICATIONS
- changes propagate to all downstream forks; high blast radius
- favor generality and extensibility over project-specific shortcuts
- preserve extension points; avoid hardcoding for any single use case
- new lib/core API with symmetric variants (plain/diff, single/many, sync/async) → ship the full set at once, never half (no "YAGNI, later" option, don't ask which half)
- new measurement/accumulation feature → ship opt-in (enabled:false) | gate each feature by whose decision it is: separate responsibilities never share a cookie/flag/storage, share vocabulary (param names) only
- cross-cutting capability that needs per-domain wiring → first propose centralizing it in the lib (createCrudService option etc.), not per-domain wrappers
- history rewrite (secret leak etc.) → compute fork impact first (commits to be rewritten) | unpushed → soft reset + squash | pushed → rotate/unblock first | filter-branch/filter-repo over all history = last resort

## TIER (multi-tier hierarchy)
this_repo: Tier1 (canonical upstream). Hierarchy: Tier1 → Tier2 → Tier3.
- name and tier: repo.json at the repo root (`repo_id`: this repo's short name, `tier`: root | middle | leaf; Tier1 = next-starter, root) | written by `pnpm workflow repo-json set|migrate` | ref: src/lib/forkOwnership/README.md
- repo_id: declared by every repo | form: lowercase letters, digits, hyphens | the same name names the ledger .notices/applied/<name>.md, permits .fork-ownership/<name>.permits.txt, its src/lib/CATALOG.md section heading, the order inbox | missing / malformed / same as an ancestor → checks fail (exit 2) | reader: src/lib/forkOwnership/forkIds.mjs (never derived from the origin URL)
- tier: downstream forks exist (or are planned) = root / middle, none = leaf | read by /sluice and /flux (notice / relay) and the lineage.md check | root ⇔ own name is the first CATALOG.md section, else pnpm workflow ownership check unverified (exit 2)
note: downstream forks maintain their OWN project.md and repo.json.
rule: generic/foundational capabilities live HERE (Tier1); downstream must not hardcode them locally — escalate instead.

## ENVIRONMENT
db: .env.development and .env.production point to the same DB (same DATABASE_URL) | neither dev nor production is public for now → any data or schema change on it is harmless | agents run db:push, backfills and test writes there without treating it as production, and never stop to ask about it (until the human removes this line)
