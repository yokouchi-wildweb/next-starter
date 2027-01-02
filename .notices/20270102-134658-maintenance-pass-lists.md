# DOWNSTREAM NOTICE id:20270102-134658-maintenance-pass-lists
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261026-152333-shared-shelf.4r | commit:- (this commit)
date: 2027-01-02T13:46:58+09:00
severity: action-required
checkpoint: maintenance-pass-lists
resolves: 20270102-133553-maintenance-api-allowlist-like-pages
change: what passes during maintenance is now an upstream list plus the fork's own additions and removals, for pages and for API writes, in src/config/domains/setting.config.ts
- old → new: maintenance.allowedPaths, maintenance.allowedPrefixes (whole arrays) → maintenance.pages: { add, remove } | new: maintenance.apis: { add, remove } | the old keys are gone: writing them is a type error
- notation = the feature gate's (src/lib/pathPattern): "/x" = it and all below, "=/x" = only it, "*" = one segment ([id]) | an API entry may start with methods: "POST /api/x", "PUT,DELETE /api/x/*" | a wrong entry stops the config at load
- apis works at the normal level on write routes, own routes and generic CRUD alike | "always" routes cannot be removed, strict ignores additions, read-only GETs pass as before
- the sign-up pages are closed during maintenance by default: /signup, /signup/register, /signup/complete, /entry, /auth/continue (their API writes were already refused) | no API opens without a fork setting
- RouteMaintenanceDeps has an optional routeSetting (only for a fork with its own routeFactoryMaintenance item)
why: a fork could choose pages but not APIs, and the default opened the sign-up page while its submit was refused (503)
required_actions:
1. `git grep -n -E "allowedPaths|allowedPrefixes" -- src/config/domains/setting.config.ts` | no hit → nothing to do
2. Hit, and the override only takes the sign-up pages out of the old default → delete the maintenance override: that is the default now (pandora's held change of 2027-01-02 is this case; its /entry and /auth/continue close too)
3. Hit, anything else → write the difference from the old default as maintenance.pages: a page you had added → add, "=/x" for exactly that page or "/x" for an old allowedPrefixes entry | a default page you had left out → remove, "=/x" | the API writes an added page calls → maintenance.apis.add
verify: step 1 prints nothing | with maintenance on and signed out, `curl -s -o /dev/null -w '%{http_code} %{redirect_url}' <origin>/signup` prints 307 and /maintenance
manual_steps: -
refs: src/domains/core/setting/README.md (メンテナンス中に通す画面と API), src/domains/core/setting/config.ts, src/domains/core/setting/utils/maintenancePass.ts
notes: a fork that wants sign-up open during maintenance copies the full page + API example of that README | never remove the login pages or login APIs: admins could not turn the maintenance off | on 2027-01-02 no known fork's main overrides the old keys
