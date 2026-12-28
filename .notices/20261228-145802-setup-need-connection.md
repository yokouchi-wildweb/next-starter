# DOWNSTREAM NOTICE id:20261228-145802-setup-need-connection
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261106-115003-fork-init-redesign.1-setup | commit:927e11384
date: 2026-12-28T14:58:02+09:00
severity: info
checkpoint: setup-need-connection
change: SetupNeed gains connection (connection provider names, lib authBackend point connectionProviders): a setup service shows when that provider has an open use (enabled in auth connections and the use item's domain open; auth openConnectionUses in services/server/connections/openUses.ts decides, pnpm ops setup status passes the facts in); the upstream login definitions google / line / x now use need { connection: [<self>] } instead of need {} (optional), so pnpm ops setup status shows them as needed (未設定 without values) when your connections open a use, 対象外 when none is open; the features column shows the open uses' labels (ログイン, 通知, 連携); pnpm check extensions rejects an unknown need.connection name
why: login keys are needed exactly when the auth config opens a use of that provider, not only when some value happens to be set
required_actions: none
verify: `pnpm ops setup status` shows the login rows by your auth connections (src/config/domains/auth.config.ts) and feature switches
manual_steps: -
refs: src/lib/setup/README.md, .claude/rules/items/lib/setup.md, scripts/operations/setup/README.md, src/domains/core/auth/README.md, council 20261106-115003-fork-init-redesign build b1 order 33 (D49, D50)
notes: a fork's own login setup definition may use need { connection: ["<provider>"] } the same way (optional; need {} keeps working as before). With upstream defaults: Google needed (login), LINE needed (login, notify), X 対象外 (its open use api belongs to domain userXProfile, feature userXProfile closed by default). Fork-specific impact: not checked.
