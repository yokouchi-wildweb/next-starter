---
name: settle
description: Set up a repo just cloned from upstream as a new fork with one approval - install, ask one question at a time (business and legal values too) with an answers table at the end, create the GitHub repo, show pnpm workflow init plan, run apply (it commits and pushes), then /local-settings and the tmux launch setup | When the user asks to set up a new fork, right after cloning upstream
argument-hint: "<name> [github-owner]  例: 88-base yokouchi-wildweb"
---

role: the conversation and the entry of the fork setup | the processing is the command `pnpm workflow init plan|apply|status` (what it writes, the answers file, idempotence: scripts/workflow/init/README.md) | steps outside the repo (GitHub, Vercel, external services): `docs/setup/新規プロジェクトの立ち上げ_フォークからデプロイまで.md`
rules: run only on the user's words (it creates a GitHub repo and pushes) | one approval only, at the plan (it includes the commit and push instruction) | never fill an answer by guessing: ask one question at a time (2 ASK) | keep upstream's history (shallow → run `git fetch --unshallow` first) | rerunning is safe: the command skips the steps already done

## 0. INSTALL (every time)
- `pnpm install` first, every run (fast when already done): `pnpm workflow init status` runs the repo's code, so it cannot start before the install
- it fails → show its output; STOP (the cause is outside this setup: node, pnpm, the network)

