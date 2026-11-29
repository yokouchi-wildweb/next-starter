---
paths:
  - "src/**/hooks/**"
  - "src/domains/**/services/client/**"
  - "**/stores/**"
---
# client
> **ROLE**: loaded when writing hooks, client services or stores | holds the client layer rules (hooks, stores)
> Tier1-owned: forks never edit (gap → /order next-starter)

use_client: a file that calls a hook (useState, useEffect, any useXxx; not React's use()) starts with "use client" (lint use-client/hooks-need-directive, all tiers error) | a pure function or constant the server also needs → its own file outside hooks/, never beside a hook
- why: without it a server component reaching the file through an entry file breaks the production build, which only /sluice --safe runs
shared_hooks: src/hooks = one file per unit, listed in src/hooks/CATALOG.md in its maker's section (`- src/hooks/\<name\> — <what>`, a fork's units in its own section; guarded by folderCatalog/catalog.test.mjs, run by /sluice) | src/hooks never imports src/domains, values and types (lint import-boundaries/hooks-utils-no-domains, all tiers; tests aside) → a domain's hook lives in that domain
hooks: one use\<Op\>\<Domain\> per operation | custom mutation hooks MUST build on useDomainMutation (@/lib/crud); useSWRMutation PROHIBITED | guarded by src/lib/crud/hooks/internal/*.test.mjs (/sluice runs it)

client_layer: client HTTP code lives in src/lib/** or services/client/** (axios only there: lint, Tier1 error, forks warn), always through normalizeHttpError, hooks call it | exceptions: streaming ClientService (SSE) may use fetch + ReadableStream; realtimeRoom useRoomState may use native WebSocket | server side: fetch OK
- lint: client-service-boundary/no-direct-import = UI importing services/client or a barrel's *Client → error in Tier1 UI, warn in forks → wrap in a hooks/ hook (useInfiniteScrollQuery / useDomainMutation / SWR) | a real exception = reasoned eslint-disable | guarded by eslint-rules/client-service-boundary.test.mjs (/sluice runs it) | ref: docs/!must-read/アプリ構築における構成層.md
swr_keys: a domain's SWR keys live in one keys file under hooks/, never inline strings at call sites
client_guards_ux_only: a client-side guard is UX only (bypassable) | data and permissions are guarded on the server
activity_state: cacheComponents hides a left page in <Activity> | a Screen (createScreen) and every FrameParts item are taken down on hide and rebuilt on show by the wrapper inside them (src/app/_layout/LeaveRemount, not public to forks) → no state or ref carries over: no reset-on-leave mechanism, no lint for it
  - work when a part goes away = a plain unmount cleanup | what must stay on return lives in the server, the URL, the data cache or sessionStorage | the scroll position is kept by src/lib/scrollRestore (nothing to write)
## stores (zustand)
placement: app-wide mechanism → closed lib src/lib/\<name\>/ (state inside, via its entry; no src/stores) | domain-specific → domains/\<domain\>/stores/ | one-frame-only → app/\<route\>/_layout/stores/ | structure: stores/\<name\>/{index.ts, internalStore.ts, useStore.ts}, internalStore → useStore → hooks/useXxx (optional)
rules: state only (logic in services) | UI side effects in useStore's useEffect | internalStore accessed only from useStore.ts | ref: src/lib/toast/stores (a lib-internal store)
