---
paths:
  - "src/domains/core/user/**"
  - "src/config/domains/user.config.ts"
  - "src/**/plugs/{userAdminManageTabs,userLifecycle,userMypageMenu,userProviderAccount,userReservedNames}/**"
---
# domains/user
what: users (admins too), roles, status history, display names, delete cleanup | userService
use: always
change: counterpart = src/config/domains/user.config.ts | override = <name>.override.ts | add = items in your own domain's plugs/<point>/ (user's points)
rules:
using:
- no_raw_users_write: users and names are written only via userService (identity-bearing users: auth createWithIdentity on the signup submit, which alone calls userService.createSignupUser) | refusing withdrawn users = auth config withdrawn (one judgement in auth signup), never a writer option
- identityless_create: a user with no login identity (demo, simulator rows like local "simulator:<uuid>" without a password, admin-side records) → userService.createIdentitylessUser (via demo | seed | admin) | never createWithIdentity or a raw insert for them
- self_update: routes with user input → userService.updateSelf, not update
- secrets: findByIdWithSecrets / listActiveByEmail output never reaches HTTP
- ip_search: IP lookups → userLoginEvent, not metadata
- user_name: names from outside → sanitizeUserName, no own forbidden-char list
- name_write (MANDATORY): every write path to users.name uses the shared schemas (entities/userName.ts) and withUserNameGuard, never name rules inline | uniqueness = an app-layer check, not a DB constraint
- status_write (MANDATORY): any code that writes users.status calls recordStatusTransition (services/server/statusHistory.ts)
- no_user_columns: no analytics columns on users → per-concern satellite tables (aggregation axes = typed columns, long tail = jsonb extras)
- delete_one_by_one: delete users one by one (softDelete)
- bulk_fields: no side-effect columns in bulkUpdate.fields (status, role, name, email, phone, password, isDemo)
- reserved_fast: userReservedNames providers read locally only (memory / local table; run under an advisory lock), names normalized as normalizeUserNameForComparison
- no_copy: modal tabs → userAdminManageTabs | mypage cards → userMypageMenu (no gate checks) | avatar → useAvatarChange | user list → useGeneralUserListTable
- menu_own: edit your own mypage item in place, no override | new action kind → /order
- wallet_gate: a file importing wallet parts checks useGate().enabled("wallet")
- lifecycle_items: a userLifecycle item writes derived rows / same-DB data in the tx stage with the passed tx | external effects → enqueueOutbox(tx, …) only | getAuthOperations in a tx stage throws (ProviderCallInLifecycleTxError) | afterCommit = loseable work only (cache tags, marks, metrics) | items stay light (bulk ops call per user), heavy work → outbox
- lifecycle_tx: a writer that runs userLifecycle inside its own tx opens the outermost tx with withUserLifecycleTransaction (else runUserLifecycle throws) | never run afterCommit work inside the tx
- provider_account: the revoke on banned / security_locked, the disable on banned (enable on banned → active) and the provider delete on hard delete = auth's userLifecycle items enqueueing auth.* outbox jobs, never a user writer | the items read the account from auth's identity tables (providerAccountOf)
  - login-name email / phone: the user writer that changes it calls the userProviderAccount item's setLoginEmail / setLoginPhone before its lifecycle TX and settles the intent inside it
- status_milestone: recordStatusTransition takes the tx and fires statusChanged itself | withdrawing a user → userService.withdrawUser (status, history, cleanup milestone)
- provider_columns: users.provider_type / provider_uid / local_password are nullable in the DB, non-null in the row type and User (nullableInDbOnly, D29) | creators still write them, nobody in user reads them (account kind, local account, login methods → the userProviderAccount item) | exception until 02-10: the guest demo condition (demo)
- identity_create: a creator of a login-capable user writes its identity in the same lifecycle TX through the userProviderAccount item: linkLocalAccount (own password: subject = the provider_uid it writes, hash) or settle (provider account) | guest / seed demo users stay identity-less
- unique_check: lockUserName / isUserNameTaken only if name.unique.enabled
- email_compare: emails are stored normalized (@/utils/normalizeEmail) and compared via helpers/emailMatch normalizedEmailEquals (lower(normalize(btrim(email), NFC))) until 02-10 lower-cases stored rows
- lost_on_rejoin: what a cleanup item deletes for good declares one line lostOnRejoin on the item (shown on the rejoin form)
editing:
- no_silent_password: newPassword with no password route → 400, never success
read: statuses → Overview | roles, bulk, search, avatar, list → Usage | columns, createSignupUser → src/domains/core/user/API.md API | mypage, cleanup, lifecycle → src/domains/core/user/Extension.md Extension | deletion, history → src/domains/core/user/Internals.md Internals