## 1. PRE-CHECK
status: `pnpm workflow init status` draws the road and the state table (read-only); show its output as printed, never draw it by hand | the skill passes only the stage (and `--asked`, `--table`, `--repo`, `--answers`)
1. `pnpm workflow init status --stage=check` → show it, then act on each row's next move in table order:
   - clone `origin なし` → ask for the fork source URL; STOP: wait | `走らせ直し` = a rerun (go on, the plan shows the steps already done)
   - clone `…そのもの` = this checkout is the fork source itself (e.g. Tier1's own work place), not a clone → show the row's reasons, say /settle runs in a new clone of it; STOP (ask nothing, write nothing)
   - `履歴` `浅い` → run `git fetch --unshallow` (it only adds history) | `部品` reads `あり` after 0 | `なし` = the install in 0 did not finish → run 0 again
   - GitHub `未ログイン` → ask for `! gh auth login`; STOP: wait | `gh なし` → ask the user to install gh; STOP: wait
2. `<name>` and `[github-owner]` from `$ARGUMENTS` | owner omitted → the login on the GitHub row
3. `pnpm workflow init status --stage=check --repo=<owner>/<name>` → show it | `リポ` `中身あり` → STOP: confirm it is safe as the push target

## 2. ASK (one question per message, the answers table last)
- start: `pnpm workflow init status --stage=ask --asked=0/9` → show it as printed
- each question = one message: `pnpm workflow init status --stage=ask --asked=<k>/9 --table=none` (the road line) + `(k/9) <what>`, the default, a recommendation with its reason in one line, how to answer in a word | STOP: wait for the answer, then the next one
- order (prerequisites first, N = 9):
  1. the service's one-line description (no default, required; Japanese OK) → `overview` in English, `business.description` in the user's words
  2. service name: default `<name>` (short name and sender name derive from it)
  3. domain: default undecided (url and sender address keep the examples) | given → url and sender address derive from it
  4. `tier`: `leaf` (default) | `middle` (has or plans downstream forks; may change later)
  5. `launchedAt`, the service start date on the legal pages: default undecided (`20XX年X月X日` stays)
  6. the company values in one question (name, representative, postal code, address, phone, contact address): default undecided
     - undecided → the example company stays on the legal pages until `src/business/business.ts` is changed
  7. Vercel plan: `hobby` (default; every cron runs once a day) | `pro`
  8. the agent policy: keep repo.json's `agent.*` as the fork source has them (default) | name the kinds to change (`pnpm workflow repo-json show`)
  9. features to open or close: as the fork source (default) | `pnpm ops features list`
- never asked (decided or derived; the answers table shows them and the user may change them there): `repo_id` (`<name>` lowercased), `package_name` (= repo_id), `origin`, the derived business keys (short name, url, sender name and address)
- the user says `残りは全部既定で` (or the same in other words) → the questions left take their defaults; go to the answers table
- answers table:
  1. write the answers to `.agent/settle.answers.json` (untracked; shape: scripts/workflow/init/README.md `API`, business keys = the example values' keys incl. `launchedAt`, `company.*`; undecided = no key) | origin = `git@github.com:<owner>/<name>.git`
  2. `pnpm workflow init status --stage=ask --asked=<k>/9 --table=answers` → show it as printed, ask only for the row numbers to change
  3. rows named → rewrite those values, show the table again | `答えの表を出せない` → ask again for the answers its reasons name | nothing to change → 3 PLAN (no approval here)

## 3. PLAN (one approval)
1. the answers file is the one 2 wrote (rewrite it whenever an answer changes)
2. `pnpm workflow init status --stage=plan --repo=<owner>/<name> --answers=.agent/settle.answers.json` → show it (the `答え` row counts the plan's steps, the `tmux 起動` row says set or not)
3. `pnpm workflow init plan --answers=.agent/settle.answers.json`
   - exit 1 → show its reasons (e.g. the name clashes with an ancestor or an inbox), ask again for those answers only, rewrite the file, rerun the plan
   - lines `注意: <dir> は repo_id が読めない…` come from the name check reading other folders under the projects directory, not from this setup → show them as one line (count), never as a problem
4. present as bullets: the repo to create (`<owner>/<name>` private, or skipped as it exists) | the plan's lines as printed (the business line names the derived keys) | then `/local-settings` for this checkout's permissions
   - `tmux 起動` `済` → one line | `未` / `古い` → say what setup rewrites: the launch script shared by every repo (`~/.local/share/next-starter/claude-tmux.sh`), one line in `~/.bashrc` or `~/.zshrc`, a block in `~/.tmux.conf` | the user picks install or leave, in this same approval
STOP: one approval

## 4. EXECUTE (after approval, no confirmations)
1. `gh repo create <owner>/<name> --private --description "<name>: <一言説明>"` (exists → skip; an empty description → `gh repo edit --description`; README is shared by every repo, so this field carries the project name on GitHub)
2. `pnpm workflow init apply --answers=.agent/settle.answers.json`
   - a step fails → show its output, fix the cause (or ask), rerun the same command: it continues from the remaining steps
3. `/local-settings` (it shows its own plan and takes its own yes)
4. the tmux launch setup, only when the user chose install: `pnpm workflow tmux-launch setup` | exit 2 (no tmux) → do not stop; carry how to install it to the report

## 5. REPORT (Japanese)
- first `pnpm workflow init status --stage=report --repo=<owner>/<name> --answers=.agent/settle.answers.json` → show it as printed (the `答え` row reads `書く 0` when apply finished)
- then `pnpm ops setup status` → show it as printed (the box table of the external services by category, the hosting row last, `未設定の内訳・注意` below) | its rows `未設定` are what `/splice` takes next
- the repo URL, the remotes, the commit sha the command made
- the values in `.env.development` are secrets: say only that they are in the file
- company and date values on the legal pages left as the examples (if any): name them and the file `src/business/business.ts`
- next moves for the user, in order:
  - before the service is public: read and fix the wording of the 3 legal documents (terms, privacy, tradelaw) in `src/config/domains/legal.config.ts`, and set each `lastUpdatedAt` to the day of the fix
    - apply copied the examples there; a production build no longer stops on unread wording | the user may ask the agent to draft the changes, the user decides the text
  - open a new terminal and type `claude` again in the new repo (it opens inside tmux; the agent starts the dev server itself)
  - external services and env values: `/splice` (the table's `未設定` rows, one setup service at a time; the agent can do the console work, the user only logs in and agrees)
  - the first admin, once the DB is set up: the dev server's `/admin/setup` (open only while there is no admin) → the user types the admin's address and password → `/admin/login`
  - going public, after `/splice`: `vercel link` once, then `pnpm live` (it adds the `.env.production` names Vercel lacks, `CRON_SECRET` included: nothing to register on the Vercel screen; it stops first when no public URL is set) | what to look at before it: the guide's section `6. Vercel へのデプロイ`
  - project.md has TBD lines (phase, direction, backend_status, domains, maker): fill them when decided
  - tmux not installed → `! sudo apt install tmux` / `! brew install tmux`, then `pnpm workflow tmux-launch setup`
- backends later: `docs/setup/新規プロジェクトの立ち上げ_フォークからデプロイまで.md` section `機能別に必要なバックエンド` and `docs/setup/services/` (one page per setup service)

language: reply Japanese | the answers file and project.md English
