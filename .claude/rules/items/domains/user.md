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
- identityless_create: a user with no login identity (demo, simulator rows without a password, admin-side records; the row id is the only handle) → userService.createIdentitylessUser (via demo | seed | admin) | never createWithIdentity or a raw insert for them
- self_update: routes with user input → userService.updateSelf, not update
- no_secrets_on_users: passwords, lock counts and login identities live in auth's tables (auth_password_credentials, auth_identities), never a users column
- ip_search: IP lookups → userLoginEvent, not metadata
- user_name: names from outside → sanitizeUserName, no own forbidden-char list
- name_write (MANDATORY): every write path to users.name uses the shared schemas (entities/userName.ts) and withUserNameGuard, never name rules inline | uniqueness = an app-layer check, not a DB constraint
- status_write (MANDATORY): any code that writes users.status calls recordStatusTransition (services/server/statusHistory.ts)
  - security_locked after failed logins = userService.lockForSecurity, called by auth only (auth owns when)
- phone_number: every number taken in passes PhoneNumberSchema (entities/phoneNumber.ts, one form per number) | compare with a stored number → phoneNumberForms / assertPhoneAvailability, search → phoneSearchForms (old rows may hold +810...)
  - recordStatusTransition frees number and verified mark on the move to withdrawn, except from banned (a freed number lets a banned person sign up again)
- no_user_columns: no analytics columns on users → per-concern satellite tables (aggregation axes = typed columns, long tail = jsonb extras)
- delete_one_by_one: delete users one by one (softDelete)
- bulk_fields: no side-effect columns in bulkUpdate.fields (status, role, name, email, phone, password, isDemo)
- reserved_fast: userReservedNames providers read locally only (memory / local table; run under an advisory lock), names normalized as normalizeUserNameForComparison
- no_copy: modal tabs → userAdminManageTabs | mypage cards → userMypageMenu (no gate checks) | avatar → useAvatarChange | user list → useGeneralUserListTable
- menu_own: edit your own mypage item in place, no override | new action kind → /order
- wallet_gate: a file importing wallet parts checks useGate().enabled("wallet")
- lifecycle_items: a userLifecycle item writes derived rows / same-DB data in the tx stage with the passed tx | external effects → enqueueOutbox(tx, …) only | getAuthOperations in a tx stage throws (ProviderCallInSceneTxError) | afterCommit = loseable work only (cache tags, marks, metrics) | items stay light (bulk ops call per user), heavy work → outbox
  - each milestone is a scene (lib/scenes, user.<milestone>) | required is mandatory (true or false, no default) | a failed optional item skips its afterCommit
- lifecycle_tx: a writer that runs userLifecycle inside its own tx opens the outermost tx with withAfterCommit (@/lib/drizzle) (else runUserLifecycle throws) | never run afterCommit work inside the tx
- provider_account: the session end + revoke on banned / security_locked / withdrawn, the disable on banned (enable on banned → active) and the provider delete on hard delete = auth's userLifecycle items enqueueing auth.* outbox jobs, never a user writer | the items read the account from auth's identity tables (providerAccountOf)
  - login-name email: the user writer that changes it calls the userProviderAccount item's setLoginEmail before its lifecycle TX and settles the intent inside it | the phone number lives only in users.phone_number, never written to the provider; a writer checks assertPhoneAvailability first
- status_milestone: recordStatusTransition takes the tx and fires statusChanged itself | withdrawing a user → userService.withdrawUser (status, history, cleanup milestone)
- account_kind: account kind, local account and login methods come from the userProviderAccount item (auth's identity tables), never a users column
- identity_create: a creator of a login-capable user writes its identity in the same lifecycle TX through the userProviderAccount item: linkLocalAccount (own password: subject = a new random id, hash) or settle (provider account) | guest / seed demo users stay identity-less
  - console re-creation of a soft-deleted person with only a former base account (kind former): giveOwnAccount after the row is restored, same TX | never for demo creation
- unique_check: lockUserName / isUserNameTaken only if name.unique.enabled
- email_unique: emails are stored normalized (@/utils/normalizeEmail) and one email = one account across every row (users_email_uq, withdrawn and soft-deleted rows too; D73) | a writer checks with helpers/emailMatch assertEmailFree and wraps raw inserts / updates in withEmailUnique (same 409)
  - Gmail dot variants: self sign-up and email change look up finders/listBySameMailbox (index users_gmail_mailbox_idx, not unique) | its expression = helpers/emailMatch sameGmailMailbox, change both together
editing:
- no_silent_password: newPassword with no password route → 400, never success
read: statuses → Overview | roles, bulk, search, avatar, list → Usage | columns, createSignupUser → src/domains/core/user/API.md API | mypage, cleanup, lifecycle → src/domains/core/user/Extension.md Extension | deletion, history → src/domains/core/user/Internals.md Internals
