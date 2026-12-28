# DOWNSTREAM NOTICE id:20261228-143419-setup-status-table
from: git@github.com:yokouchi-wildweb/next-starter.git | branch:build/20261106-115003-fork-init-redesign.1-setup | commit:c8966847f
date: 2026-12-28T14:34:19+09:00
severity: action-required
checkpoint: setup-status-table
change: every setup service (SetupService, <owner>/plugs/setupServices/<name>.ts) now requires label, a short name shown in the setup status table (e.g. "Neon", "Resend", "JWT 署名鍵"); pnpm ops setup status prints a box table (one row per category: 区分 / 採用サービス / 利用機能 / 開発環境 / 本番環境, cells 設定済み / 未設定 / 対象外, a hosting row Vercel 連携済み / 未連携 last) with 未設定の内訳・注意 below; --json keeps missingPorts and services (each gains label, category, features) and adds table and hosting; /splice and /settle read the table words
why: a fork's own setup definitions without label now fail pnpm typecheck (SetupService.label is required) and pnpm check extensions (a missing or blank label is a problem, forks too)
required_actions:
1. take the merge (upstream definitions already carry label)
2. list your own setup definitions: `git ls-files 'src/**/plugs/setupServices/*.ts'` minus the upstream ones (`git ls-tree -r --name-only <upstream>/main -- src` | grep plugs/setupServices); in each, add `label: "<short name>"` right after `title`: the service or product name (Neon, Stripe …), or for a generated secret what it is (JWT 署名鍵 style); keep the longer text in title
3. a tool or script of yours that parsed the plain output of `pnpm ops setup status` (the words 済 / 足りない / 使わない): read `pnpm ops setup status --json` instead (files[<file>].state = done | missing | unused | unselected)
verify: `pnpm check extensions` passes (no label problem line); `pnpm typecheck`; `pnpm ops setup status` shows your services in their category row with their label
manual_steps: -
refs: src/lib/setup/README.md, .claude/rules/items/lib/setup.md, scripts/operations/setup/README.md, scripts/structure/extensions/setupServices.mjs, .claude/skills/splice/SKILL.md, council 20261106-115003-fork-init-redesign build b1 orders 31, 32 (D44, D48)
notes: upstream labels: neon=Neon, firebase=Firebase, gcpServiceAccount=GCP サービスアカウント, gcs=Google Cloud Storage, resend=Resend, sendgrid=SendGrid, google=Google, line=LINE, x=X, appBaseUrl=アプリの公開 URL, jwt=JWT 署名鍵, encryption=暗号化キー, cron=定期処理キー, unsubscribe=配信停止の署名鍵. The secret category row shows 自動生成(N 件) (category summary "generated"). Fork-specific impact: not checked.
