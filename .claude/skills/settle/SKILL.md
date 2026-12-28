---
name: settle
description: Set up a repo just cloned from upstream as a new fork with one approval - install, ask everything once (business and legal values too), create the GitHub repo, write the answers file, show pnpm workflow init plan, run apply (it commits and pushes), then /local-settings and the tmux launch setup | When the user asks to set up a new fork, right after cloning upstream
argument-hint: "<name> [github-owner]  例: 88-base yokouchi-wildweb"
---

role: the conversation and the entry of the fork setup | the processing is the command `pnpm workflow init plan|apply|status` (what it writes, the answers file, idempotence: scripts/workflow/init/README.md) | steps outside the repo (GitHub, Vercel, external services): `docs/setup/新規プロジェクトの立ち上げ_フォークからデプロイまで.md`
rules: run only on the user's words (it creates a GitHub repo and pushes) | one approval only, at the plan (it includes the commit and push instruction) | never fill an answer by guessing: ask all of them in one question | keep upstream's history (shallow → run `git fetch --unshallow` first) | rerunning is safe: the command skips the steps already done

## 1. PRE-CHECK
status: `pnpm workflow init status` draws the road and the state table (read-only); show its output as printed, never draw it by hand | the skill passes only the stage (and `--asked`, `--repo`, `--answers`)
1. `pnpm workflow init status --stage=check` → show it, then act on each row's next move in table order:
   - clone `origin なし` → ask for the fork source URL; STOP: wait | `走らせ直し` = a rerun (go on, the plan shows the steps already done)
   - `履歴` `浅い` → run `git fetch --unshallow` (it only adds history) | `部品` `なし` → `pnpm install` now (the plan in 3 runs the repo's code)
   - GitHub `未ログイン` → ask for `! gh auth login`; STOP: wait | `gh なし` → ask the user to install gh; STOP: wait
2. `<name>` and `[github-owner]` from `$ARGUMENTS` | owner omitted → the login on the GitHub row
3. `pnpm workflow init status --stage=check --repo=<owner>/<name>` → show it | `リポ` `中身あり` → STOP: confirm it is safe as the push target

## 2. ASK (one question for everything the arguments and the conversation do not fix)
- `repo_id`: default `<name>` lowercased (lowercase, digits, hyphens)
- `tier`: `leaf` (default) | `middle` (has or plans downstream forks; may change later)
- the service's one-line description (Japanese OK; written in English into project.md)
- the agent policy: keep repo.json's `agent.*` as the fork source has them (default) or name the kinds to change (`pnpm workflow repo-json show` lists them)
- features to open or close (default: as the fork source; `pnpm ops features list`)
- business identity values: service name (default `<name>`), description, domain
  - derived when not answered (the plan names them): short name and sender name from the service name, url and sender address from the domain | ask only to override
- legal values shown on the legal pages: `launchedAt` (the service start date) and the company (name, representative, postal code, address, phone, contact address)
  - undecided → say that the example values (`20XX年X月X日`, the example company) stay on the legal pages until `src/business/business.ts` is changed
- Vercel plan: `hobby` (default; every cron runs once a day) | `pro`
STOP: wait for the answers

## 3. PLAN (one approval)
1. write the answers to `.agent/settle.answers.json` (untracked; shape: scripts/workflow/init/README.md `API`, business keys = the example values' keys incl. `launchedAt`, `company.*`) | origin = `git@github.com:<owner>/<name>.git`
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
- the repo URL, the remotes, the commit sha the command made
- the values in `.env.development` are secrets: say only that they are in the file
- legal values left as the examples (if any): name them and the file `src/business/business.ts`
- next moves for the user, in order:
  - open a new terminal and type `claude` again in the new repo (it opens inside tmux; the agent starts the dev server itself)
  - external services and env values: `/splice` (one setup service at a time; the agent can do the console work, the user only logs in and agrees)
  - the first admin, once the DB is set up: the dev server's `/admin/setup` (open only while there is no admin) → the user types the admin's address and password → `/admin/login`
  - register `CRON_SECRET` before deploying to Vercel (unset → every scheduled task stops with 401): a required next task
  - project.md has TBD lines (phase, direction, backend_status, domains, maker): fill them when decided
  - tmux not installed → `! sudo apt install tmux` / `! brew install tmux`, then `pnpm workflow tmux-launch setup`
- backends later: `docs/setup/新規プロジェクトの立ち上げ_フォークからデプロイまで.md` section `機能別に必要なバックエンド` and `docs/setup/services/` (one page per setup service)

language: reply Japanese | the answers file and project.md English
