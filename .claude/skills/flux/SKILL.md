---
name: flux
description: On the downstream (fork) side, take in upstream changes and follow up DOWNSTREAM NOTICEs - fetch → split unapplied notices into segments per checkpoint → overview of all segments + a detailed plan of only the next one (incl. the upstream change sweep and the fork's follow-up) → approval → that segment's merge, code fixes, DB, backfill, verification, ledger, commit, push → present the next plan and stop | Default = one batch up to the next HUMAN GO segment (one approval, one pre-push check); next = one segment; n = n segments at a time, all = without stopping, to POSITION = end the sortie there, light = continue light segments without approval; a segment with a fix (fixes:) ahead stops and says so (a fix upstream marked pick: clean is cherry-picked right after its segment); tells this fork's follow-up state exactly whenever run; the pair of upstream's /sluice
argument-hint: "[steps:<呼び手の手順書>] [status | status --chain | [<n> | all] [to <checkpoint|commit>] [light] | notice id (省略で 1 区間ずつ止まりながら merge + 適用)]"
disable-model-invocation: true
---

role: as the **downstream (fork)**, take in the upstream repo's changes and handle **DOWNSTREAM NOTICEs** (follow-up notifications, `.notices/*.md`) | used for any upstream → downstream pair (T1→T2, T2→T3 …) | notices are written by upstream's `/sluice`; the fields written and read match the schema of `.notices/README.md` | spec detail: `.notices/README.md`

## ATTACHED FILES (the steps they hold are there only: read each when its condition hits)
the following files in this folder hold rules needed only by forks / segments that meet their condition | `→ relay.md` / `→ moved.md` throughout the body point to them
- **`relay.md`** (relay, 3 or more Tiers): read before building segments when any of these hits:
  - the direct upstream is a middle Tier (OWN FORK IDENTITY AND LEDGER 5 below)
  - any notice in the tree (applied ones included) or incoming has `covers:`
  - own `tier` is root or middle (OWN FORK IDENTITY AND LEDGER 5 below; declaration missing / wrong → stop there)
  - mode is `status --chain`
- **the caller's steps file** (argument `steps:<path>`, a tool that runs /flux its own way): read it **first, before anything else**, and follow it | where it says nothing, this skill holds as written | it says itself where the ledger, the checks and the push happen (and any modes or cues of its own)
- **`patterns.md`** (the 3 merge patterns: Backport / Refine / Handoff): read before the overview of every run that builds segments | the plan names a pattern where it applies, in its line form, and takes the usual approval
- **`moved.md`** (porting moves / renames): any notice of the next segment (covers side and covered side included) has `moved:` → read it before that segment's detailed plan (step 2)
- notice id mode (no reconnaissance, no segment building): judge the same conditions for the target notice and this fork; when they hit, read before step 5

## FOLLOW UPSTREAM'S LATEST STEPS (right after fetch, in every mode)
the `/flux` version a fork merged can be many segments older than upstream's, and the more a fork lags the later the fixed steps reach it | so read the **direct upstream's tip version**, not the fork's (in multi-tier, the parent's tip; a calling tool follows the same rule)
1. after `git fetch <upstream>`, `git diff --quiet HEAD <upstream>/<branch> -- .claude/skills/flux/ .claude/skills/fmt/` | no diff → go on with this text
2. a diff → read `git show <upstream>/<branch>:.claude/skills/flux/SKILL.md` and from then on **follow that text** (not this one) | attached files it refers to (`relay.md` / `moved.md`, `.claude/skills/fmt/flux-stop.md`, etc.) are also read as upstream's version with `git show <upstream>/<branch>:<path>` | add one line `/flux: upstream <短 sha> の手順で実行` to the first report
3. tools upstream's steps need (scripts, pnpm scripts, tests, files) are missing from the fork's tree or of another version: skip those steps and put them in the report and in FINDINGS FOR UPSTREAM | never stop or fail because of it (the tools arrive with that segment's merge)
4. modes without fetch (notice id given) also do 1-2 when the `<upstream>/<branch>` ref exists | upstream's version cannot be read → go on with this text and write it in the report

## ORIGIN SYNC (catch up with this fork's own remote before building on HEAD)
another session or machine may have pushed this fork's branch (a /flux of its own included) | building on a stale HEAD counts notices its ledger already holds as unapplied, and the push at step 7d fails after the segment's merge and commit
1. `git fetch <remote of @{u}>` (the current branch's tracking branch `@{u}`, usually `origin/<branch>`) | no tracking branch → skip and write one line in the report
2. behind = `git rev-list --count HEAD..@{u}`, ahead = `git rev-list --count @{u}..HEAD`
3. behind 0 → go on (ahead > 0 = own unpushed commits, pushed with the segment)
4. behind > 0, ahead 0, clean work tree → `git merge --ff-only @{u}` | one line `origin に追いつく: <短 sha>..<短 sha>(N commits)` in the report
5. behind > 0 and ahead > 0 (diverged) → no rebase, merge or reset on your own | show both sides (`git log --oneline HEAD..@{u}` / `@{u}..HEAD`) and options (`origin に合わせて手元を捨てる` / `手元を origin の上に載せ直す` / `ここで止める`); STOP: wait
6. `status` mode: steps 1-2 only, report behind / ahead, never merge

## PRINCIPLES
- **derive state from files and history, not events**: "the set of live notices in the tree" − "the set of inherited notices (judged automatically from the fork's founding point, below)" − "the set recorded in own fork ledger" = unapplied | who merged and when does not matter (a manual merge / a merge on GitHub / this command's merge are all the same)
- **plan in detail only the next batch, approve per batch** (default batch = the segments up to the next HUMAN GO SEGMENT; `next` = one segment; MODES)
  - the remaining segments stay a one-line overview each (material for the human to decide how far to go) | the notice's full text, upstream changes, conflict forecast, porting and fork follow-up spots are investigated and planned **only for the next segment**
  - read "next segment" as "next batch" (consecutive segments advanced on one approval; BATCHES below) | the agent may cut a batch shorter (one line of reason in the work memo)
  - leave the material of later segments unread: it fills the context and mixes into the decision at hand, and later segments' details change with the earlier merges, so working them out ahead has little value
- **stop at the end of a batch, present the next batch's plan and wait**
  - after approval, run that segment's merge, code fixes, DB operations, backfill, ledger, commit, then PRE-PUSH CHECKS and the push, with no confirmation in between; when the segment is done, report the result and **the next segment's detailed plan**; STOP: wait
  - `go` to that report = approval of the next batch's plan (one stop per batch)
  - the replies a segment end reads are the 4: `go` / `go last` / `再計画` / `ここで終える` (the words a calling tool sends; a person's other wording is read for which of the 4 it means) (`go last` = advance the segment of the shown plan, then end this sortie without making the next plan; GO LAST below | `再計画` = advance nothing, rebuild the next segment's plan and ask again; REPLAN below)
  - how far to go is fixed by the launch arguments (the reconnaissance and the plan file are cut to that width; to widen, end with `ここで終える` and relaunch with a width)
  - going on without stopping only with `all`; then repeat "plan → execute" per segment (each plan is made after the previous merge, which changes it)
  - either way, **hitting STOP CONDITIONS or HUMAN GO SEGMENTS below, stopping wins** (approval means "go on if it goes as planned", not "push through whatever comes up")
- **advance by segments**: split unapplied notices into segments per checkpoint (`checkpoint:`); per segment complete "merge → apply → ledger → commit"; before each push, PRE-PUSH CHECKS once over every segment the push carries (checks, verify, ownership check) → push"
  - **default: 1 notice = 1 checkpoint** (only notices upstream declared as exceptions with `checkpoint: -`, and notices named by a later fix's `skip_checkpoint:`, stay in the same segment up to the next checkpoint; old schema without the field = a checkpoint = the safe side)
  - stopped midway, the fork sits at the previous checkpoint; rerunning continues from there (state is derived by set arithmetic, so no extra record is needed)
- **align the fork clean per segment**: when committing a segment, the fork's code has fully followed that segment's upstream changes | whether a notice exists does not matter (changes upstream forgot to notice too)
  - parts, libs or core usage changed → find every use in the fork and align it to the new usage, even where the old usage still works (UPSTREAM CHANGE SWEEP below, step 6)
  - the next segment starts from an aligned fork (CONDITIONS TO MOVE ON below)
- **segment done**: each item of required_actions is done / not applicable (with reason) / kept → done
  - only 3 kinds may be kept: within a check's scope → a temporary permit with an order id (`open: <項目> | order:<id>`) | outside checks → the human's decision with a reason (`open: <項目> | human:<理由>`) | a migration the human split into another order (`open: <項目> | migration:<自分の受信箱の依頼の id>`, SPLIT A MIGRATION INTO ANOTHER ORDER below)
  - write them in the ledger `notes:`, list them in the next `/flux`'s first report | once settled, delete that `open:` | whether the next segment may start = CONDITIONS TO MOVE ON below
- **never close a segment that fails the ownership check**: a segment whose base has `src/lib/forkOwnership/intake.txt` → no push until the ownership check of PRE-PUSH CHECKS gives 0 (step 7c) | settle violations on the spot: move to an intake point / revert / temporary permit (no grace period)
- **approval of the application plan = explicit instruction to run every step, DB operations included** | while this skill runs, this rule wins over general rules like "ask the user for DB operations" | `[user-run]` steps (db push etc.) follow repo.json's policy: off → the in-session user run below | manual → ask for `/allow <switch>` and run it once after it (the /allow skill)
- **run inside a calling tool's tab whose steps file or role text says the human is asked elsewhere → never ask in that tab**: every approval, question, `[user-run]` step and `/allow` this skill would ask for goes the way that text says | the relayed `go` / words are the answer (the /allow skill takes them) | run by a person in their own session → ask in plain text as written here
- **chat is for humans; scripts and identifiers go to the work memo**: every stop's report is written in the format of `.claude/skills/fmt/flux-stop.md` (step 8) | file names, shas, notice ids, application steps and decision grounds go to WORK MEMO below, not chat

## CONDITIONS TO MOVE ON (the next segment starts when all 4 hold: later notices are written assuming a fork aligned to the earlier spec)
- check the 4 below one by one: 1, 2 and 4 at each segment's commit (end of step 6), 3 at the push that carries it (PRE-PUSH CHECKS), all 4 again at the stop after the push (step 4) | checking 1, 2, 4 before the commit = finding leftovers before the push
- one missing (in every mode: default, `<n>`, `all`, `light`, mid-batch) → settle it inside that segment, or stop as a stop condition | "the old usage still works" and "fix it later in a later segment" do not count as held
- [ ] **all architecture follow-up done**: the fork's code fully follows that segment's upstream changes (the notice's required_actions, the drift sweep, what UPSTREAM CHANGE SWEEP found, changes without a notice too) | no remaining calls of old APIs, compat shims, dependencies on old names / old paths (step 6 sweep and follow-up)
- [ ] **all data fixes done**: backfills, data migrations, `[user-run]` db:push all run, and the results checked by verify
- [ ] **checks passed and closed**: PRE-PUSH CHECKS (the check entry `pnpm check --phase=ship`, typecheck, lint, every notice's verify, the ownership check) passed at the push that carries the segment, the ledger written, committed and pushed
- [ ] **only allowed kinds kept**: the 3 of "segment done" above (`order:` = waiting on an upstream change / `human:` = the human's decision with a reason / `migration:` = migration split into another order), written in the ledger `open:` and the work memo `kept_old:` | nothing else kept
- a gap found after push (noticed a leftover at the segment-end check, etc.): settle it with an extra commit in the same segment (align the follow-up / run the data fix and verify) → PRE-PUSH CHECKS again → push → check the 4 again
  - never rewrite pushed ledger lines (write what was settled under `こちらの誤り` in the segment report) | the fix needs a fork-specific judgment → stop as a stop condition

## SPLIT A MIGRATION INTO ANOTHER ORDER (only when the human chooses it)
- guidance: whenever the next segment's plan has fork follow-up `あり`, add the effort estimate (file count, spot count, kind of work, rough labor) and the fixed line about splitting it into another order to move on (flux-stop `fork の追従`) | never judge whether to split; the human chooses
- how to choose: reply `再計画 移行は別の依頼` at a segment end or at the first approval (step 4 REPLAN below) | /flux rebuilds the plan without the migration, adds the range to split and the draft of the order to its own inbox (need / done_when / refs = target files and grep markers), and asks go again; STOP
- what can be split: only follow-up whose old usage still passes PRE-PUSH CHECKS (checks, verify, the ownership check) | what would stop passing (build breaks, data breaks, stops working by an upstream deletion) is never split; do it in that segment
- after go: before the segment's merge, file the order by the steps of `/order self`; with that id write `open: <項目> | migration:<id>` in the ledger `notes:` and `kept_old: <箇所> | migration:<id>` in the work memo
  - the filed order does not block moving to the next segment even when the migration is unfinished (4th of CONDITIONS TO MOVE ON) | once the order is settled (by handling it), delete the `open:`
- never file it on your own: only for segments where the human replied `再計画 移行は別の依頼` | a different thing from the /order to upstream (FINDINGS FOR UPSTREAM)

## WORK MEMO (where things not put in chat live)
- place: `.flux/memo.md` (outside git; one per worktree) | at every stop (steps 3, 4, final report, stop conditions) **rewrite it whole** | never delete it
- contents:
  - position (HEAD sha, segment k/N, state)
  - segment table (number | checkpoint label | merge target sha | notice id | marks for fix, porting, hotfix)
  - the next segment's script (application steps, conflict forecast, upstream changes and the fork's uses, ownership review judgments, check items, `[user-run]` join points)
  - decision grounds (relay criteria, excluded picked ones, Tier layout, light / human go judgment, the order chosen at a join)
  - per-segment `aligned:` `kept_old:` (below)
  - for resuming (sha and push state per segment, next merge target, decisions the human made, pending findings)
  - every upstream finding with its grounds and draft order text
- form of `aligned:` / `kept_old:` (keys English; a calling tool may copy them):
  - `aligned: <この区間で新しい上流の仕組みに作り直した fork のコード: 何を → どう(件数)。上流が持つパスから移したものも | none>` (every segment)
  - `kept_old: <古い使い方のまま残したもの・上流が持つパスに残した fork の編集: 箇所> | order:<id>` / `| human:<理由>` / `| migration:<id>` (only when something was kept; conditions = "segment done"; write the same in the ledger `open:`)
- reading: at the start of `/flux`, if the memo's HEAD equals the current HEAD, carry over the previous script and the human's decisions | otherwise ignore it (re-derive state from the ledger and git) | asked "which files conflict?" / "what is the merge target?" → answer from here
- a calling tool may copy the PLAN FILE and the aligned / kept_old from this memo

## STOP CONDITIONS (win over the run-to-the-end principle)
any of the following during a segment's merge / application → **stop without committing that segment and report** (earlier segments are committed, so the fork stays consistent):
- the `[user-run]` db:push diff includes data loss (DROP, a column deletion)
- PRE-PUSH CHECKS (check entry, typecheck, lint, verify) fail and the fix is not obvious (known failures excluded: FIXES below)
- the ownership check (step 7c) gave 1 (violation) or 2 (unverified) | this stop happens after the commit, before push: keep the segment's commit, do not push, stack the cleanup / fix in extra commits and rerun the check (no `git merge --abort`)
- and the cue for everything else: taking the change as it is would break the fork's behavior, data or intent and the fix is not obvious → stop and show what you found, the grounds and the options
  - e.g. its logic, its `.claude/rules/project.md`, a notice step that disagrees with reality, a move that cannot be re-applied, files changed outside the segment's diff at 5d, uses that cannot be aligned without a fork-specific judgment

how to stop:
- mid-merge (uncommitted) → `git merge --abort` back to before the segment | mid-application → leave the changes as they are and show what changed
- then present `何を見つけたか / 根拠(ファイル・差分・出力)/ 選択肢(手で直して続行・上記「区間の完了」の条件で残す・上流に報告して待つ)` (what was found / grounds / options; `区間の完了` = "segment done" of PRINCIPLES); STOP: **wait** | never skip or push through on your own
- resume on the user's instruction (same session → by that reply; after closing → `/flux` or a notice id continues from where it was)

## HUMAN GO SEGMENTS (stop before that segment even mid-`all` / mid-`light` / mid-batch)
- a segment whose plan has a DB step (db:push, backfill), downtime or a data move stops before its merge for the human's go, in every mode | a batch (`<n>`) is cut before it, and it gets its own approval
- `light` (the mode, and the `light` mark on the PLAN FILE's SEGMENTS row that a calling tool counts) = a segment planned in detail that has none of these, no hotfix or pick-clean pick, and whose `fixes:` origin is applied (FIXES below) | only the next segment / batch is judged (the rest of the overview is not read)
- such a segment is still one segment: its porting is shown and done with it, not sent back upstream as a notice-granularity problem (the weight is set by the fork's edits; shipped commits cannot be split) | a notice that brought heavy porting → one line in FINDINGS FOR UPSTREAM (d)

## FIXES (a segment with a fix ahead)
upstream writes `fixes: <notice id | commit:<sha>>` in a notice that fixes a bug of an earlier shipment (`.notices/README.md` section `修正(fixes)`) | stopping at the origin's checkpoint means sitting at a point with a known bug
- **matching** (from incoming.mjs's `fields`): read `fixes:` of each incoming / in-tree notice | a referenced notice id → that notice's segment; `commit:<sha>` → the segment whose merge-target range (previous segment's merge target → that segment's merge target) contains the commit = the origin's segment
  - the reference is found nowhere → report it (never skip silently) | the reference is an applied / inherited notice, or a commit already an ancestor of HEAD → `修正元は適用済み` (origin already applied)
- **origin unapplied**:
  - mark the origin's segment in the overview with `修正あり: 区間 K の <修正 notice>`
  - at the head of that segment's detailed plan show `この区間の <修正元> は区間 K の <修正 notice> で修正される`, ask in plain text `この区間を進めますか?(1 区間ずつ進める / ここで止める)`; STOP: wait | this stops mid-`all`, mid-`light`, mid-batch too (never passes without approval)
  - when the fix is a PICK-CLEAN FIX below, instead of this question put `直後に <修正 notice> を取る` in that segment's plan (ask this question before push only when it could not be taken)
  - never batch segments together automatically (deployment to production differs per fork and the user knows it; if push goes to production, the user decides whether to stop)
- **what failed in the origin segment's checks**: failures hitting files the fix notice's commit touches (`git diff --name-only <修正 notice の区切り点>^ <修正 notice の区切り点>`; commit given → that commit) may be written in the ledger `notes:` as `既知(修正は区間 K)` and committed (not a stop condition) | other failures as usual
- **the fix comes with its segment**: a fix known to be ahead is taken from upstream, not written again in this segment (the same fix conflicts at the later merge and leaves a fork-own version)
- **PICK-CLEAN FIX**: `pick: clean` in a fix notice's body = upstream's `/sluice` put only that fix on the broken point's tree and it held there (read in the body's last version, like every field; `.notices/README.md` section `修正(fixes)`, part `先に取れる印(pick)`) → cherry-pick it right after taking in the origin's segment, so a broken checkpoint is never pushed
  - whether it holds in this fork is decided on this fork's tree (the cherry-pick and PRE-PUSH CHECKS; it fails → undo, the behavior above) | `pick: -` / no field (not held there, or not tried; old notices included) → the current behavior above
  - target: unapplied, right after one of its `fixes:` references became applied (merged / picked in this sortie included), and the fix's adding commit is not yet an ancestor of HEAD | only notices of the direct parent (grandparent notices' `pick:` is not read → relay.md HOTFIX)
    - a fix of a fix is a target only when the earlier fix is applied / picked (upstream's judgment tried it on that tree too)
    - the origin applied before this sortie → take it before the first segment (contained in the first segment's merge target → arrives by merge, do not take it) | several → one at a time in history order
  - plan: in the origin segment's detailed plan, read the fix notice in full and add `直後に <修正 notice> を取る` with its required_actions and verify | that segment's approval doubles as approval of this pick (`all` does not stop either) | a segment with a pick is never a light segment
  - execute: after the commit of the origin segment's step 7b, before 7c, the same as HOTFIX execute 1-3 below (`git cherry-pick -x <修正の追加 commit>` → the fix's required_actions → follow-up and ledger in a separate commit; the ledger line by the ledger tool of step 7a with `--picked=<元の commit>`, `--notes=pick-clean after <修正元 id>`)
    - then PRE-PUSH CHECKS with the segment (the fix's verify included; content equal to an upstream version, base + the pick included, passes the ownership check as `upstream-version`) → one push
  - could not take it:
    - cherry-pick conflict → `git cherry-pick --abort`
    - checks / verify failed → undo the unpushed commits this pick made (`git reset --keep <区間の 7b の commit>`; never undo pushed commits)
    - either way, append `pick failed: <理由>` to `notes:` of the origin's ledger line and commit (when the fix is a side commit, that segment later stops at step 5a's side-commit check), ask the "origin unapplied" question above (`1 区間ずつ進める / ここで止める`); STOP: wait | one line in FINDINGS FOR UPSTREAM (b) (passed upstream's judgment but not in the fork)
  - later segments: ids recorded in the ledger are no checkpoints (same as hotfix) | that spot conflicts at a later merge → take the upstream side when the fork has no edit
- **origin applied**: no stop | mark the fix's segment in the overview with `適用済み <修正元> の修正` (a bug may be live in production; material for the user to set priority) | in that segment's detailed plan, look for the workaround of the time in `notes:` of the origin's ledger line and the fork-side diff, and put what becomes unneeded after the fix into the sweep
- **report**: at a segment end / final report, when the current position is past the origin and before the fix, one line `既知の未修正あり: <修正元>(修正は区間 K)。この位置でのデプロイに注意`

## HOTFIX (take it ahead, skipping what is in between)
a notice's commit for which upstream declared `hotfix:` is cherry-picked before the normal segments (`.notices/README.md` section `緊急修正(hotfix)`) | no dedicated command; found by reconnaissance in every mode | only those with a `hotfix:` declaration are taken, never arbitrary commits
- **finding** (from incoming.mjs's `fields`): the `hotfix:` field of incoming unapplied notices (the reason sentence in the body's last version) | original commit = that notice's adding commit (grandparent notices → relay.md HOTFIX)
- **when not to pick** (one-line reason in the overview): the first segment's merge target contains the original commit (arrives by merge) / every `fixes:` reference is unapplied (the bug is not in that fork yet; the origin's segment follows FIXES)
- **plan**: present the hotfix in the plan before the next segment, reading the notice in full (several → all in one plan, applied in history order)
  - stopping: default, `<n>`, `light` get approval here (never `light`); STOP | `all` reports 1-2 lines and goes on | `status` only displays
  - `いいえ` → skip it this time and go to the normal segments (it arrives by a later merge)
- **execute** (do steps 6-8 as follows):
  1. the upstream tip's version of the tool (a lagging fork's own one may lack the fix's handling): `node $TIP/scripts/workflow/notices/hotfixApply.mjs <元の commit> --upstream=<upstream>/<branch>` (TIP TOOLS)
     - in the fork's checkout (the tree must be clean) — every file settled without asking, one commit (`.notices/README.md` `緊急修正(hotfix)`):
     - files the tools read from the upstream tip (`.claude/skills/flux/`) → left out (`left-out`)
     - every file the fix changes → a 3-way merge (base = the original commit's parent, ours = the fork's HEAD, theirs = the fix; `merged`): the fork's later upstream changes stay (D135)
       - the fix deletes a file → deleted only when the fork's version equals the base (`deleted`) | the fix adds a file the fork has with other content → a conflict
       - a conflict on a file the fork never edited (its version = the merge-base's, only lagging) → not a stop: left to a later segment, unchanged (`lagging`; adding the fix's lines there would conflict in that segment's merge)
       - a generated file (the fork tree's intake row generated / region, a domain every-run output) → never merged or written: `regenerate <path> <command>` → run each command after the pick and commit its result with the pick (the generator reads the fork's sources with the fix applied)
       - a line list (intake row append, not JSON: CATALOG.md) whose merge conflicts → only the fix's added lines go in (`appended`) | no unique place for a block → `gap append <path>: <line>` (not a stop); the next segment's conflict on it = TAKE-IN TABLE row 5
       - any other conflict → nothing is changed, exit 1 with those files (`conflict`) → stop and give options (`手で解いて続行` / `この緊急修正を飛ばす` / `元の commit まで区間で進める` = resolve by hand and continue / skip this hotfix / advance by segments up to the original commit); STOP
     - a file the fix adds → added (`added`) | the file to fix is not in the fork's tree → skipped (`left-out`; it arrives with a later segment) — never a stop
       - `rename-candidate <path> <line>` (cue): upstream renamed that path between the merge-base and the fix (git's own rename lines, all of them; the tool chooses none) | apply the fix to the old place by hand, or wait for the segment that brings it: you decide, one line why in the ledger notes
     - `gap <rules|scripts|paths|imports|libs> <物>`: what the fix relies on that the fork's tree lacks (a rule's `paths:` that match nothing, a `pnpm` command of the notice's steps, a path the notice names, a relative import of a file it put in, a lib it reads) → write each in the report and the ledger notes; never a stop
       - `gap imports <file>: 先取りしても動かない(…)` = every import of that file is missing, or a name it imports is not exported by a file the fork has (`./lib.mjs (handoffFile が無い)`): the pick cannot run there until a later segment brings them
       - `gap libs <file> -> @/lib/<名>(lib が fork に無い)` / `gap libs <lib>/package.json: libs の <名> が fork に無い` = a lib the fix reads (an `@/lib/<名>` import, a lib's package.json `libs`) is not in the fork's tree: an earlier hotfix or a later segment brings it, so the pick cannot run there until then
     - its `notes` line goes into the ledger line's `notes:` as is (`hotfix pick; merged: …; deleted: …; added: …; left-out: …; lagging: …; regenerate: …; appended: …; gap: …`)
  2. the notice's required_actions (each pick in turn: 1 → 2 → 3, then the next pick)
  3. put the follow-up changes and the ledger in a commit separate from the pick commit (so the tier below can take only the pick commit)
     - ledger line: the ledger tool of step 7a with `--id=<id> --commit=<pick の短 sha> --upstream=<git merge-base HEAD <upstream>/<branch>> --picked=<元の commit> --notes=<…>`
     - never set `upstream:` to the original commit (the ownership check would misread the Tier1 version) | forks with downstream write `relay:` too, judged at the pick (relay.md RELAY JUDGMENT, case "hotfix pick": `relay-check.mjs --pick <元の commit>`)
  4. after the last pick: PRE-PUSH CHECKS once over all of them → one push → report
     - every pick's verify | the picked tree lacks `scripts/runner/phases/` → skip the entry and write it in the report | content equal to an upstream version, base + a pick included, passes the ownership check as `upstream-version`
     - the ownership check: the fork's tree without `src/lib/forkOwnership/intake.txt` → skip it, `所有の検査なし(後の区間で届く)` in the report and the ledger notes
- **after the pick**: rebuild the segments (ids recorded in the ledger are no checkpoints) | that spot conflicts at a later merge → take the upstream side when the fork has no edit
- **picked by hand already**: an unapplied notice in the tree whose adding commit is an ancestor of `<upstream>/<branch>` but not of HEAD (not in the ledger) → apply it in segment 0 and write the ledger line with `--picked` as above (regardless of `hotfix:`) | confirm the original commit with the line of `git log --grep "cherry picked from commit"`

## FINDINGS FOR UPSTREAM (findings)
- pile what you notice during application into the work memo (all of them + grounds + draft order text)
- at a segment-end report, show by role only **what was newly found in this segment**, with the running total (flux-stop `上流への所見`) | the final report shows all (none → `なし`)
- (e)(f) point at the fork itself; no draft order to upstream for them
- categories:
  - (a) upstream bugs / gaps (problems in the code taken in, missing tests)
  - (b) notice vs reality drift (steps do not fit, verify fails, an unwritten impact appeared) | **an upstream change that needed fork follow-up without a notice** (found by UPSTREAM CHANGE SWEEP below) always goes here as a missing notice (upstream must "ship a notice for changes that need follow-up")
  - (c) fixes this fork needed that look generic enough for other forks to need too (= `/order <上流リポ>` candidates)
  - (d) design concerns
  - (e) neglected temporary permits: entries of `pnpm workflow ownership check --json` whose permit is refresh / expired-resolved / expired-base, and leftovers; the state of the permit requests (checked like `/wen permits`)
    - a line whose request was rejected → show `戻す・可変域へ移す・別の方針で許可し直す` (revert / move to the intake point / re-permit under another policy) as required | the check unusable (base lacks src/lib/forkOwnership) → omit
  - (f) contradictions with the ownership rules in project.md: quote and point at lines of the fork's `.claude/rules/project.md` that disagree with upstream's ownership rules (`src/lib/forkOwnership/README.md`, CLAUDE.md CORE_FILES) (e.g. lines readable as: upstream files / routes may be deleted / renamed, core may be edited directly, things outside intake points may be changed)
    - **never a failure, never fix it** (project.md is the fork's, D34) | no disagreement → `なし`
- before giving a draft for (a)(c), check whether upstream already fixed it: `fixes:` of incoming notices, upstream's not-yet-taken commits on that file (`git log HEAD..<upstream>/<branch> -- <file>`) | fixed → no draft, write `上流で修正済み(区間 K / commit <sha>)`
- each item: 1-2 lines by role in chat | grounds (files, commits, output) and a one-line draft order live in the work memo
- **/flux run by a person: the human files the orders** | keep each in a form the user can file from the memo's grounds by typing `/order <上流リポ>` | an unattended run files only the cases that meet every HANDOFF condition (patterns.md) and reports them
- the ledger `notes:` holds deviations only; findings go to the report side (the ledger is the fork's record, not addressed upstream)

## OWN FORK IDENTITY AND LEDGER
1. own name = `repo_id` of `repo.json` at the repo root (every repo declares it; form = lowercase, digits, hyphens; reader and rules: `src/lib/forkOwnership/forkIds.mjs`; old form `fork_id:` in project.md → `pnpm workflow repo-json migrate`)
   - never derive the name from the origin URL | no line / `-` / wrong form → STOP: have the user decide and declare a name (default candidate = the repo directory name lowercased; names equal to an ancestor's ledger name or a section heading of `src/lib/CATALOG.md` not allowed)
2. own fork ledger = `.notices/applied/<名前>.md`, temporary permits = `.fork-ownership/<名前>.permits.txt`, own section heading in `src/lib/CATALOG.md` = the same name
   - no ledger → treat as a record of zero applied (created at the first application)
   - a ledger, permits or section heading of an old origin-derived name (`<owner>--<repo>`) remains → rename with `git mv` by the steps of the naming notice
3. other names' files in `.notices/applied/` are ledgers of middle Tiers or other forks (came in by merge) | **never mix them with own state** | reading them as reference is fine
4. **middle Tier's name** = `repo_id` of `repo.json` in the direct upstream's version (`<upstream>/<branch>`; old versions: `fork_id:` of project.md) | that version has `.notices/applied/<middle Tier name>.md` → the direct Tier is a middle Tier that itself follows its upstream as a downstream (→ relay.md) | none → the direct upstream is the top (Tier1) and grandparent notices do not exist
5. **downstream presence** = `tier` of `repo.json` (root / middle = yes, leaf = none; only reader `forkIds.mjs`): `node --input-type=module -e "import { readForkIdentity } from './src/lib/forkOwnership/node.mjs'; const i = readForkIdentity('.'); console.log(i.downstream ?? i.downstreamError)"`
   - `yes` = has downstream (judge relay → relay.md) | `none` = leaf
   - anything else (declaration missing / wrong) → never guess from the text; STOP: have the user add the declaration (`pnpm workflow ownership check` stops as unverified too)

## FINDING THE UPSTREAM
1. look for a remote other than origin with `git remote -v` (usually `upstream`)
2. none → ask the user for the upstream URL; STOP: wait, then `git remote add upstream <url>` and continue (never guess)
3. find upstream's default branch with `git ls-remote --symref <remote> HEAD`

## INHERITED (PRE-FORK) NOTICES (automatic judgment)
a fork starts by cloning the latest code, so **every notice already in the tree at the fork's founding point is applied by definition** (inherited) | not recorded in the ledger; derived from git history on every run and excluded from the unapplied judgment:
1. the fork's first own commit: the head of `git rev-list --reverse HEAD ^<upstream>/<branch>` (= the oldest commit reachable from HEAD but not in upstream) | fetched beforehand
2. **none** (the fork has committed nothing yet) → every live notice in the tree is inherited
3. fork founding point = that commit's first parent (`<first_own>^`) when it has a parent, else (a root commit = born from a GitHub template, etc.) the commit itself
4. inherited set = the notices added in the founding point's history ∪ the notice ids present in `git ls-tree -r --name-only <fork成立点> .notices/` (`incoming.mjs` computes it)
5. **shallow clone** (`git rev-parse --is-shallow-repository` is true): history cannot be walked, no judgment possible | run `git fetch --unshallow <upstream>` and go on (it only adds history); it fails → say so, or confirm the inherited range with the user; STOP (never treat everything as inherited on your own)
- never delete inherited notice files (cleaning bodies is the shipping repo's job; deleting downstream may conflict with upstream's cleanup at merge; exclusion by the judgment formula is right)

## MODES ($ARGUMENTS)
- **empty (default)**: FULL FLOW (below) by batches: the segments up to the next HUMAN GO SEGMENT (none → to the end; `to` → its end point), one approval, one PRE-PUSH CHECKS and one push (BATCHES below) | the agent may cut it shorter (one line of reason in the work memo)
- **`all`**: same as FULL FLOW, but only the first segment's plan gets approval; then repeat "next segment's plan → execute" per segment without stopping to the end (stops at stop conditions and HUMAN GO SEGMENTS) | for when the app need not be checked between segments, or a calling tool takes the whole run
- **`next`**: one segment at a time: stop after each segment and wait for the instruction to continue (step 4)
- **`<n>`** (integer ≥ 2): width n | plan the next n segments in detail as a "batch", advance them on one approval and stop | the next plan shown on stopping is n segments too (BATCHES below)
- **`to <checkpoint ラベル | commit>`** (end point; combinable with a width: `<n> to <位置>` / `all to <位置>`): end this sortie at the segment reaching that position (the first segment whose merge target contains the commit)
  - the approval width stays as given (none → the default batch) | batches and `all` are cut at the end-point segment too
  - mark the end-point segment in the overview and write `今回の出撃の外` for the segments beyond
  - after the end-point segment, make no next plan; give the final report (step 8) and end (a `go` at the segment end does not go further; to continue, launch anew)
  - the position is not in upstream's history → say so; STOP: wait for the human's answer (never guess) | already taken in → report there is nothing to advance this time and end (nothing to take in)
- **`light`** (combinable with a width and `to`: `light` / `2 light` / `to <位置> light`): at a segment end, when the next segment's detailed plan is `light` (HUMAN GO SEGMENTS above), continue with that plan without waiting for approval (report 1-2 lines of the segment report and the gist of the next plan)
  - before a segment that is not light, stop as default and get approval (STOP) | the first segment's plan always gets approval | stop conditions, HUMAN GO SEGMENTS and the end point still apply
- **`status`**: state report only | list fetch + unmerged commit count + overview of all segments (one line each, as in step 2) + the results of inherited / ledger matching, then end | **never merge or apply anything** (no detailed plan either)
- **`status --chain`**: report only the relay state per grandparent notice (no merge, no application) | output form → relay.md
- **`steps:<path>`** (combinable with every mode): a calling tool's steps file, read first (ATTACHED FILES) | the words after it are read as that file says (its own modes or cues), the rest as here
- **notice id / file name**: only that notice; do FULL FLOW from step 5 on (no merge; targets a notice already in the tree; no segment split)

## TIP TOOLS (the upstream tip's version of a tool, run inside this fork)
- the readers and writers the steps name (who, selfKeep, the stage runner, ledger, hotfixApply, the ownership check) run as the upstream tip's version, with cwd = this fork's repo (they read the repo they run in)
- extract once per tip, reused across segments: `TIP=.flux/tip/$(git rev-parse <upstream>/<branch>)` | missing → `mkdir -p $TIP && git archive <upstream>/<branch> scripts src/lib | tar -x -C $TIP` (`.flux/` is git-ignored; their imports stay inside scripts and src/lib, bare names resolve from this fork's node_modules)
  - always the whole extraction inside the repo: a tool file taken alone (`git show <tip>:<entry> > file`) loses its relative imports, an extraction outside the repo loses node_modules → ERR_MODULE_NOT_FOUND either way
  - guarded by `tipTools.test.mjs` beside this file (every `node $TIP/<entry>` named here exists and imports only inside scripts and src/lib)
- run: `node $TIP/<entry> <args>` | an old `.flux/tip/<sha>/` of an earlier tip may be deleted

## INCOMING TOOL (incoming.mjs)
- the unapplied judgment, inherited set and segment building (and relay.md's grandparent checkpoint points / covers) are produced mechanically by `.claude/skills/flux/incoming.mjs` of the upstream tip's version
- it reads only the upstream tip's history: the list = every body ever added under `.notices/` (a body a merge added included, a renamed body under its new name)
  - each with its fields from the body's last version (in the tip's tree, else the version before it was deleted) and its owner from the body's `from:`
  - so a body deleted after its segment closed changes nothing, and a body corrected after shipping is read as corrected (D350)
- run (runs the upstream tip's version like the steps; a self-contained single file, so it works even when the fork's tree lacks it): `git show <upstream>/<branch>:.claude/skills/flux/incoming.mjs > .flux/incoming.mjs && node .flux/incoming.mjs --upstream=<upstream>/<branch> --json` (`.flux/` = the same out-of-git place as the work memo) (cwd = the fork's repo)
- `--own=<own repo_id>`: in a work tree whose `repo.json` does not name this repo (a railroad track holds upstream's merges with upstream's `repo.json`), pass the name; else it reads itself as upstream and lists one segment
- output: per segment number / merge target (`target`; none for segment 0) / label / notices, and `warnings`
  - each notice: `id`, `owner` = whose notice it is (from the body's `from:`), `grandparent`, `point` = checkpoint point (the adding commit, or the body's `checkpoint_at:` when it holds)
  - and `body` = where to read the body's last version (`<tip>:<パス>`, or `<消した commit>^:<パス>`), `fields` = the body's fields, `covered` = covered ids riding on that notice, `skipCheckpoint`
  - and `owner_by` = the ground of `owner` (`url`: the `from:` URL matched / `name`: a name matched / `none`: an empty `from:` leaned to the upstream), `from` = the body's `from:` as written
- segments come in the history order of their checkpoint points | `joins` = upstream merges with unapplied checkpoints on two or more sides: `merge`, `parents`, `sides` (each side's unapplied notices: `id`, `point`, `break`), `naming` (a notice's `fixes:` / `covers:` / `uses:` / `skip_checkpoint:` naming one on another side) | a segment holding such a notice has `pattern: "join"`, `join: <merge>`
- a join (cue): the tool does not choose the order; you choose it (e.g. one side's checkpoints one by one, then the merge as the target that brings the other side whole; `naming` binds what must come first) and write one line why in the work memo | the side whose segment shows `offLine` in history order is usually the one to take through the merge
- `owner_by` `name` / `none` (cue): the owner is a guess; read `from:` and, when the notice is in fact this fork's own or already in it, record it with the ledger tool (step 7a) instead of taking it
- a segment with `offLine: true` (a `脇の commit` line in the human-readable output) = its merge target is not a descendant of the previous position (merge-base of HEAD and upstream / the previous segment's merge target)
  - the shape where a fix was shipped as a side commit off the broken point and merged; appears in forks that did not take (did not pick / could not pick) that fix
  - show that segment in the overview with the label below; it stops at step 5a
    ```
    脇の commit の区間(本線では `mainline` の commit)
    ```
- always read the body (required_actions etc.) with `git show <body>` (the body's last version: a correction upstream made after shipping reaches you, which the segment's merge target or the adding commit's version lacks)
- exit 2 = stop (shallow clone, a checkpoint point not an ancestor of the upstream tip, no repo_id) | pass the reason on as is; never go on as zero unapplied
- every upstream tip carries the tool | `git show` cannot read it → say so in one line and stop (it decides the segments; there is no manual way kept beside it)

## SEGMENT CONTENTS (the overview of each segment, from incoming.mjs's output)
- unapplied = the upstream tip's notices minus your own (`owner`), the inherited set, your ledger and covered ids whose covers side is applied (the tool computes it; relay.md for grandparent notices and covers) | segment 0 = unapplied notices already in the tree (no merge)
- what each segment holds: number / merge target (short sha, and checkpoint label or `HEAD`) / notice ids contained / commit count up to there / whether `moved:` exists / fix relations (the marks of FIXES above) / the numbers in `resolves:` that hit your own temporary permits (`upreq:` of `.fork-ownership/<名前>.permits.txt`)
   - hit lines expire after that segment's merge (lines whose numbers are all resolved) → show `可変域へ移す・元に戻す` (move to the intake point / revert) in the plan (`.notices/README.md` section `解決(resolves)`; `pnpm workflow ownership check` shows expired-resolved)
   - the same `resolves:` ids against your provisional rules (a rule you wrote while your order to the parent was open, line ending `(order: <id>)`): `git grep -n -E '\(order: (<id>|<id>…)\)' -- .claude/rules ':!.claude/rules/core' ':!.claude/rules/items'`
     - list each hit in the plan and ask `消す / 残す(理由)` (remove / keep with a reason) | removals go in their own commit after that segment's merge (never inside the merge commit) | none → `仮の決まり: なし`
   - reasoned eslint-disable lines per folder (forks decide whether to ask the parent for a receptacle or a fix; the parent never counts inside forks): `git grep -c -E 'eslint-disable(-next)?-line [^ ]+ -- ' -- src`
     - sum per folder two levels deep (e.g. `src/domains/<domain>`, `src/app/<group>`), show the top 5 with their rule names in the plan once per run (on the last segment) | information only, never a blocker
   - conflict forecast, move-source edits and upstream changes are **only for the next segment** (the 2 sections below)

## CONFLICT FORECAST (when planning the next segment, read-only)
list the files likely to conflict at the next segment's merge before approval | never change the index or the work tree
1. terms: `base` = `git merge-base HEAD <upstream>/<branch>` (with HEAD at the time of planning that segment) | **fork-side edits** = `git diff --name-only <base> HEAD` | **the segment's upstream-side changes** = `git diff --name-only <base> <区間の merge 先>`
2. git 2.38 or later (`git version`) gives it exactly: `git -c merge.directoryRenames=false merge-tree --write-tree --name-only HEAD <区間の merge 先>` (exit code 1 = conflicts, conflicting files in the output) | `-c merge.directoryRenames=false` = same setting as step 5b's merge, so forecast and reality agree
3. approximation (before 2.38): the **intersection** of fork-side edits and the segment's upstream-side changes (write both to temp files and match with `comm -12`) | state in the plan that it is an approximation (the same file at different spots is actually resolved automatically)
4. add to each file the scale of fork-side edits `git diff --stat <base> HEAD -- <file>` | upstream renames: add the `R` lines of `git diff -M --name-status <base> <区間の merge 先>`
5. tag each likely-conflicting file with its TAKE-IN TABLE row (one who call, read-only) | put `衝突しそうなファイル(fork 側の編集規模・表の行)` and `移動元の編集` (→ moved.md) in the work memo's script | none → `なし` | in chat, only conflicts that need the human's policy, by role, under `逸脱`

## UPSTREAM CHANGE SWEEP (when planning and applying the next segment; with or without notices)
a notice is the minimum line of follow-up, and upstream may forget one | from the next segment's upstream diff itself, pick "changes that affect how the fork uses things", find the fork's uses and put them in that segment's plan
1. range: the segment's upstream diff = `git diff <base> <区間の merge 先>` (`base` as CONFLICT FORECAST 1) | targets: shared parts, libs, hooks, utils, core (`src/components/` `src/lib/` `src/hooks/` `src/utils/` `src/domains/core/` etc., what the fork imports)
2. what to pick:
   - deleted / renamed exports, changed types of function arguments, return values, props (new required ones and defaults whose meaning changed included)
   - newly added `@deprecated`, shims kept for compat, alias old names, re-exports of old paths (comments like `互換` / `deprecated` / `legacy` / `旧`, or functions whose body only calls the new name)
   - config / convention changes (config keys, generator output, naming / placement rules) that change how the fork writes things
3. search the fork's uses (fork-side files importing them; grep old names, old paths, old props) | files that came from upstream are not targets (merge aligns them)
4. put `変更点 / fork 側の使用箇所 / 揃え方` in the work memo's script | none → `なし` | overlaps with the notice's required_actions are merged into the notice side | in chat, put them together under `fork の追従` (what, how much, what kind of work, where it may affect)
5. the merge changes the fork-side tree too (conflict resolution, porting), so after that segment's merge do 3 again and close the gap with the plan in step 6 (newly found ones are aligned in the same segment too)
6. changes of copy sources and own marks: match the paths of `git grep -n "^// copied-from: "` and the entries of `git grep -n "^// instead-of: "` (own_mark, .claude/rules/core/extensions.md) against the segment's upstream diff, list the hits in the work memo | only the count in chat | never stop

## REVIEW OF FORK EDITS IN UPSTREAM-OWNED PATHS (when planning the next segment)
merge and porting carry the fork's edits as they are | when the destination is upstream-owned, review "may it be placed there" before carrying (never end by just resolving the conflict)
1. targets (only what this segment touches; no audit of the whole fork): files likely to conflict / files the fork edited or added at a `moved:` move source (→ moved.md) / files in the segment's upstream diff that the fork also edits
2. judge by own fork's CLAUDE.md (CORE_FILES, `fork_core_edit_compat`, CODE_PLACEMENT ancestor libs) and `src/lib/CATALOG.md` | fork edits / additions in upstream-owned places (core, non-`.replace` names in `_screen/` `_layout/` of upstream routes, internals of ancestor repos' libs, etc.) → put one of the following in the plan, one by one:
   - a. **move to a fork-owned place**: the whole replacement beside it (`<Name>.replace.tsx`), `_components/`, config values, `<対象>.override.ts` (cron: `task.override.ts`), the fork's own lib, etc. | movable mechanically without changing behavior, with no processing or guard that must not turn into a copy coming along (`.claude/rules/core/extensions.md`) → move it in this segment (step 6)
   - b. **keep it and ask upstream for an extension point**: upstream has no slot, and moving changes behavior or brings processing / guards that must not turn into a copy | keep it in a form meeting `fork_core_edit_compat`, pass it with an order + temporary permit | give a draft `/order <上流リポ>` in FINDINGS FOR UPSTREAM (c)/(d)
   - c. **keep**: only those with a temporary permit line, or decided by the human with a reason | written in the form of "segment done" above (ledger `open:`, work memo `kept_old:`, in chat by role under `区間の結果`)
3. nothing applies → one line `なし` in the work memo's script (not in chat) | something applies → include it under `fork の追従` | which one is decided by the go on the plan (unsure ones → list the options and ask)

## BATCHES (the default, or width `<n>`)
- batch = consecutive segments advanced on one approval | default = up to the next HUMAN GO SEGMENT | width n = the next n segments (fewer if fewer remain; cut at the end-point segment when `to` is given) | cut before a HUMAN GO SEGMENT (it goes alone)
- plan: for each segment of the batch, put step 2's detailed plan separately per segment (notices, application plan, conflict forecast, upstream changes, ownership review) | conflict forecast and uses for the 2nd segment on are computed read-only from the previous segment's merge target (start `git merge-tree` from the previous segment's merge target), with `前の区間の結果しだいで変わりうる`
- approval: in plain text `区間 k〜m/N をこの計画で進めてよいですか?(go / go last / いいえ)`; STOP | go = approval of the plans of every segment of the batch (go last = advance every segment of the batch, then end)
- execute: steps 5-7b per segment (merge, application, ledger, commit per segment) | at the batch's end PRE-PUSH CHECKS once over the batch, then 7c and one push
  - from the 2nd segment on, before the merge check it is as planned (HEAD = the previous segment's commit, clean work tree, the likely-conflicting files and the fork's uses equal to the plan) | different → stop there, rebuild the plan from that segment, show the diff; STOP: get approval again
  - stop conditions apply mid-batch as they are
- end of a batch: stop the same as step 4's segment end (the segment report covers every segment of the batch, the next plan = the next batch)

## PRE-PUSH CHECKS (step 7c; once before each push, D483)
- once before each push, over everything the push carries (every segment, merge-only ones included, every pick and hotfix; the check items are written only here and the other places point here): run these 3 in order, then every carried notice's `verify:`
  1. `pnpm check --phase=ship`: the check entry upstream owns (`scripts/runner/phases/`, the same phase as /sluice; every check upstream added to the phase runs: generated files, registries, routes, cron, circular imports, config, notices, rules, etc.; targets the range's changes do not hit are skipped with one line)
     - a tree that lacks `scripts/runner/phases/` (a version before the entry) → do not run it; write `検査の入口なし(この区間の版には無い)` in the report and the ledger `notes:` and go on with 2 and 3 only
  2. `pnpm typecheck` (whole; not in the entry)
  3. `pnpm exec eslint <files>` narrowed to the files the carried range changed (`.ts` / `.tsx` / `.js` / `.mjs`, from the HEAD before its first segment) (not in the entry)
  - the ownership check runs separately in step 7c (not in the entry)
  - failed → find the segment: rerun only the failed check (`pnpm check <対象>` / typecheck / eslint) on each carried segment commit, oldest first; the first that fails is that segment
    - a shortcut when the failing file is known: the carried segment that last changed it (`git log --format=%h -1 <the HEAD before the first segment>..HEAD -- <file>`)
    - the segment commits stay; fix it in an extra commit at the tip, its ledger notes name that segment, rerun the checks (in the origin's segment, failures at spots with a fix ahead are not fixed: FIXES above)
  - findings the fork had before the segment are not failures of the segment (when needed, run the same check on the HEAD before the first carried segment and compare; a target that failed in 1 → run `pnpm check <対象>` by name on the pre-merge HEAD: gate ship skips targets the range's changes do not hit, so running the gate on the unchanged pre-merge HEAD compares nothing)
  - but those among them in upstream-owned files (CLAUDE.md CORE_FILES, ancestor repos' libs) → FINDINGS FOR UPSTREAM (a) (which files, how many + the check's output; likely inherited by every fork)
  - the notices' `verify:` run on the tip (a segment that ported `moved:` also checks the new-path side → moved.md step 5)
  - the fix is not obvious → stop condition

## TAKE-IN TABLE (step 5c and CONFLICT FORECAST; the row follows the tip's who answer for the path, not its file name)
- reader: `node $TIP/scripts/workflow/ownership/who.mjs --json --no-fetch --base=<区間の merge 先> <files>` (TIP TOOLS)
  - per path: `type`, `kind` (intake row, null = none), `owner.tier` (tier1 | middle | fork | missing), `generated` { generator, command, part, region } | the data comes from the segment's tree (`--base`), the reader from the tip
  - exit 2 / `status: unverified` (it cannot read the rows) → one line why in the work memo, then the same judgment by hand from the segment tree's `src/lib/forkOwnership/intake.txt` and CLAUDE.md CORE_FILES | step 7c's ownership check checks the result
- rows (the first row that fits is the default; taking another one → one line why in the work memo):
  1. `generated` set, `part` null, not a region (a whole generated file, e.g. a registry, the route map, pnpm-lock.yaml): take either side, not a hand merge: the segment rebuild rewrites it (generator `generated.generator`) | a change inside 5d's allowed set
  2. type 5 (`kind` self): the fork's version, conflicted or not → core/change.md 5 self | conflicted → `git checkout --ours -- <path>`; every self file the segment touches is then restored by the `keep self files` step of 5c | `generated.part` set (vercel.json's crons) → the segment rebuild rewrites only that part
  3. `kind` region: the fork's lines only between its `fork entries start / end` pair, upstream's everywhere else | a generator's region (`generated.region`) → the rebuild rewrites outside the pair
  4. `kind` marker: upstream's side above the `fork entries below` line, the fork's below it
  5. `kind` append: upstream's content first, the fork's additions after (JSON: the fork's keys only, upstream's values as upstream wrote them)
  6. `kind` edit / add / debt (a place the fork may write): reconcile both intents | an upstream core body read by a self file (`<tool>.config.core.<ext>`) has no row → row 9
  7. `owner.tier` fork (a file this fork added): the fork's version, with upstream's change ported only where it applies
  8. `owner.tier` middle (a middle Tier's file you are below): keep your judgment (deleted stays deleted, rewritten stays yours) | record in the segment report and the ledger `notes:` that the upstream change was not taken in
  9. `owner.tier` tier1 or missing with `kind` null (a parent-owned file in no row, or one upstream adds; e.g. a core body, the old index `.notices/shipped/`): take the upstream side (`git checkout --theirs -- <path>`), or `git rm` it when upstream deleted it | a change the fork needs in it → /order <direct parent> (a parent-owned file)
- a file the old tree had and upstream deleted, still in this fork (old route-map.txt, feature-map.txt …) = row 9 with upstream deleted → `git rm`

## FULL FLOW
1. **reconnaissance**: uncommitted changes check (below) → ORIGIN SYNC above → `git fetch <upstream>` → unmerged commit count (`git rev-list --count HEAD..<upstream>/<branch>`) → INCOMING TOOL and SEGMENT CONTENTS above (up to the overview of all segments) | uncommitted changes in the working tree → report them first; STOP: confirm whether they may be stashed
2. **overview and the next segment's plan**:
   - **overview**: every remaining segment, one line each
     - the work memo's segment table: number / short sha of the merge target / checkpoint label / notice id / marks for fix, porting, hotfix, and the count excluded as inherited
     - chat: only number + Japanese gist + notes that matter for the decision (`区間 13 で修正される`, `移植あり`) (flux-stop `残りの概観`) | it is the human's material for how far to go today, so write nothing more
     - a merge pattern that applies (→ patterns.md: Backport / Refine / Handoff found while planning or applying; a join from the tool's output → INCOMING TOOL) → its one line in the overview or the next segment's plan | it changes no approval
   - **the next segment's script**: read in full only the notices of the next segment (segment 0 when it exists) (`git show <incoming.mjs の body>`)
     - turn required_actions into **an application plan mapped onto this repo's reality** (target files, commands, order, `[user-run]` join points, verify steps) and write it in the work memo
     - also put in the script: CONFLICT FORECAST, `移動元の編集` (→ moved.md), UPSTREAM CHANGE SWEEP, REVIEW OF FORK EDITS IN UPSTREAM-OWNED PATHS (above; merge-only segments without notices too), and, with porting, its content (move source → destination per pair, file count, line count, gist of the fork's edits)
     - chat: the 6 points of flux-stop `次の区間` (`変わる点` / `体験の変化` / `fork の追従` / `db:push` / `ダウンタイム` / `手動のデータ移行`, plus `逸脱` when needed), by role
   - **include the drift sweep in the plan**: required_actions are the minimum line | search the whole fork with the notice's changes and markers (grep patterns etc.) and put fork-specific code still on the old spec (not in required_actions) into the plan as target files too
   - zero unapplied and zero unmerged commits → end with `この fork の追随対応はすべて完了しています` | zero unapplied with unmerged commits only → a merge-only plan (one tail segment)
3. **get approval** (on the next segment's plan; for a batch, BATCHES above) | in plain text `区間 k/N をこの計画で進めてよいですか?(go / go last / いいえ)`; STOP | `再計画 移行は別の依頼` is accepted too (step 4 REPLAN)
4. **segment loop**: **complete** steps 5-7 for the approved segment | on failure, never paper over it, stop (the fork stays consistent at the previous checkpoint; rerunning continues from the remaining segments)
   - **segment end** (`next`; the default and a width end at the batch's end: BATCHES):
     - first check the 4 of CONDITIONS TO MOVE ON above (missing → no next plan; settle it in that segment or stop as a stop condition)
     - all hold → ORIGIN SYNC above (step 4 caught up mid-sortie = another session moved this fork: rerun `incoming.mjs`, rebuild the next plan from the new HEAD and stop for approval even under `all` / `light` / a batch) → redo `git fetch <upstream>`, make step 2's detailed plan for the next segment (overview: only what changed since last time)
     - give step 8's segment report + the next segment's plan and ask in plain text `次の区間 k+1/N をこの計画で進めますか?(go / go last / 再計画 / ここで終える)`; STOP: **wait**
     - go → one next segment with that plan (a batch → the next batch) | go last → GO LAST below
     - finished the end-point (`to`) segment → make no next plan, do not ask, give the final report (step 8) and end
     - `ここで終える` → give the final report (step 8) and end (the rest continues with the next `/flux`; relaunch there to change the width too)
     - `再計画 移行は別の依頼` → do the rebuild of REPLAN below without the migration (SPLIT A MIGRATION INTO ANOTHER ORDER above)
     - a reply that widens the width (e.g. `あと 2 区間`): the width is the launch's, so answer the line below and wait
       ```
       ここで終えて `/flux <n>` で起動し直してください
       ```
   - **GO LAST** (the step-3 approval and the segment-end reply; the same approval as go, tied to the same plan file):
     - check as for go, and advance that plan's segment (a batch → all its segments)
     - when done, no fetch and no next plan; do not ask, give the final report (step 8) and end this sortie (same ending as finishing the end-point `to` segment; the rest continues with the next `/flux`)
     - the check rebuilt the plan → show the rebuilt plan; STOP: get approval again (the earlier go last does not approve the rebuilt plan)
   - **REPLAN** (the step-3 approval and the segment-end reply):
     - `再計画 移行は別の依頼` → in the rebuild below, drop from the plan the part of the fork follow-up that can be split, and add the range to split and the draft order (SPLIT A MIGRATION INTO ANOTHER ORDER above)
     - otherwise = when upstream changed the plan's footing (e.g. the next segment's notice was rewritten after planning) | a segment closed by a checkpoint has a fixed merge target, so the check of "on receiving go" below does not notice it
     - no merge, application or commit | redo `git fetch <upstream>`, rerun `incoming.mjs` (notices added or corrected upstream = later fixes / `skip_checkpoint:` / `checkpoint_at:` change the segments), reread the next segment's notices (`git show <body>`; the body is its last version, so a correction made meanwhile is read), rebuild step 2's detailed plan
     - show the difference from the earlier plan in 1-2 lines and ask the same question again (step 3: `go` / `go last` / `いいえ`; segment end: `go` / `go last` / `再計画` / `ここで終える`); STOP | the earlier go / go last do not approve the rebuilt plan
     - never redo the report of the segment just finished (step 8) (that segment's result stands)
   - **on receiving go**: HEAD still the previous segment's commit, clean work tree, ORIGIN SYNC steps 1-2 give behind 0, (when the next segment is the tail segment) the upstream branch head unchanged since planning → all hold → go on with that plan
     - a segment closed by a checkpoint has a fixed merge target, so the plan does not change even when upstream moved ahead | any differs → rebuild the next segment's plan, show the diff; STOP: get approval again
   - `all`: at each segment switch, report `区間 k/N 完了(checkpoint: <label>)` and the gist of the next segment's plan in 1-2 lines, and go on to the next plan → execute without stopping | the next segment is a HUMAN GO SEGMENT, or its origin is unapplied (except those with a pick-clean fix pick) → stop before it; STOP: get approval | with an end point (`to`), end at that segment
     - commits per segment; PRE-PUSH CHECKS and the push at the end or before a stop
   - `light`: at a segment end, make the next segment's detailed plan; `light` (HUMAN GO SEGMENTS above) → report 1-2 lines like `all` and go on without approval (no push yet) | not light → PRE-PUSH CHECKS and the push, then stop as default; STOP: get approval
   - **resumable after the conversation breaks**: the state of stopping at a segment end can be derived from the ledger and git, and step 8's segment report holds the material for the rest, so even after closing the session / compacting, typing `/flux` again continues from the next segment's plan
5. **merge** (skipped for segment 0):
   a. preparation:
      - a `moved:` porting target in the segment → save the diff first (→ moved.md step 2)
      - note the HEAD right before the merge (`git rev-parse HEAD` = `<pre>`)
   - **side-commit check** (after a, before the merge): `git merge-base --is-ancestor $(git merge-base HEAD <upstream>/<branch>) <区間の merge 先>` is false (the tool's `offLine`) → do not merge; STOP
     - why: merging makes 2 merge-bases with upstream, so the out-of-segment check (5d), the ownership check (7c) and the next segment's footing cannot be decided (the ownership check is not rebuilt to judge this shape; stop before this segment and choose how to take it)
     - give the ways to take it and wait: (1) pick that fix (same as the execution of the pick-clean fix above; with `pick: -` too, try it on the user's approval; taken → rebuild the segments) / (2) ask the user (e.g. skip this segment and make the mainline commit `mainline` that contains it the next segment's merge target)
   b. `git -c merge.directoryRenames=false merge --no-commit <区間の merge 先>`
      - directory rename guessing is off because it misguesses fork-side deletions / reorganizations as "directory renames", placing upstream's new files into unrelated fork directories or staging deletions of fork files (`-X no-renames` does not stop it)
      - upstream's real directory moves are handled by `moved:` porting | porting targets → port here (→ moved.md steps 3-4)
   c. resolve conflicts yourself, each conflicted file by its TAKE-IN TABLE row (above; read the rows of all conflicted files first with one who call) | confirm with the user only those where the judgment is really split
      - **keep self files** (after every conflict is resolved, before the rebuild): the tip's selfKeep puts every type 5 self file the segment's upstream diff touches back to this fork's pre-merge version (D314; which ones are optional comes from the declarations)
        - `node $TIP/scripts/workflow/ownership/selfKeep.mjs --pre=<pre> --target=<区間の merge 先> --apply` (TIP TOOLS) → `git add` / `git rm` the paths it changed
        - each listed path's parent diff (its `親の差分` command) is shown once in the segment report; port what fits by hand in a separate commit of the segment
      - **segment rebuild** (after the self files are kept, before d): the tip's stage entry over the segment's upstream diff (D315), then `git add` what it wrote
        - `node $TIP/scripts/runner/phases/run.mjs generate --phase=ship --range=<pre>...<区間の merge 先>` (TIP TOOLS)
        - the tip's runner, not the segment tree's: an older runner ignores `--range` silently and picks generators by this fork's own work | the declarations and generators it runs are the segment tree's
        - a segment from before repo.json `vercel.plan` existed (its cron generator skips without `--plan`, and its reader refuses the key, so the plan cannot be set there): `pnpm generate cron -- --plan <hobby|pro>` with the plan this fork's vercel.json crons use, `git add vercel.json`
      - **compare hand-held domains** (D308; after the rebuild): the segment's upstream diff touches `scripts/structure/<generator>/**` and this fork has domains with `"generate": false` → `pnpm check domain -- --compare` (read-only; `--detail` per file)
        - per file: port by hand, in this segment, only what fits the hand-held version | record the ported / left files in the work memo | the domain's `generate` flag stays as it is (it is per domain, not per file)
   d. **out-of-segment check** (mandatory; after c and porting, before the merge commit; read-only):
      - allowed set = `git diff --no-renames --name-only <pre>...<区間の merge 先>` (= from their merge-base) + the segment's `moved:` destinations (a directory → everything under it) + the rebuild's outputs
        - rebuild's outputs = a file outside the first two that the segment rebuild wrote and the tip's who answers with `generated` (its generator ran in the rebuild): `node $TIP/scripts/workflow/ownership/who.mjs --json --no-fetch --base=<区間の merge 先> <those paths>` | `generated: null` or a generator that did not run → not allowed
      - actual changes = `git diff --no-renames --name-only <pre>` (staged and unstaged)
      - add `--no-renames` to both: with rename guessing, `--name-only` shows only the destination, the source (deletion) of an upstream rename drops out of the allowed set and it stops falsely as out-of-segment | with it, the source shows as a deletion and the destination as an addition in both
      - write both to temp files and match with `comm -13` | a file outside the allowed set → the segment would carry a change no notice of it names (STOP CONDITIONS cue): `git merge --abort` by default and show that list as grounds
      - a fast-forward needs no check (no merge guessing)
   e. passed → make the merge commit with `git commit --no-edit` | after the merge, rescan the notices in the tree; a mismatch with the segment's expectation → report and STOP
6. **execute**: carry out the segment's plan in order
   - normal steps: Claude runs them (code fixes, commands like `pnpm generate domain`, backfill tasks, data migrations)
   - sweep and follow-up:
     - align the fork-specific code put in the plan (both the notice's sweep and UPSTREAM CHANGE SWEEP) to the new usage in the same segment; move what REVIEW OF FORK EDITS IN UPSTREAM-OWNED PATHS marked a to a fork-owned place
     - leave no calls of old APIs, no dependencies on compat shims / old names / old paths, no own implementations that became unneeded | what redoing the sweep after the merge finds is aligned in the same segment too
     - alignment needing a fork-specific judgment → stop as a stop condition (the user decided to keep it → write it in `open:` of "segment done" above)
     - only a migration the human split into another order (`migration:`) is not aligned in this segment (SPLIT A MIGRATION INTO ANOTHER ORDER above)
     - follow-up without a notice, and what could not be swept because the notice had no markers → FINDINGS FOR UPSTREAM (b)
   - the checks (check entry, typecheck, lint) and the notice's `verify:` run once before the push that carries this segment → PRE-PUSH CHECKS below
   - `[user-run]` steps: ask with the line below; STOP: wait
     ```
     プロンプトに `! <コマンド>` と打ってください
     ```
     - the `!` prefix runs in-session and its output flows into the conversation, so **check the output and judge success** before resuming the rest | failed → never paper over it, present how to handle it
   - a fork with downstream judges relay after applying the segment, before its commit (→ relay.md RELAY JUDGMENT; relay needed → draft the relay notice within this segment)
   - **check before the commit**: before step 7, check 1, 2 and 4 of CONDITIONS TO MOVE ON above | missing → settle it inside this segment, then go to 7 (never leave it to fix after the push)
   - type checking is `pnpm typecheck` | an old notice's `verify:` saying `tsc --noEmit` is read as `pnpm typecheck` (`tsc --noEmit` gives TS2307 on old `.next/**/validator.ts` left by the dev server; see `.notices/README.md`)
   - `pnpm typecheck` fails on **upstream `_screen/*` default Screens own fork does not use** (routes whose page.tsx points to `_components/`, etc.) → the cause is an incompatible core edit of own fork (added required props, deleted core code it does not use, etc.)
     - fix the core side (make added props optional with an empty default again, restore deleted things from upstream); never edit the upstream Screen (CLAUDE.md CORE_FILES `fork_core_edit_compat`, `src/lib/screens/README.md` §7) | write what was restored in the ledger notes
7. **record and commit** (run in a row without confirmation):
   a. append to own fork ledger `.notices/applied/<名前>.md` with the tip's ledger tool, the default writer (it creates the ledger with its header, writes `date:`, resolves `upstream:` to the full sha, skips an id the ledger already holds with a warning line; a hand-added line in the same form is read alike, `.notices/README.md`):
      - `node $TIP/scripts/workflow/notices/ledger.mjs --upstream=<区間の merge 先> --id=<notice id> [--id=…] --commit=<short sha | -> [--relay=<none | relay notice id>] [--notes=<deviations from required_actions>]` (TIP TOOLS: the extracted folder, never the file alone)
      - **a tail segment with no notice** (merge only): `… -- --upstream=<区間の merge 先> --tail [--notes=…]` → one line `id:tail-<sha9>` with `upstream:` = the merge target
        - why: the deploy gate reads only the ledger's last `upstream:`, so it reads `at` when the parent's safe tag sits on that merge (a departure merge outside any segment)
        - it writes nothing when the ledger's last `upstream:` is already the merge target (a tail line written earlier, by hand too)
      - every line carries `upstream:` (the upstream version taken in by that segment; past lines are the pushed record the ownership check walks, so they stay as written)
      - `pnpm workflow ownership check` decides the Tier1 version by this field: from the `upstream:` version of the last line of your ledger, to the last `upstream:` of that version's ledger (named by that version repo's `repo_id`) … until a version without `.notices/applied/` (Tier1) (independent of the number of tiers; multi-tier ownership judgment, `src/lib/forkOwnership/README.md`)
      - align ledger names with `repo_id` (a ledger with another name at an intermediate version cannot be walked → exit 2)
      - `--relay` only for forks with downstream (the tool asks for it there and refuses it on a leaf; a tail line is always `relay:none`) | covered-id lines and `relay:` values when recording a covers-side notice → relay.md LEDGER ADDITIONS
   b. commit the diff (application + ledger + relay notices drafted in this segment) (no push yet) | message: a one-line summary + blank line + `downstream-notice: <id>` (every notice id of the segment, one per line; a tail segment with no notice has none) + the Co-Authored-By trailer the environment specifies | branch handling follows this repo's policy
   - the push point = before any stop that waits for the human (a batch end by default, a segment end with `next`, a HUMAN GO SEGMENT, a not-light segment, the final report) | not at a stop condition | elsewhere (mid-batch, `all`, `light`) → step 5 of the next segment
   c. **at the push point: PRE-PUSH CHECKS** (below), then the **ownership check** (only when the tip segment's merge target has `src/lib/forkOwnership/intake.txt`; none → skip): `node $TIP/scripts/workflow/ownership/check.mjs` (TIP TOOLS)
      - the tip's rules over this segment's tree: its intake from the base, the ledger and permits from HEAD | it looks only at the committed HEAD (cleanup too), so run it after b's commit, before push | middle Tiers with downstream too
      - 0 → d | its `[self-parent-lost]` lines (a self file whose own lines this take-in dropped; never a failure) → before d, ask per file: `親の版に従う` (nothing to do) / `自分の行を戻す` (restore them from `git show <the segment's merge>^1:<path>` in an extra commit of the segment, rerun the check)
      - 1 (violation) → stop condition | no push; show the violation list and settle it (move to an intake point / revert / temporary permit; how: `src/lib/forkOwnership/README.md` section `導入の段階` and required_actions of the cleanup notice `fork-ownership-cleanup`) | stack the cleanup in extra commits, rerun the check, go to d once it gives 0 | never push and close the segment with violations left
        - cue (D480): a violation on a file a pick touched whose difference from the pick commit's version holds no fork-added line (upstream texts merged by hand) → `git checkout <元の commit> -- <path>` (the pick's version), an extra commit of the segment, rerun the check | a fork line in it → as above
      - 2 (unverified) → stop condition | no push; fix the reason (a notice not in the ledger = a missing ledger append / no ledger / no `upstream:` line in the ledger = append it to this segment's line / that sha cannot be walked / no `repo_id` in the parent's version / a naming declaration problem / no parent remote, cannot fetch it / shallow) | after fixing, commit and rerun the check
   d. push (every segment commit since the last push) | a merge commit, if unpushed, is pushed with it | push failed → never paper over it, report, and reflect it honestly in the ledger `notes:`
8. **report** (Japanese; at every stop and the final report): read `.claude/skills/fmt/flux-stop.md` and write in that format | chat keeps only the format's sections; script, identifiers, `aligned:` `kept_old:` and resume info go to the work memo (above) | mapping onto the format's sections:
   - `位置`: add the known unfixed one (the report of FIXES above; only when it applies) here
     - at every segment end and in the final report, one safe point line: `pnpm workflow notices safePoint where --remote=<upstream> --at=<the upstream: sha of that segment's ledger line>` → write `セーフポイント: <その出力>`
       - it prints `at safe/<parent>/<tag>` / `past safe/<parent>/<tag> (N commits unverified)` / `before safe/<parent>/<tag>` / `no safe point yet` (it fetches the direct parent's tags and looks only at `safe/<parent repo_id>/*`)
     - exit 2 → `セーフポイント: 未確認(<理由>)` | the tool is missing from the tree → `セーフポイント: 確かめる道具なし(この区間の版には無い)` | a production deploy of the fork needs `at`
   - `区間の結果`: one line whether intake, application and checks (verify / check entry / typecheck / lint / ownership check) went fine and it was pushed | add lines only for exceptions: kept by the human's policy (the content of `kept_old:` by role), our own mistakes, etc.
   - `中継` (forks with downstream, → relay.md): `あり` / `なし` + what downstream must do + why, by role | decision grounds and ids in the work memo
   - `止まった理由` (stop conditions): what was found, grounds, the paths to choose | "how to stop" above
   - `宿題`: `manual_steps` together as a checklist (the only part that is the human's homework)
   - `上流への所見`: this segment's new ones + the running total (FINDINGS FOR UPSTREAM above) | final report: all of them
   - `問い`: in the vocabulary of the stop (steps 3, 4, batches)

## EDGE CASES
(relay ones → relay.md, `moved:` ones → moved.md)
- upstream has no `.notices/` (upstream before this mechanism): run to the end as a normal merge and only report that
- a notice whose schema cannot be read / is broken: skip that notice and include it in the report (never ignore it silently)
- an id in the ledger but not in the tree (upstream cleaned the body / moved it to done/ under the old operation): normal | do nothing
- an unapplied notice with no body in the tree (upstream cleaned the body): normal | handle it by the tool's `fields` and `git show <body>` (the version before it was deleted) | never skip it because the body is missing
- a checkpoint notice's adding commit is already an ancestor of HEAD (merged) but not in the ledger: handle it as in-tree unapplied in segment 0 (no merge needed)
- an incoming notice without the `checkpoint:` field (old schema): a checkpoint (the safe side; must not be read as `-`)
- a body's `checkpoint_at:` that is not after its adding commit, before the next notice's and on the upstream tip's line: `incoming.mjs` cuts at the adding commit and says so in `warnings` | pass the warning on
- a segment's merge target is not an ancestor of `<upstream>/<branch>` (upstream rewrote history, etc.): report that and STOP | never fall back to merging everything on your own

## DIALOGUE RULES
- conversation with the user in Japanese | appends to the ledger / notices in English
- **never use AskUserQuestion (the option widget)** | write everything you ask the user (plan approval, merge policy, conflict judgments, options at a stop) **in plain text** and wait for the next message
  - why: a calling tool running several forks in parallel answers by sending plain text into the session, so a widget cannot be answered | same behavior when run alone, one way of asking
