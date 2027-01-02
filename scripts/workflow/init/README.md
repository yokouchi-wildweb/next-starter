# scripts/workflow/init(pnpm workflow init)

## Overview

fork した直後のリポを、答えのファイル 1 つから確認なしで初期化する命令。聞くのと承認を取るのはスキル `/settle`(会話と入口)で、この命令は聞かない。手順ごとに「済みか」を今のリポから判定するので、何度走らせても同じ結果になり、途中で止まっても走らせ直せば残りから書く。

## Usage

```bash
pnpm workflow init plan  --answers=<答えの JSON> [--no-push] [--json]   # 書く物を手順ごとに見せる(何も書かない)
pnpm workflow init apply --answers=<答えの JSON> [--no-push] [--json]   # 済みでない手順を順に書く(commit と push まで)
pnpm workflow init status [--stage=check|ask|plan|apply|report] [--asked=<k>/<N>] [--table=facts|answers|none] [--repo=<owner>/<name>] [--answers=<答えの JSON>] [--json]   # 道のりと表(読むだけ)
```

- 終了コード: 0 = 見せた・書いた(書く物が無かった時も)/ 1 = 答えの誤り・前提の不足(何も書かない、理由を全部出す)/ ほか = 途中の手順の失敗(走らせ直すと残りから)
- `--no-push`: push の手順を外す(テストと、push を後に回す時)
- status の終了コード: 0 = 出した / 1 = 引数の誤り。`--answers` の既定は `.agent/settle.answers.json`

### status(/settle の道のり)

スキル `/settle` が段ごとに出す図。図はこの命令が描き、スキルは今いる段(`--stage`)・聞いた数(`--asked`)・表(`--table`)を渡して出力をそのまま見せる。何も書かない(git・ファイル・gh は読むだけ)。

- 1 行目 = 道のり: `■ 確かめる ─ ▶ 聞く(k/N) ─ □ 計画 ─ □ 実行 ─ □ 報告`(今の段より前 ■・今 ▶・後 □)。罫線と記号だけ(色・絵文字なし)
- 続けて `--table` の表(罫線だけ、全角は 2 桁で揃える): `facts`(既定)= 状態の表 / `answers` = 答えの表 / `none` = 表なし(道のりの 1 行だけ、質問ごとに出す)
- 状態の表(列 = 項目・状態・次の手):

| 行 | 読む物 | 状態と次の手 |
| --- | --- | --- |
| clone | git remote・worktree・HEAD の reflog・`.env.*` | upstream あり = 走らせ直し / origin だけ = 生まれたて / origin だけで fork 元そのものの跡(linked worktree、ほかの worktree、clone 以外の reflog と `.env.*` の両方)= `上流(Tier1)そのもの` か `fork 元(<名>)そのもの` → ここでは走らせない / origin なし → fork 元の URL を聞く |
| 履歴 | `git rev-parse --is-shallow-repository` | 浅い → `git fetch --unshallow` |
| 部品 | `node_modules` | なし → `pnpm install` |
| GitHub | `gh auth status`・`gh api user` | 未ログイン → `! gh auth login` / gh なし |
| リポ | `gh repo view <repo>`(`--repo` の時だけ) | 無い → 作る / 空 / 中身あり → push 先にしてよいか確かめる / 読めない |
| 答え | 答えのファイル → init の計画(plan と同じ判定) | まだ無い / 計画 済み n・書く m → apply / 誤り k 件 → plan で理由を見る |
| tmux 起動 | `scripts/workflow/tmux-launch/lib.mjs` の inspect | 済 / 古い・未 → `pnpm workflow tmux-launch setup` / tmux なし |

- 答えの表(列 = 番号・項目・値・出どころ、聞き終えた所で出し、直す行を番号で選ぶ): 行は repo_id・tier・origin・overview・package_name・serviceName・serviceNameShort・description・domain・url・mail.defaultFrom・mail.defaultFromName・launchedAt・会社(1 行に要約)・vercel_plan・agent・features の順
  - 出どころ: `答え`(ファイルにある)/ `導いた`(package_name = repo_id と `DERIVED_BUSINESS`、init plan と同じ `loadAnswers` で決める)/ `既定`(vercel_plan hobby・agent と features は fork 元のまま)/ `例のまま`(例の値が残る)
  - ファイルが無い・答えに誤り → 表の代わりに `答えの表を出せない:` と理由を 1 行ずつ
- `--json`: 段(`road` の mark = done | now | todo)と選んだ表の中身(`facts` / `answers`)をそのまま

## API

答えの JSON(スキル `/settle` が会話から書く):

