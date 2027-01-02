---
paths:
  - "src/lib/routeFactory/**"
  - "src/config/lib/routeFactory.config.ts"
  - "src/**/plugs/{routeFactoryDevice,routeFactoryMaintenance,routeFactoryRateLimit,routeFactoryUser}/**"
---
# lib/routeFactory
what: the generic API route factories (createApiRoute, createDomainRoute / createDomainIdRoute, createMeRoute, createDeviceRoute, enforceAccessRule) | routes import the wired version @/wiring/apiRoute (src/wiring/apiRoute.ts)
use: always
change: counterpart = src/config/lib/routeFactory.config.ts (recaptcha threshold / v2Threshold defaults) | add = a fork's own principal factory in src/wiring/<name>.ts built from createRouteFactories | points routeFactoryUser, routeFactoryRateLimit (exactly one: auth, rateLimit) and routeFactoryDevice (0-1: pairedDevice; empty = no device routes)
rules:
using:
- public_read_all_public: generic read "public" only when every record is public (search, count, relations too)
- user_skip_untouched: `user: "skip"` only on public routes that never read ctx.user
- unavailable_is_retry: 503 route_user_unavailable = retry, never treat it as signed out
- actor_required: generic create / update never take a user | work needing one = own route → business method with the principal as a required argument → close the generic write
- no_soft_actor: never an optional actor after tx, a session read inside a service or authorization by AuditContext | callers without a user call named system methods
- owner_server_side: a self-owned row's user_id comes from ctx.user.userId; input changing the owner is rejected; createMeRoute proves sign-in only, the owner check is the business method's
- device_scope: device routes take store / table from device.scope, never a client id | a device never joins createApiRoute access | an existing route opened to devices adds the scope check
- demo_by_factory: demo skipping is the factory's
- return_url_confirms_nothing: a provider return route only redirects
- backend_errors: a BackendNoneSelectedError becomes 501 code backend_not_selected, any other BackendNotConfiguredError 500 code backend_not_configured (after DomainError, before the generic 500) | the body never names the port, implementation or missing env | a webhook answers its own 503 first
- maintenance_pass_only: during maintenance (the routeFactoryMaintenance item, upstream from setting; empty = never) write routes stop by declaration, not method | never as a convenience; the stop is the safe default
  - write route = POST / PUT / PATCH / DELETE, or a GET declaring `{ write: "pass" | "stop", display: "page" | "json" }` (a GET that writes the DB or sends out to a provider) | an undeclared GET is a read route
  - `maintenance: "pass"` (POST etc. only) only on a route whose stop locks admins out (login, logout) or hides why that login was refused (auth/password/account-status) | `maintenance: "always"` only on a route whose stop loses data even in the strict freeze (payment webhook / completion / provider return)
  - the declaration is the upstream default: a repo adds / removes routes at the normal level in the setting config `maintenance.apis` (items/domains/setting.md maintenance_pass) | "always" cannot be removed, strict ignores it
  - display: "page" = 303 to the maintenance page (routes reached by navigation) | "json" = 503 code "maintenance" | method × declaration = lint route-http-export
  - strict level: only "always" passes ("pass", effect GETs and bypass users stop) | every passed request runs inside the DB freeze (runWithWriteFreeze) and a WriteFrozenError maps to the route's display
- proxy_create_admin_entry: creating a record on behalf of another user goes through a separate admin entry, never the generic or the self route
editing:
- authz_before_demo: access is evaluated before the demo skip
- resolve_user_contract: resolveUser returns null = known absent, throws = cannot verify
- lib_knows_no_domains: principal types come as type params; never imports domains
read: pick a factory, user-needed work, webhooks → Usage | access table, principal, factories, errors → API | own factory → Extension | generic build → Internals | checks → Verification
