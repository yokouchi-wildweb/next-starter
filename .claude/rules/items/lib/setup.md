---
paths:
  - "src/lib/setup/**"
  - "src/**/plugs/setupCards/**"
---
# lib/setup
what: the setup card of one external service: the type SetupCard (when it shows, the env names and how each value is obtained, the fetch / confirm commands, the admin console, the steps only a human can take, the guide doc) and the point setupCards | entries @/lib/setup (types), @/lib/setup/points (item type)
use: always
change: add → <your domain or lib>/plugs/setupCards/<service>.ts `export const card = { … }` (declared in src/lib/setup/extensionPoints.ts, pnpm generate extensions)
rules:
using:
- one_card_one_service: a card = one external service | its name = the plug file name, never a field
- literal_only: a card is a literal only (no value import; the tools read it by AST, never run it)
- need_match: a card shows when need matches (backend "<port>.<impl>" selected, a feature open, or always) | an empty match shows it as unused, never an error
- names_not_values: env holds names with how (generated | run | console) and secret, never a value
- guide_path: guide = docs/setup/services/<card name>.md (optionally #anchor) | after = existing card names | need.backend = existing "<port>.<impl>" (port = the select point's select.port)
- env_link: every env.required name of a selectable implementation's declaration is in the env of a card shown for it (need.backend has "<port>.<impl>", or need.always) | missing: an upstream (Tier1) implementation fails pnpm check extensions, a fork's own implementation only warns (D20)
editing:
- no_runtime_reader: the generated list src/wiring/setup.ts has no runtime reader | the tools (pnpm check extensions, pnpm ops setup status) read the cards by AST through scripts/structure/extensions/setupCards.mjs readSetupCard, one reader
read: fields → API | a card example → Usage | the point → Extension
