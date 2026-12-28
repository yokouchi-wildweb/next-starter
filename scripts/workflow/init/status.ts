// scripts/workflow/init/status.ts
//
// pnpm workflow init status [--stage=check|ask|plan|apply|report] [--asked=<k>/<N>] [--table=facts|answers|none] [--repo=<owner>/<name>] [--answers=<道>] [--json]
// /settle の道のり(■ 済 ▶ 今ここ □ これから)と、選んだ表(状態の表・答えの表・なし)を出す。読むだけ(何も書かない)。スキルは段と聞いた数を渡し、出力をそのまま見せる。
// 終了コード: 0 = 出した / 1 = 引数の誤り
// 規則と使い方: scripts/workflow/init/README.md

import { runAction } from "./lib";
import { collectView, parseStatusOptions, renderStatus } from "./lib.status";

runAction((args) => {
  const options = parseStatusOptions(args);
  console.log(renderStatus(options, collectView(process.cwd(), options)));
});