- `repo_id`(必須): 小文字・数字・ハイフン。今の repo.json の名(fork 元)・`src/lib/CATALOG.md` の節・`.notices/applied/` の台帳の名・手元のリポと受信箱の名(`mailbox.mjs name-check`)と重ならないこと
- `tier`(必須): `leaf` | `middle`(下流の fork を持つ・予定なら middle)
- `origin`(必須): 新しいリポの URL(GitHub のリポを作るのはスキル)
- `overview`(必須): サービスの 1 行の説明(project.md の `type:`)
- `package_name`: package.json の name(省略 = repo_id)
- `agent`: repo.json の `agent.<種類>` の上書き(例 `{ "db_push": "off" }`、鍵と値は repo.json の読み手の決まり)
- `features`: `{ "<規則名>": true | false }`(`src/featureGate/rules/<名>.ts` がある物だけ)
- `business`: 事業の素性の値の一部(例の値 `src/lib/business/examples/business.ts` にある鍵だけ。残りは例の値)
  - 答えにある値から、答えに無い鍵だけを導く(表 `DERIVED_BUSINESS`、`lib.ts`): `serviceName` → `serviceNameShort`・`mail.defaultFromName`(差出人の名前)、`domain` → `url`(`https://<domain>`)・`mail.defaultFrom`(`noreply@<domain>`)。答えに書いた鍵は導いた値で上書きしない。plan の business の行に導いた鍵の名前が出る
  - 導けない値(`launchedAt`・会社の値・ロゴ・SEO)は例の値のまま: スキルが聞くか、後で `src/business/business.ts` を直す
- `vercel_plan`: `hobby` | `pro`(省略 = hobby)

書く物(この順。済みの手順は飛ばす):

| 手順 | 書く物 | 済みの判定 |
| --- | --- | --- |
| remotes | 今の origin → upstream、origin = 答えの URL | upstream があり origin が答えの URL |
| repo-json | `repo_id`・`tier`・`agent.*`(`repo-json/lib.mjs` の setValue) | 全部の値が答えと同じ |
| ledger | `.notices/applied/<名>.md` の始めの行(`upstream:` = 親の取り込んだ版) | ファイルがある |
| catalog | `src/lib/CATALOG.md` の末尾に `## <名>` | 節がある |
| package-json | `name` | 同じ |
| business | `src/business/business.ts`(例の値 + 答え + 導いた値、`source: "own"`) | 既に own(後で直した値を消さない) |
| legal | `src/config/domains/legal.config.ts`(`pnpm ops legal from-example`: 3 文書の例文を写して own、最終改定日 = 今日)。文面は公開の前に人が確かめる | 3 つとも own(字面で読む `sampleLegalKinds`)。own の文書は変えない。字面で読めない形なら理由を出して止まる |
| feature:<名> | `pnpm ops features set <名> on|off` | 命令が同じ値なら書かない |
| env | `.env.development`(`pnpm ops setup env`、コミットに入れない) | ファイルがある |
| vercel | `pnpm generate cron -- --plan <plan>` | 命令が同じ中身なら書かない |
| project-md | `.claude/rules/project.md` を雛形 `project.template.md` から(見出し overview / tier_only / maker の 3 つ、埋まらない所は TBD) | 親の版でない(自分の版は触らない)。親の版は upstream の remote の ref、まだ無ければ(生まれたての clone の plan)origin の ref = fork 元から読む |
| commit | `chore: <名> フォーク初期設定`(上の物だけ、`.env.*` は入れない) | 上の物に差が無い |
| push | `git push -u origin HEAD` | 追う先が HEAD と同じ |

- `.claude/rules/behavior.md` は触らない(親の版から始めてよい、型 5 self)
- 雛形は道具の中に置く(`.claude/rules/` の下に置かない)

## Internals

- 手順は `{ id, what, state, apply }` の表(`lib.ts` の buildSteps)。plan は state を並べ、apply は state が済みでない物だけ apply する
- 今の命令(legal from-example・features・setup env・generate cron・mailbox name-check・git push)は子の処理で呼ぶ(Runner)。テストは記録だけの Runner に差し替える
- status(`lib.status.ts`)は集める所(collectFacts: git・gh・tmux・答え / collectAnswers: 答えのファイル → loadAnswers)と描く所(renderRoad、罫線の表は `lib.grid.ts` の renderGrid・displayWidth。pnpm ops setup status も読む)を分ける。gh・tmux・子の処理は Probes で差し替える

## Verification

- `pnpm test scripts/workflow/init`(作り物の親を clone したリポで: 書く物・2 回目は書く物 0・途中で止めた後は残りだけ・自分の project.md を触らない・法務の写しの済みの判定・答えの誤り / status: 道のりの印・表の桁揃え・事実の行・表なし・答えの表の行と出どころ・誤りの理由)

## Related

- スキル `/settle`(聞く・計画を見せる・承認 1 回・この命令・`/local-settings`・報告)
- `scripts/workflow/repo-json/README.md`・`src/lib/business/README.md`・`src/featureGate/README.md`
