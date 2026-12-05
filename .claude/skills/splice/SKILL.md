---
name: splice
description: Walk this repo's external-service setup - show pnpm ops setup status (every setup service done, missing or unused per env file), then take the missing services one at a time in after-order, asking per service whether to give only the guide, let the agent do it or take the value from the user, and hand every human-only scene back | When the user asks to set up or finish the external services or env values, after /settle or a take-in, or asks what is still missing
argument-hint: "[select | <セットアップ定義の名前>](骨組みでは引数なしだけ)"
---

role: guide the setup services (src/lib/setup point setupServices) from the read-only status to done, one service at a time, with the user choosing how each service is done
source_of_truth: service rules, status states, output = scripts/operations/setup/README.md | service fields = src/lib/setup/README.md | screen steps = each service's guide page docs/setup/services/\<service\>.md (index docs/setup/README.md) | the processing stays in the commands
args: $ARGUMENTS
skeleton: `select` (choose the backends again, then set up) and `<service>` (that service only) are the next sheet's work → with either arg, say so in one line and offer the no-arg flow | no browser delegation | no value-receiving command yet
out_of_scope: production env and deploy (the dangerous kinds: /allow evp, /vercel) | running the app to check (/devcheck) | changing a setup service or a guide page (a gap → tell the user, file it as the owner's work)

## STEPS
1. **files**: `.env.development` / `.env.production` missing (status prints `無いファイル`) → offer `pnpm ops setup env` (copies .env.example, fills the generated secrets) | STOP: wait for yes, run it once
2. **status**: `pnpm ops setup status` → show its lines as printed | read `pnpm ops setup status --json` for yourself (missingPorts, then per service need, after, humanOnly, missing names per file) | a port missing from the selection table → `pnpm workflow backend-selection fill` first
   - none `足りない` → report done (template in step 7) and stop
3. **order**: the setup services with a `missing` file, in the printed order (after first; a service whose after-service is still missing waits for it)
   - show the list once, then one service per message:
   ```
   足りないセットアップ定義: <n> 件（上から順に進めます）
   - <名前>  <題>  足りない: <名前, …>（<ファイル>）
   ```
4. **per service**: read the service file (`<owner>/plugs/setupServices/<service>.ts`) and its guide page, then ask once, every service anew (never carry the last answer over):
   ```
   (<k>/<n>) <名前> — <題>
   足りない: <名前, …>（<ファイル>）
   人にしかできない場面: <login / identity / payment / consent | なし>
   手順: <guide のページ>
   進め方を選んでください:
   1. 案内だけ（手順の要点を示し、ボスが進めて値を入れる）
   2. エージェントがやる（人の場面はボスに戻す）
   3. 値を渡す（ボスが値をくれて、エージェントが env に書く）
   ```
   STOP: wait for the choice
5. **do the chosen way**:
   - 1 guide only: give the guide page's `## 手順` as short bullets and the env names to bring back | STOP: wait for the user's `済`
   - 2 agent does it: run only the guide page's commands that need no human scene (e.g. `pnpm ops storage setup`, `pnpm ops setup env` for generated secrets), one at a time, each shown before it runs
     - a humanOnly scene of the service (login, identity, payment, consent) or any screen of a console → hand it back in one line (what to do, where, what to bring back) | STOP: wait, never act in the user's browser
   - 3 the user gives the value: ask for the names this service misses | STOP: wait for the values
   - writing a value (ways 2 and 3): only after the user's yes for this service | `.env.development` → `pnpm workflow devcheck run env-add <name>` with the value on stdin (the command never prints it) | `.env.production` and the hosting env → the user's part (/allow evp, /vercel), never by you
   - a value never appears in your own lines, a secret (`secret: true`) not even masked in part
6. **re-check**: `pnpm ops setup status` → the service `済` in the files it needed → next service (step 4) | still `足りない` → name the missing names and ask again how to go on
7. **report** once at the end (or when the user stops):
   ```
   準備: 済 <a> / 足りない <b> / 使わない <c>（<ファイル>）
   - 済にしたセットアップ定義: <名前, …>
   - 残り: <名前 — 足りない名前 | なし>
   - ボスの番: <本番の env・人の場面で残った物 | なし>
   ```
   STOP: the next service or a re-run only on the user's word
