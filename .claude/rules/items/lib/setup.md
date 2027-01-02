---
paths:
  - "src/lib/setup/**"
  - "src/**/plugs/setupServices/**"
---
# lib/setup
what: the setup service (セットアップ定義) of one external service: the type SetupService (when it shows, the env names and how each value is obtained, the fetch / confirm commands, the admin console, the steps only a human can take, the guide doc) and the point setupServices | entries @/lib/setup (types), @/lib/setup/points (item type), @/lib/setup/node.mjs (the category vocabulary SETUP_CATEGORIES)
use: always
change: add → <your domain or lib>/plugs/setupServices/<service>.ts `export const service = { … }` (declared in src/lib/setup/extensionPoints.ts, pnpm generate extensions)
rules:
using:
- one_service_one_definition: a setup service = one external service | its name = the plug file name, never a field
- literal_only: a setup service is a literal only (no value import; the tools read it by AST, never run it)
- need_match: a setup service shows when need matches (backend "<port>.<impl>" selected, a feature open, a connection provider with an open use, a messaging channel switched on, or always) | an empty match shows it as unused, never an error
- need_connection: need.connection = connection provider names (lib authBackend point connectionProviders) | open use = enabled in auth connections and its use item's domain open (auth openConnectionUses decides, passed in by pnpm ops setup status) | the lib holds names only
- need_messaging_channel: need.messagingChannel = messaging channel item names (point messagingChannels), "<key>" or "<key>.<provider>" (shown only while the channel item's provider is that one, e.g. sms.twilio) | on = the item's enabled, read by pnpm ops setup status from messaging
- label: every setup service has label = a short name shown in the status table (e.g. Resend) | title stays the long heading | missing or blank fails pnpm check extensions
- category: every setup service has category = one id of SETUP_CATEGORIES (src/lib/setup/categories.mjs: id, table label, rows one | each, order = the status table's rows) | missing or unknown fails pnpm check extensions, a fork's definition too | a new category = Tier1 only (→ /order next-starter)
- names_not_values: env holds names with how (generated | run | console) and secret, never a value
- stage_marks: a per-stage rule of one env name is a mark on its entry (optionalIn + fallback = may be absent in that stage's file, publicUrlIn = a local URL there counts as missing) | stages development | production | the tools never special-case an env name
- guide_path: guide = docs/setup/services/<setup service name>.md (optionally #anchor) | after = existing setup service names | need.backend = existing "<port>.<impl>" (port = the select point's select.port) | need.connection = existing provider names | need.messagingChannel = an existing channel name before the dot
- env_link: every env.required name of a selectable implementation's declaration is in the env of a setup service shown for it (need.backend has "<port>.<impl>", or need.always) | missing: an upstream (Tier1) implementation fails pnpm check extensions, a fork's own implementation only warns (D20)
editing:
- no_runtime_reader: the generated list src/wiring/setup.ts has no runtime reader | the tools (pnpm check extensions, pnpm ops setup status) read the setup services by AST through scripts/structure/extensions/setupServices.mjs readSetupService, one reader
read: fields → API | a setup service example → Usage | the point → Extension
