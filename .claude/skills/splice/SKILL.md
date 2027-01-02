---
name: splice
description: Walk the setup from pnpm ops setup status, one missing setup service at a time (guide only / agent does it in its own browser, human scenes handed back / value given); select = choose the backends again first, a service name = that service only | When asked to set up or finish external services or env values, to choose a backend again, after /settle or a take-in, or what is missing
argument-hint: "[select | <セットアップ定義の名前>]"
---

role: guide the setup services (src/lib/setup point setupServices) from the read-only status to done, one service at a time, with the user choosing how each service is done
source_of_truth: service rules, status states, output = scripts/operations/setup/README.md | service fields (run, check, humanOnly, env how / secret) = src/lib/setup/README.md | screen steps = each service's guide page docs/setup/services/\<service\>.md (index docs/setup/README.md) | the selection table = scripts/workflow/backend-selection/README.md | the processing stays in the commands
args: $ARGUMENTS | none → STEPS 1-7 | `select` → SELECT, then STEPS | a setup service name → ONE SERVICE
out_of_scope: deploy (pnpm live) | a production value without the user's evp permit (step 5) | running the app to check (/devcheck) | changing a setup service or a guide page (a gap → tell the user, file it as the owner's work)

## RULES (secrets — every step)
- a value never appears in a command argument, your own lines, a record or a commit | a secret (`secret: true`) not even masked in part
- a value read from a screen goes into a file in the scratchpad (never printed) → `pnpm workflow devcheck run env-add <name>` reads it on stdin → delete the file at once
- a value typed into a page reaches it from a file or a local one-shot source, never as a typed tool argument (tool calls are echoed)
- before any tool call, close every page whose title or URL holds a secret, a one-time link (signup, password reset) or a recipient address (the browser tool lists open tabs with titles and URLs)
- never write the user's own address (a test mail's recipient) anywhere | never read a DB column that may hold it
- login and two-step verification: the user types them, the agent never does

## SELECT (`select`: choose the backends again, then set up)
1. `pnpm workflow backend-selection show` → show each port: chosen implementation, the names it may take (`none` on an optional port) and the text it prints under the port for each name (what the choice can do, cannot do and also needs)
2. say once: choosing again changes which setup services show | `pnpm ops setup status --json` names the services each choice needs (e.g. phoneVerification firebase → firebase after gcpServiceAccount)
3. one port per message, the current choice as the default | STOP: wait
   - first line `(<k>/<n>) 口 <口>: 今 <名前>`, then one line per name it may take (the current one and `none` too) `- <名前>: <説明>`, last line `このまま / <名前>`
   - the text as show prints it, never shortened or left out: a name alone does not tell what the choice costs the user
4. each changed port → `pnpm workflow backend-selection set <口> <名前>` (it writes the table and regenerates; a refusal is printed — show it and ask again)
5. nothing changed → say so | then STEPS from step 1 (the newly shown services come up as missing)

## ONE SERVICE (`<name>`: that setup service only)
1. `pnpm ops setup status --json` → find the service by name or label (`services[].name` / `label`)
   - unknown name → list the service names from the output and stop
   - every file `state` `unused` (table `対象外`) → say why (its need: a backend not chosen, a feature closed, no condition) and offer `/splice select` or the feature's switch | stop
   - `state` `idle` (table `未使用`) → the user named it, so set it up: its names are the service file's `env` (`missing` is empty) | go to 3
   - a file `state` `unselected` (a port missing from the selection table) → `pnpm workflow backend-selection fill` first | stop
   - an after-service still missing → name it and offer `/splice <it>` first | stop
2. every file it needs `state` `done` (table `設定済み`) → say so | the service has `check` → offer to run it | STOP
3. otherwise STEPS 4-6 for this service only, then report it in one line (step 7 shape, this service only)

## STEPS
1. **files**: `.env.development` / `.env.production` missing (status prints `無いファイル`) → offer `pnpm ops setup env` (copies .env.example, fills the generated secrets) | STOP: wait for yes, run it once
2. **status**: `pnpm ops setup status` → show its output first, as printed (the box table by category, then the generated line, then `未設定の内訳・注意`) | read `pnpm ops setup status --json` for yourself (missingPorts, then per service label, category, need, after, humanOnly, per file state, missing names and `settings`)
   - a port missing from the selection table → `pnpm workflow backend-selection fill` first
   - a Vercel-linked checkout: the production column also reads Vercel's production env names (names only) | a name only on Vercel counts as set: the file's `vercel` list in `--json`, the cell `設定済み（Vercel）`
   - names read: a name set in `.env.production` but not on Vercel = the file's `localOnly` list in `--json`, the cell `手元のみ（デプロイ時に反映）` (set: the next production deploy `pnpm live` adds it to Vercel; `VERCEL_` names are not counted)
   - `hosting.vercel` `unread` (the line before the table: CLI missing, not logged in, offline) → the production column is local only: say so, and ask the user to fix it (`vercel login`) before any production step
   - `未使用` (`state` `idle`) = an external login open but with no key anywhere: never count it as `未設定`, never ask how to set it up on your own | name it once under the list of step 3 and in the report; the user wants it → `/splice <name>`
   - no row `未設定` (every row `設定済み`, `未使用` or `対象外`) → report done (template in step 7) and stop
