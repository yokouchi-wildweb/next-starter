---
paths:
  - "src/domains/core/demo/**"
  - "src/config/domains/demo.config.ts"
---
# domains/demo
what: demo mode, demo login and the admin demo user list | a core domain with no table (the demo user mark = users.is_demo, owned by user) | config demoConfig, server demoLogin, hooks useDemoLogin / useBankTransferVisionDemo, admin list components/DemoUserList
use: always (always-open, declared) | its addresses are closed by the rules demoPages, demoLogin, adminDemoUsers (dependsOn demoLogin)
change: counterpart = src/config/domains/demo.config.ts (guestExpiry turns the guest cleanup on) | rows added for a new demo user = an item in user's userLifecycle point (<domain>/plugs/userLifecycle/<name>.ts, created stage, event.via === "demo")
rules:
using:
- mode_needs_pages: `mode.enabled: true` needs the feature demoPages open (declared in featureRequirements; pnpm check proxies stops the build otherwise)
- guest_condition_one_place: "guest demo user" = utils/guestDemoUser.ts only (SQL GUEST_DEMO_USER_WHERE + TS isGuestDemoUser, same meaning) = is_demo AND email null AND no auth identity (D52; identity through auth's withoutIdentitySql / identitiesOf)
- guest_expiry_via_user: the guest cleanup is the expiryRules item guestDemoUsers, deleting through userService.hardDelete one user at a time | never a raw DELETE on users, never a new cron
- array_override_replaces: a config values file's `mode.allowedPaths` / `mode.allowedPrefixes` replaces the whole array
editing:
- always_open: declared always-open (`export const alwaysOpen = true` in its extensionPoints.ts), so no rule lists it (check) (its proxy item demoMode, in its own plugs/, reads its values)
- reader_checks_feature: each reader of a value checks the feature that gives it meaning (demoMode → demoPages, session length → demoLogin, the list → adminDemoUsers)
- user_owns_rows: demo user rows and `is_demo` are user's (createGuestDemoUser, createDemoUser) and token issuing is auth's | demoLogin calls them, never writes users itself
read: config keys, readers → Extension | API, screens, services → API | gate and other domains → Internals