3. **order**: the setup services with a file `state` `missing` (table `未設定`), in the printed order (after first; a service whose after-service is still missing waits for it)
   - show the list once, then one service per message:
   ```
   未設定のセットアップ定義: <n> 件（上から順に進めます）
   - <区分> <label>  未設定: <名前, …>（<ファイル>）
   使うなら設定できる（未使用）: <label>, … | なし
   ```
4. **per service**: read the service file (`<owner>/plugs/setupServices/<service>.ts`: run, check, console, humanOnly, env how) and its guide page, then ask once, every service anew (never carry the last answer over):
   ```
   (<k>/<n>) <区分> <label> — <題>
   未設定: <名前, …>（<ファイル>）
   人にしかできない場面: <login / identity / payment / consent | なし>
   手順: <guide のページ>
   進め方を選んでください:
   1. 案内だけ（手順の要点を示し、ボスが進めて値を入れる）
   2. エージェントがやる（管理画面もエージェントが操作し、人の場面だけボスに渡す）
   3. 値を渡す（ボスが値をくれて、エージェントが env に書く）
   ```
   STOP: wait for the choice
5. **do the chosen way**:
   - 1 guide only: give the guide page's `## 手順` as short bullets and the env names to bring back | STOP: wait for the user's `済`
   - 2 agent does it, in this order:
     - the service's `run` (and the guide's commands that need no human scene): fill its `<…>` from status and the env names, show the full line, then run it | one command at a time
       - a `run` that writes the development env itself (gcs) → never write those names again | the production lines it prints → pass them as printed (the value rules below), names a later status still misses only
     - a console screen: the agent works it in its own browser (Playwright), following the guide page | ask the user to log in there first (`console` of the service)
     - a humanOnly scene (login, identity, payment, consent), a choice that bills, or a decision the guide gives to an admin → stop at it, say in one line what to do on the open screen and what comes back | STOP: wait for the user's `済`, then go on
     - a value shown once (an API key, a client secret, a service account key file) → take it into a file at that moment (RULES)
     - a sign-in flow handed to the user expires (the connection flow is 10 minutes) → open it only when the user is ready
   - 3 the user gives the value: ask for the names this service misses | STOP: wait for the values
   - production, before creating anything for it (a `run` or console step that makes a production resource: a bucket, a key, a project) or writing a value: read `--json` again
     - a name in the production file's `vercel` list (or the service's production cell `設定済み（Vercel）`) is set on Vercel → skip it: never create, regenerate or write it
     - a name in the production file's `localOnly` list (cell `手元のみ（デプロイ時に反映）`) → never rewrite it: the next `pnpm live` adds it | to send it now: /vercel `env-add <name>... production` (one permit for the run)
     - `hosting.vercel` `unread` → stop before the production part and say why (it may already be on Vercel)
   - a file's `settings` list in `--json` (the line `設定: 未設定 …`) = a value in the code, not env: never ask for it as an env name, never write it to an env file
     - `missing` empty, only `settings` left → skip the three ways of step 4: ask for the one value the line names (the mail sender: an address on the domain verified at the mail service) | STOP: wait
     - write it where the line says (`src/business/business.ts` still `source: "sample"` → `pnpm ops business from-example` first) | committing it is the user's word
     - keys missing too → do the keys first, then this
   - writing a value (ways 2 and 3): only after the user's yes for this service
     - `.env.development` → `pnpm workflow devcheck run env-add <name>` with the value on stdin (the command never prints it)
     - `.env.production` → only on the user's own `/allow evp` (or their words relayed): `pnpm workflow devcheck danger evp` → its `pnpm ops setup env-production <name>...`
     - a Vercel-linked checkout → /vercel `env-add <name>... production` instead (writes Vercel and the file)
     - production: all of this service's production names in one run (one permit is one run) | one name = the value on stdin | two or more = a scratchpad file of `NAME=value` lines passed by `--value-file`, deleted right after
6. **re-check**: `pnpm ops setup status` → show it | the service's files it needed `state` `done` in `--json` (its row `設定済み`) → its `check` when it has one (show the line, run it, report pass or what failed) → next service (step 4) | still `missing` (`未設定`) → name the missing names (and the `settings` line) and ask again how to go on
7. **report** once at the end (or when the user stops):
   ```
   準備: 設定済み <a> / 未設定 <b> / 未使用 <d> / 対象外 <c>（<ファイル>。設定済み（Vercel）は設定済みに数える）
   - 手元のみ（次の pnpm live で Vercel に足される）: <区分> <label> — <名前, …> | なし（今送るなら /vercel env-add <名前>... production、許可 1 回）
   - 設定済みにしたセットアップ定義: <区分> <label>, …
   - 残り: <区分> <label> — 未設定の名前 | なし
   - ボスの番: <本番の env・人の場面で残った物 | なし>
   ```
   STOP: the next service or a re-run only on the user's word
